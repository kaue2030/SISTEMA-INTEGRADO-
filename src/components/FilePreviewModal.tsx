import { useEffect, useState } from 'react';
import {
  Download,
  Eye,
  FileArchive,
  FileCode2,
  FileText,
  Film,
  Image as ImageIcon,
  Music,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { DEFAULT_HTTP_SLICE_BYTES } from '../core/chunkedUpload';
import {
  buildDocxPreviewDocument,
  classifyPreviewKind,
  PreviewKind,
} from '../core/previewClassifier';
import { VirtualFile } from '../core/types';
import { useChunkedDownload } from '../hooks/useChunkedDownload';
import { CompatVideoPlayer } from './CompatVideoPlayer';
import { PdfCanvasViewer } from './PdfCanvasViewer';

export { classifyPreviewKind, type PreviewKind };

function formatSize(bytes: number): string {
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

function formatHexPreview(bytes: Uint8Array): string {
  const lines: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 16) {
    const slice = bytes.subarray(offset, offset + 16);
    const hex = Array.from(slice)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join(' ')
      .padEnd(47, ' ');
    const ascii = Array.from(slice)
      .map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : '.'))
      .join('');
    lines.push(`${offset.toString(16).padStart(4, '0')}  ${hex}  |${ascii}|`);
  }
  return lines.join('\n');
}

interface FilePreviewModalProps {
  virtualPath: string;
  initialFile?: VirtualFile | null;
  onClose: () => void;
}

