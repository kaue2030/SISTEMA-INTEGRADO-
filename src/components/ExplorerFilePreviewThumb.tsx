import { ReactNode, useEffect, useRef, useState } from 'react';
import { Check, Eye, FileText, Play } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { api } from '../api/client';
import {
  classifyPreviewKind,
  extractPlainTextSnippet,
  formatTextThumbnailLines,
  PreviewKind,
  shouldAutoPreviewThumbnail,
} from '../core/previewClassifier';
import { VirtualFile } from '../core/types';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface CachedThumbResult {
  kind: PreviewKind;
  textSnippet?: string;
  pdfDataUrl?: string;
  docxSnippet?: string;
  failed?: boolean;
}

const THUMB_CACHE = new Map<string, CachedThumbResult>();
const MAX_CACHE_ENTRIES = 80;

function setThumbCache(key: string, value: CachedThumbResult) {
  if (THUMB_CACHE.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = THUMB_CACHE.keys().next().value;
    if (oldestKey !== undefined) {
      THUMB_CACHE.delete(oldestKey);
    }
  }
  THUMB_CACHE.set(key, value);
}

function getExtBadge(filePath: string): string {
  const name = filePath.split('/').filter(Boolean).pop() || '';
  const idx = name.lastIndexOf('.');
  if (idx < 0) return '';
  return name.slice(idx + 1, idx + 7).toUpperCase();
}

function formatCompactSize(bytes: number): string {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return idx === 0 ? `${val} B` : `${val.toFixed(1).replace('.', ',')} ${units[idx]}`;
}

interface PopoverCoords {
  left: number;
  top: number;
  placement: 'above' | 'below';
}

function computePopoverCoords(rect: DOMRect): PopoverCoords {
  const popoverW = 300;
  const popoverH = 260;
  const margin = 12;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

  let left = rect.left + rect.width / 2 - popoverW / 2;
  left = Math.max(margin, Math.min(vw - popoverW - margin, left));

  const spaceBelow = vh - rect.bottom - margin;
  const spaceAbove = rect.top - margin;
  if (spaceBelow >= popoverH || spaceBelow >= spaceAbove) {
    return {
      left,
      top: Math.min(vh - popoverH - margin, rect.bottom + 10),
      placement: 'below',
    };
  }
  return {
    left,
    top: Math.max(margin, rect.top - popoverH - 10),
    placement: 'above',
  };
}

interface ExplorerFilePreviewThumbProps {
  file: VirtualFile;
  name: string;
  fallbackIcon: ReactNode;
}

