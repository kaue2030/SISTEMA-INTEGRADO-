import { useCallback, useEffect, useRef, useState } from 'react';
import { api, DownloadProgressInfo } from '../api/client';

export interface ActiveChunkedDownload {
  fileName: string;
  virtualPath: string;
  info: DownloadProgressInfo;
}

export function useChunkedDownload() {
  const [downloadState, setDownloadState] = useState<ActiveChunkedDownload | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const cancelDownload = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setDownloadState(null);
  }, []);

  const startDownload = useCallback(
    async (
      virtualPath: string,
      opts?: {
        size?: number;
        contentType?: string;
      }
    ) => {
      if (abortControllerRef.current) return;

      const fileName = virtualPath.split('/').filter(Boolean).pop() || 'arquivo.bin';
      const controller = new AbortController();
      abortControllerRef.current = controller;
      setDownloadError(null);
      setDownloadState({
        fileName,
        virtualPath,
        info: {
          progressPct: 0,
          downloadedBytes: 0,
          totalBytes: opts?.size ?? 0,
        },
      });

      try {
        await api.downloadFile(virtualPath, {
          size: opts?.size,
          contentType: opts?.contentType,
          signal: controller.signal,
          onProgress: (info) =>
            setDownloadState({
              fileName,
              virtualPath,
              info,
            }),
        });
      } catch (err) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          const message = err instanceof Error ? err.message : 'Erro ao baixar arquivo.';
          setDownloadError(message);
          throw err;
        }
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
        }
        setDownloadState(null);
      }
    },
    []
  );

  return {
    downloadState,
    downloadError,
    clearDownloadError: () => setDownloadError(null),
    startDownload,
    cancelDownload,
  };
}
