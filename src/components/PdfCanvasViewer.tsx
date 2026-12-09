import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { api } from '../api/client';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfCanvasViewerProps {
  url: string;
  fileName: string;
  virtualPath?: string;
  fileSize?: number;
}

export function PdfCanvasViewer({ url, fileName, virtualPath, fileSize }: PdfCanvasViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [scale, setScale] = useState(1.25);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;

    const load = async () => {
      setLoading(true);
      setError(null);
      setPdfDoc(null);
      setNumPages(0);
      setPageNumber(1);

      try {
        let bytes: Uint8Array;
        if (virtualPath) {
          if (fileSize && fileSize > 150 * 1024 * 1024) {
            throw new Error(
              'PDF acima de 150 MB é grande demais para pré-visualização no navegador. Use o botão Baixar.'
            );
          }
          bytes = await api.fetchFileBytes(virtualPath, fileSize);
        } else {
          const res = await fetch(url);
          if (!res.ok) {
            throw new Error(`Erro ao carregar PDF (HTTP ${res.status})`);
          }
          bytes = new Uint8Array(await res.arrayBuffer());
        }
        if (!active) return;
        loadingTask = pdfjsLib.getDocument({ data: bytes });
        const loadedDoc = await loadingTask.promise;
        if (!active) {
          return;
        }
        setPdfDoc(loadedDoc);
        setNumPages(loadedDoc.numPages);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Não foi possível decodificar este documento PDF.'
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
      if (loadingTask) {
        void loadingTask.destroy();
      }
    };
  }, [url, virtualPath, fileSize]);

  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;
    let cancelled = false;
    let renderTask: pdfjsLib.RenderTask | null = null;

    const renderPage = async () => {
      try {
        const page = await pdfDoc.getPage(pageNumber);
        if (cancelled || !canvasRef.current) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale });
        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderTask = page.render({
          canvasContext: ctx,
          viewport,
          canvas,
        });
        await renderTask.promise;
      } catch (err) {
        if (!cancelled && (err as { name?: string })?.name !== 'RenderingCancelledException') {
          setError('Falha ao renderizar página do PDF.');
        }
      }
    };

    void renderPage();
    return () => {
      cancelled = true;
      if (renderTask) {
        renderTask.cancel();
      }
    };
  }, [pdfDoc, pageNumber, scale]);

  if (loading) {
    return (
      <div className="rounded-2xl border border-black/[0.08] bg-white p-10 text-center text-[13px] text-[#6B6B68]">
        Renderizando PDF ({fileName})...
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-[#B98B38]/35 bg-[#FDF8EC] p-6 text-center">
        <p className="text-[13.5px] font-semibold text-[#8A641E]">
          Não foi possível abrir o PDF inline
        </p>
        <p className="mt-1 text-[12.5px] text-[#6B6B68]">{error}</p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-black/[0.08] bg-white">
      {/* PDF Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.08] bg-[#FCFCFA] px-4 py-2 text-[12px]">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={pageNumber <= 1}
            onClick={() => setPageNumber((p) => Math.max(1, p - 1))}
            aria-label="Página anterior"
            className="rounded-lg border border-black/[0.08] bg-white p-1 text-[#171717] hover:bg-[#F7F7F3] disabled:opacity-40"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span className="px-2 tabular-nums text-[#6B6B68]">
            Página <strong className="font-semibold text-[#171717]">{pageNumber}</strong> de{' '}
            <strong className="font-semibold text-[#171717]">{numPages}</strong>
          </span>
          <button
            type="button"
            disabled={pageNumber >= numPages}
            onClick={() => setPageNumber((p) => Math.min(numPages, p + 1))}
            aria-label="Próxima página"
            className="rounded-lg border border-black/[0.08] bg-white p-1 text-[#171717] hover:bg-[#F7F7F3] disabled:opacity-40"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={scale <= 0.75}
            onClick={() => setScale((s) => Math.max(0.75, Number((s - 0.25).toFixed(2))))}
            aria-label="Diminuir zoom"
            className="rounded-lg border border-black/[0.08] bg-white p-1 text-[#171717] hover:bg-[#F7F7F3] disabled:opacity-40"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="w-12 text-center font-mono tabular-nums text-[#6B6B68]">
            {Math.round((scale / 1.25) * 100)}%
          </span>
          <button
            type="button"
            disabled={scale >= 2.5}
            onClick={() => setScale((s) => Math.min(2.5, Number((s + 0.25).toFixed(2))))}
            aria-label="Aumentar zoom"
            className="rounded-lg border border-black/[0.08] bg-white p-1 text-[#171717] hover:bg-[#F7F7F3] disabled:opacity-40"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Canvas Container */}
      <div className="flex max-h-[60vh] justify-center overflow-auto bg-[#EFEFEA] p-4">
        <canvas
          ref={canvasRef}
          aria-label={`Página ${pageNumber} de ${fileName}`}
          className="rounded shadow-md"
        />
      </div>
    </div>
  );
}