export function ExplorerFilePreviewThumb({
  file,
  name,
  fallbackIcon,
}: ExplorerFilePreviewThumbProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const hoverTimerRef = useRef<number | null>(null);

  const kind = classifyPreviewKind(file.path, file.contentType);
  const extBadge = getExtBadge(file.path);
  const cacheKey = `${file.id}:${file.etag}`;
  const inlineUrl = `/api/files/download?path=${encodeURIComponent(file.path)}`;

  const [inView, setInView] = useState(false);
  const [thumbData, setThumbData] = useState<CachedThumbResult | null>(
    () => THUMB_CACHE.get(cacheKey) ?? null
  );
  const [mediaFailed, setMediaFailed] = useState(false);
  const [hoverPopover, setHoverPopover] = useState<PopoverCoords | null>(null);

  useEffect(() => {
    setMediaFailed(false);
    setThumbData(THUMB_CACHE.get(cacheKey) ?? null);
  }, [cacheKey]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '120px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!inView) return;
    if (THUMB_CACHE.has(cacheKey)) {
      setThumbData(THUMB_CACHE.get(cacheKey)!);
      return;
    }
    if (!shouldAutoPreviewThumbnail(kind, file.size)) return;
    if (kind === 'image' || kind === 'video' || kind === 'audio' || kind === 'binary') {
      return;
    }

    let cancelled = false;
    const abortController = new AbortController();

    const loadMiniPreview = async () => {
      try {
        if (kind === 'text') {
          const res = await fetch(inlineUrl, {
            headers: { Range: 'bytes=0-1023' },
            signal: abortController.signal,
          });
          if (!res.ok && res.status !== 206) {
            throw new Error('Range fetch failed');
          }
          const txt = await res.text();
          if (cancelled) return;
          const entry: CachedThumbResult = { kind, textSnippet: txt };
          setThumbCache(cacheKey, entry);
          setThumbData(entry);
          return;
        }

        if (kind === 'docx') {
          const res = await api.getDocxPreviewHtml(file.path);
          if (cancelled) return;
          const snippet = extractPlainTextSnippet(res.html, 480);
          const entry: CachedThumbResult = { kind, docxSnippet: snippet };
          setThumbCache(cacheKey, entry);
          setThumbData(entry);
          return;
        }

        if (kind === 'pdf') {
          const res = await fetch(inlineUrl, { signal: abortController.signal });
          if (!res.ok) throw new Error('PDF fetch failed');
          const bytes = new Uint8Array(await res.arrayBuffer());
          if (cancelled) return;
          const loadingTask = pdfjsLib.getDocument({ data: bytes });
          const pdfDoc = await loadingTask.promise;
          try {
            const page = await pdfDoc.getPage(1);
            if (cancelled) return;
            const unscaled = page.getViewport({ scale: 1 });
            const targetWidth = 240;
            const scale = Math.max(0.25, Math.min(1.5, targetWidth / Math.max(1, unscaled.width)));
            const viewport = page.getViewport({ scale });
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.floor(viewport.width));
            canvas.height = Math.max(1, Math.floor(viewport.height));
            const ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('No 2d context');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            await page.render({ canvasContext: ctx, viewport, canvas }).promise;
            if (cancelled) return;
            const pdfDataUrl = canvas.toDataURL('image/jpeg', 0.82);
            const entry: CachedThumbResult = { kind, pdfDataUrl };
            setThumbCache(cacheKey, entry);
            setThumbData(entry);
          } finally {
            void loadingTask.destroy();
          }
        }
      } catch {
        if (!cancelled) {
          const entry: CachedThumbResult = { kind, failed: true };
          setThumbCache(cacheKey, entry);
          setThumbData(entry);
        }
      }
    };

    void loadMiniPreview();
    return () => {
      cancelled = true;
      abortController.abort();
    };
  }, [inView, cacheKey, kind, file.path, file.size, inlineUrl]);

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current !== null) {
        window.clearTimeout(hoverTimerRef.current);
      }
    };
  }, []);

  const clearHover = () => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
    setHoverPopover(null);
  };

  const handleMouseEnter = () => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
    }
    hoverTimerRef.current = window.setTimeout(() => {
      if (!containerRef.current) return;
      const rect = containerRef.current.getBoundingClientRect();
      setHoverPopover(computePopoverCoords(rect));
    }, 180);
  };

  const textThumbLines = thumbData?.textSnippet
    ? formatTextThumbnailLines(thumbData.textSnippet, 5, 28)
    : [];
  const textPopoverLines = thumbData?.textSnippet
    ? formatTextThumbnailLines(thumbData.textSnippet, 12, 160)
    : [];
  const docxThumbLines = thumbData?.docxSnippet
    ? formatTextThumbnailLines(thumbData.docxSnippet, 5, 28)
    : [];

  const canRenderImageThumb =
    kind === 'image' && !mediaFailed && shouldAutoPreviewThumbnail('image', file.size);
  const canRenderVideoThumb =
    kind === 'video' && !mediaFailed && shouldAutoPreviewThumbnail('video', file.size);

  return (
    <div
      ref={containerRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={clearHover}
      onMouseDown={clearHover}
      className="relative flex h-[76px] w-full items-center justify-center overflow-hidden rounded-xl border border-black/[0.08] bg-white"
    >
      {canRenderImageThumb ? (
        <img
          src={inlineUrl}
          alt={name}
          loading="lazy"
          onError={() => setMediaFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      ) : canRenderVideoThumb ? (
        <>
          <video
            src={inlineUrl}
            preload="metadata"
            muted
            playsInline
            onError={() => setMediaFailed(true)}
            className="h-full w-full object-cover"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-full border border-white/60 bg-[#171717]/80 text-white">
              <Play className="ml-0.5 h-3 w-3 fill-white" />
            </span>
          </span>
        </>
      ) : kind === 'pdf' && thumbData?.pdfDataUrl ? (
        <div className="flex h-full w-full items-start justify-center bg-[#EFEFEA] p-1">
          <img
            src={thumbData.pdfDataUrl}
            alt={`Prévia de ${name}`}
            className="h-full w-auto max-w-full rounded-[2px] bg-white object-cover shadow"
          />
        </div>
      ) : kind === 'docx' && docxThumbLines.length > 0 ? (
        <div
          aria-hidden="true"
          className="flex h-full w-full flex-col overflow-hidden bg-[#FCFCFA] px-2.5 py-2 text-left text-[#171717]"
        >
          {docxThumbLines.map((line, i) => (
            <span
              key={i}
              className={`block truncate font-sans text-[8.5px] leading-[1.35] ${
                i === 0 ? 'font-semibold text-[#171717]' : 'text-[#6B6B68]'
              }`}
            >
              {line || '\u00A0'}
            </span>
          ))}
        </div>
      ) : kind === 'text' && textThumbLines.length > 0 ? (
        <div
          aria-hidden="true"
          className="relative flex h-full w-full flex-col overflow-hidden bg-[#F7F7F3] px-2.5 py-2 text-left"
        >
          {textThumbLines.map((line, i) => (
            <span
              key={i}
              className="block truncate font-mono text-[8.5px] leading-[1.35] text-[#3F3F3C]"
            >
              {line || '\u00A0'}
            </span>
          ))}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-5 bg-gradient-to-t from-[#F7F7F3] to-transparent"
          />
        </div>
      ) : (
        fallbackIcon
      )}

      {extBadge && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1.5 right-1.5 rounded bg-[#171717]/85 px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wider text-white"
        >
          {extBadge}
        </span>
      )}

      <span
        title="Sincronizado"
        className="pointer-events-none absolute bottom-1.5 left-1.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#557044] text-white"
      >
        <Check className="h-2.5 w-2.5" strokeWidth={3} />
      </span>

      {/* Pre-click floating visual preview on hover */}
      {hoverPopover && (
        <div
          role="tooltip"
          aria-hidden="true"
          style={{ left: hoverPopover.left, top: hoverPopover.top }}
          className="pointer-events-none fixed z-[75] w-[300px] overflow-hidden rounded-2xl border border-black/[0.1] bg-white shadow-2xl"
        >
          <div className="flex h-[185px] w-full items-center justify-center overflow-hidden border-b border-black/[0.08] bg-[#F7F7F3]">
            {canRenderImageThumb ? (
              <img
                src={inlineUrl}
                alt={`Prévia de ${name}`}
                className="h-full w-full object-contain bg-white"
              />
            ) : canRenderVideoThumb ? (
              <video
                src={inlineUrl}
                autoPlay
                loop
                muted
                playsInline
                className="h-full w-full object-contain bg-[#171717]"
              />
            ) : kind === 'pdf' && thumbData?.pdfDataUrl ? (
              <div className="flex h-full w-full items-center justify-center bg-[#EFEFEA] p-2">
                <img
                  src={thumbData.pdfDataUrl}
                  alt={`Página 1 de ${name}`}
                  className="h-full w-auto max-w-full rounded bg-white object-contain shadow-md"
                />
              </div>
            ) : kind === 'docx' && thumbData?.docxSnippet ? (
              <div className="h-full w-full overflow-hidden bg-white p-3.5 text-left text-[#171717]">
                <p className="whitespace-pre-wrap break-words font-sans text-[11px] leading-relaxed">
                  {thumbData.docxSnippet}
                </p>
              </div>
            ) : kind === 'text' && textPopoverLines.length > 0 ? (
              <pre className="h-full w-full overflow-hidden bg-[#F7F7F3] p-3 text-left font-mono text-[10.5px] leading-[1.45] whitespace-pre-wrap break-words text-[#171717]">
                {textPopoverLines.join('\n')}
              </pre>
            ) : (
              <div className="flex flex-col items-center justify-center gap-2 px-4 text-center">
                {kind === 'pdf' || kind === 'docx' ? (
                  <FileText className="h-10 w-10 text-[#B98B38]" />
                ) : (
                  fallbackIcon
                )}
                <span className="text-[11.5px] text-[#6B6B68]">
                  {kind === 'video'
                    ? 'Prévia de vídeo disponível ao abrir'
                    : file.size > 15 * 1024 * 1024
                      ? 'Arquivo grande — clique duplo para pré-visualizar'
                      : 'Sem prévia gráfica em miniatura'}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 bg-white px-3 py-2 text-left">
            <div className="min-w-0">
              <div className="truncate text-[12px] font-semibold text-[#171717]">{name}</div>
              <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] tabular-nums text-[#6B6B68]">
                <span>{formatCompactSize(file.size)}</span>
                <span aria-hidden="true">·</span>
                <span>{new Date(file.modifiedUtc).toLocaleDateString('pt-BR')}</span>
              </div>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#EEF3EA] px-1.5 py-0.5 text-[10px] font-semibold text-[#3F5831]">
              <Eye className="h-2.5 w-2.5" />
              Prévia
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