export function FilePreviewModal({
  virtualPath,
  initialFile = null,
  onClose,
}: FilePreviewModalProps) {
  const [fileMeta, setFileMeta] = useState<VirtualFile | null>(initialFile);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [textPreview, setTextPreview] = useState<string>('');
  const [docxHtml, setDocxHtml] = useState<string>('');
  const [hexPreview, setHexPreview] = useState<string>('');
  const [imageObjectUrl, setImageObjectUrl] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const { downloadState, downloadError, startDownload } = useChunkedDownload();

  const fileName = virtualPath.split('/').filter(Boolean).pop() || virtualPath;
  const inlineUrl = `/api/files/download?path=${encodeURIComponent(virtualPath)}`;

  const handleDownloadFile = async () => {
    await startDownload(virtualPath, {
      size: fileMeta?.size,
      contentType: fileMeta?.contentType,
    }).catch(() => {
      // Error surfaced via downloadError state
    });
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  useEffect(() => {
    let active = true;
    const abortController = new AbortController();
    let createdObjectUrl: string | null = null;

    const loadPreview = async () => {
      setLoading(true);
      setError(null);
      setMediaError(null);
      setTextPreview('');
      setDocxHtml('');
      setHexPreview('');
      setImageObjectUrl(null);

      try {
        let resolvedFile = initialFile;
        if (!resolvedFile) {
          const metaRes = await api.getFileMeta(virtualPath);
          resolvedFile = metaRes.file;
        }
        if (!active) return;
        setFileMeta(resolvedFile);

        const kind = classifyPreviewKind(resolvedFile.path, resolvedFile.contentType);
        if (kind === 'docx') {
          const docxRes = await api.getDocxPreviewHtml(resolvedFile.path);
          if (active) setDocxHtml(docxRes.html);
        } else if (kind === 'image' && resolvedFile.size > DEFAULT_HTTP_SLICE_BYTES) {
          if (resolvedFile.size > 150 * 1024 * 1024) {
            throw new Error(
              'Imagem acima de 150 MB é grande demais para pré-visualização inline. Use o botão Baixar.'
            );
          }
          const bytes = await api.fetchFileBytes(
            resolvedFile.path,
            resolvedFile.size,
            undefined,
            abortController.signal
          );
          if (!active) return;
          const blob = new Blob([bytes as unknown as BlobPart], {
            type: resolvedFile.contentType || 'image/png',
          });
          createdObjectUrl = URL.createObjectURL(blob);
          setImageObjectUrl(createdObjectUrl);
        } else if (kind === 'text') {
          if (resolvedFile.size === 0) {
            setTextPreview('(Arquivo vazio — 0 bytes)');
          } else {
            const res = await fetch(inlineUrl, {
              headers: { Range: 'bytes=0-65535' },
              signal: abortController.signal,
            });
            if (!res.ok && res.status !== 206) {
              throw new Error(`Erro ao carregar texto (HTTP ${res.status})`);
            }
            const txt = await res.text();
            if (active) setTextPreview(txt);
          }
        } else if (kind === 'binary' && resolvedFile.size > 0) {
          const res = await fetch(inlineUrl, {
            headers: { Range: 'bytes=0-255' },
            signal: abortController.signal,
          });
          if (res.ok || res.status === 206) {
            const buf = new Uint8Array(await res.arrayBuffer());
            if (active) setHexPreview(formatHexPreview(buf));
          }
        }
      } catch (err) {
        if (active && (err as { name?: string })?.name !== 'AbortError') {
          setError(
            err instanceof Error
              ? err.message
              : 'Não foi possível pré-visualizar este arquivo.'
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadPreview();
    return () => {
      active = false;
      abortController.abort();
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [virtualPath, initialFile, inlineUrl]);

  const kind: PreviewKind = classifyPreviewKind(
    fileMeta?.path || virtualPath,
    fileMeta?.contentType
  );

  const renderKindIcon = () => {
    switch (kind) {
      case 'image':
        return <ImageIcon className="h-4 w-4 text-[#557044]" />;
      case 'video':
        return <Film className="h-4 w-4 text-[#557044]" />;
      case 'audio':
        return <Music className="h-4 w-4 text-[#557044]" />;
      case 'pdf':
      case 'docx':
        return <FileText className="h-4 w-4 text-[#B98B38]" />;
      case 'text':
        return <FileCode2 className="h-4 w-4 text-[#557044]" />;
      default:
        return <FileArchive className="h-4 w-4 text-[#B98B38]" />;
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Pré-visualização de ${fileName}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
    >
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-[22px] border border-black/[0.08] bg-[#EFEFEA] shadow-2xl">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-black/[0.08] bg-[#FCFCFA] px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-black/[0.08] bg-[#F7F7F3]">
              {renderKindIcon()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-[15px] font-semibold tracking-[-0.015em] text-[#171717]">
                  {fileName}
                </h2>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6B6B68]">
                  <span aria-hidden="true">·</span>
                  <Eye className="h-3 w-3" />
                  Pré-visualização
                </span>
              </div>
              <p className="truncate font-mono text-[11.5px] tabular-nums text-[#6B6B68]">
                {virtualPath}
                {fileMeta
                  ? ` · ${formatSize(fileMeta.size)} · ${fileMeta.chunks.length} ${fileMeta.chunks.length === 1 ? 'chunk' : 'chunks'}`
                  : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {fileMeta && (
              <button
                type="button"
                disabled={downloadState !== null}
                onClick={() => void handleDownloadFile()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] bg-white px-3 py-1.5 text-[12.5px] font-medium text-[#171717] transition-colors hover:bg-[#F7F7F3] disabled:opacity-60"
              >
                <Download className="h-3.5 w-3.5 text-[#B98B38]" />
                {downloadState ? `Baixando ${downloadState.info.progressPct}%` : 'Baixar'}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar pré-visualização"
              className="rounded-xl border border-black/[0.08] bg-white p-1.5 text-[#6B6B68] hover:text-[#171717]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {downloadState && (
          <div
            role="status"
            aria-label="Progresso do download"
            className="border-b border-black/[0.08] bg-white px-5 py-2.5"
          >
            <div className="flex items-center justify-between gap-3 text-[12px]">
              <span className="text-[#3F3F3C]">
                Baixando em partes
                {downloadState.info.totalParts && downloadState.info.totalParts > 1
                  ? ` (${downloadState.info.currentPart ?? 1}/${downloadState.info.totalParts})`
                  : '...'}
              </span>
              <span className="tabular-nums font-medium text-[#171717]">
                {formatSize(downloadState.info.downloadedBytes)} / {formatSize(downloadState.info.totalBytes)} ({downloadState.info.progressPct}%)
              </span>
            </div>
            <div className="mt-1.5 h-[4px] w-full overflow-hidden rounded-full bg-black/[0.08]">
              <div
                className="h-full rounded-full bg-[#557044] transition-all duration-200"
                style={{ width: `${Math.max(2, downloadState.info.progressPct)}%` }}
              />
            </div>
          </div>
        )}

        {downloadError && (
          <div className="border-b border-[#C46A52]/30 bg-[#FDF1ED] px-5 py-2 text-[12.5px] text-[#9A422B]">
            {downloadError}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="rounded-2xl border border-black/[0.08] bg-white p-10 text-center text-[13.5px] text-[#6B6B68]">
              Carregando pré-visualização direto da Nube (sem baixar para o disco)...
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-[#B98B38]/35 bg-[#FDF8EC] p-6 text-center">
              <p className="text-[14px] font-semibold text-[#8A641E]">
                Pré-visualização indisponível no momento
              </p>
              <p className="mt-1.5 text-[13px] text-[#6B6B68]">{error}</p>
            </div>
          ) : (
            <>
              {kind === 'image' && (
                <div className="flex flex-col items-center justify-center rounded-2xl border border-black/[0.08] bg-white p-4">
                  {mediaError ? (
                    <p className="py-8 text-[13px] text-[#9A422B]">{mediaError}</p>
                  ) : (
                    <img
                      src={imageObjectUrl || inlineUrl}
                      alt={fileName}
                      onError={() => setMediaError('Não foi possível decodificar esta imagem no navegador.')}
                      className="max-h-[64vh] max-w-full rounded-xl object-contain"
                    />
                  )}
                </div>
              )}

              {kind === 'video' && (
                <CompatVideoPlayer
                  sourceKey={virtualPath}
                  fileName={fileName}
                  contentType={fileMeta?.contentType}
                  nativeSrc={inlineUrl}
                  compatSrcBase={`/api/files/stream-compat?path=${encodeURIComponent(virtualPath)}`}
                  probeFn={() => api.probeFileMedia(virtualPath)}
                  autoPlay={false}
                  maxHeightClass="max-h-[64vh]"
                  fallbackNote="Em modo Demo os vídeos de exemplo são placeholders sintéticos; com arquivos reais (MP4, MKV, AC3/DTS/Dual Áudio) a reprodução e conversão de áudio funcionam normalmente."
                />
              )}

              {kind === 'audio' && (
                <div className="rounded-2xl border border-black/[0.08] bg-white p-8 text-center">
                  <Music className="mx-auto mb-3 h-10 w-10 text-[#557044]" />
                  <p className="mb-4 text-[13.5px] font-semibold text-[#171717]">{fileName}</p>
                  <audio controls src={inlineUrl} className="mx-auto w-full max-w-lg" />
                </div>
              )}

              {kind === 'pdf' && (
                <PdfCanvasViewer
                  url={inlineUrl}
                  fileName={fileName}
                  virtualPath={virtualPath}
                  fileSize={fileMeta?.size}
                />
              )}

              {kind === 'docx' && (
                <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.08] bg-[#FCFCFA] px-4 py-2 text-[12px] text-[#6B6B68]">
                    <span>Documento Word (.docx) · Renderizado diretamente da nuvem</span>
                    <button
                      type="button"
                      disabled={downloadState !== null}
                      onClick={() => void handleDownloadFile()}
                      className="font-semibold text-[#171717] hover:underline disabled:opacity-60"
                    >
                      {downloadState ? `Baixando ${downloadState.info.progressPct}%` : 'Baixar original'}
                    </button>
                  </div>
                  <div className="overflow-auto bg-[#EFEFEA] p-2">
                    <iframe
                      sandbox=""
                      title={`Documento ${fileName}`}
                      srcDoc={buildDocxPreviewDocument(fileName, docxHtml)}
                      className="mx-auto block h-[560px] w-[820px] shrink-0 rounded border border-black/[0.08] bg-white"
                    />
                  </div>
                </div>
              )}

              {kind === 'text' && (
                <div className="rounded-2xl border border-black/[0.08] bg-white p-4">
                  <div className="mb-2 flex items-center justify-between text-[11.5px] tabular-nums text-[#6B6B68]">
                    <span>
                      Leitura via streaming HTTP Range (sem download completo)
                    </span>
                    {fileMeta && fileMeta.size > 65536 && (
                      <span className="font-medium text-[#8A641E]">
                        Exibindo primeiros 64 KB de {formatSize(fileMeta.size)}
                      </span>
                    )}
                  </div>
                  <pre className="max-h-[58vh] overflow-auto rounded-xl border border-black/[0.08] bg-[#F7F7F3] p-3.5 font-mono text-[12.5px] leading-relaxed whitespace-pre-wrap text-[#171717]">
                    {textPreview}
                  </pre>
                </div>
              )}

              {kind === 'binary' && (
                <div className="space-y-4 rounded-2xl border border-black/[0.08] bg-white p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-[14px] font-semibold text-[#171717]">
                        Pré-visualização visual indisponível para este formato
                      </p>
                      <p className="mt-1 text-[12.5px] text-[#6B6B68]">
                        Arquivos compactados ou binários ({fileMeta?.contentType || 'application/octet-stream'}) não possuem visualização direta no navegador. Baixe o arquivo para abri-lo no programa correspondente.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={downloadState !== null}
                      onClick={() => void handleDownloadFile()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#171717] px-4 py-2 text-[12.5px] font-semibold text-white hover:bg-[#2E2E2B] disabled:opacity-60 whitespace-nowrap shrink-0"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {downloadState
                        ? `Baixando ${downloadState.info.progressPct}%`
                        : 'Baixar arquivo completo'}
                    </button>
                  </div>
                  {hexPreview && (
                    <details className="rounded-xl border border-black/[0.08] bg-[#F7F7F3] px-3.5 py-2.5">
                      <summary className="cursor-pointer select-none text-[12px] font-medium text-[#6B6B68] hover:text-[#171717]">
                        Inspeção técnica: primeiros 256 bytes (hexadecimal)
                      </summary>
                      <pre className="mt-3 max-h-60 overflow-auto rounded-lg border border-black/[0.08] bg-white p-3 font-mono text-[11.5px] text-[#171717]">
                        {hexPreview}
                      </pre>
                    </details>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
