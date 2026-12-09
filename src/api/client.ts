import {
  computeDownloadRanges,
  computeUploadSlices,
  DEFAULT_DOWNLOAD_SLICE_BYTES,
} from '../core/chunkedUpload';
import { MediaProbeResult } from '../core/mediaProbeUtils';
import { TmdbMovieMatch } from '../core/tmdbClient';
import {
  AppSettings,
  AuthState,
  DependencyStatus,
  HubSyncSummary,
  IndexStats,
  LogEntry,
  MobilePairingLink,
  OpenedHubSeriesResult,
  PairedMobileDevice,
  QueueSnapshot,
  RootFolderSummary,
  StreamingChannel,
  StreamingHubEntry,
  StreamingMediaItem,
  TelegramAccountInfo,
  TrashEntry,
  VirtualFile,
  VirtualFolder,
} from '../core/types';
import {
  KaiaAccessEntry,
  KaiaClientDepartmentSpec,
  KaiaFinanceRecord,
  KaiaImportAmbiguity,
  KaiaPersistedState,
  KaiaProject,
  KaiaProspectLead,
  KaiaProspectStatus,
  KaiaQuoteInput,
  KaiaQuoteRecord,
  KaiaSectionName,
  KaiaStudioProfile,
} from '../core/groupKaiaEngine';
import type { KaiaContractKind } from '../utils/contractPdf';

export interface ClientDriveFileItem {
  name: string;
  virtualPath: string;
  size: number;
  sizeText: string;
  contentType: string;
  modifiedAtUtc: string;
}

export interface ClientDriveFolderSummary {
  section: KaiaSectionName;
  departmentId: KaiaClientDepartmentSpec['id'];
  departmentLabel: string;
  folderPath: string;
  description: string;
  files: ClientDriveFileItem[];
}

export interface ClientDriveTreePayload {
  rootPath: string;
  departments: readonly KaiaClientDepartmentSpec[];
  folders: ClientDriveFolderSummary[];
}

export interface GroupKaiaDocFolderListing {
  id: string;
  department: string;
  title: string;
  path: string;
  description: string;
  files: ClientDriveFileItem[];
}

export interface GroupKaiaDocumentationPayload {
  ok: boolean;
  rootPath: string;
  createdCount?: number;
  folders: GroupKaiaDocFolderListing[];
}

export interface GroupKaiaConnectionInfo {
  storageMode: 'demo' | 'telegram';
  driveLetter: string;
  mounted: boolean;
  accountName: string | null;
  telegramSynced: boolean;
}

export interface GroupKaiaStatePayload extends KaiaPersistedState {
  connection: GroupKaiaConnectionInfo;
}

export interface GroupKaiaImportSummary {
  totalRead: number;
  newCount: number;
  updatedCount: number;
  unchangedCount: number;
  totalFinal?: number;
  skippedInvalidCount?: number;
  ambiguousMatches: KaiaImportAmbiguity[];
  newPreview: Array<{ id: string; nombre: string; zona: string; prioridad: 'A' | 'B' }>;
  updatedPreview: Array<{ id: string; nombre: string; changedFields: string[] }>;
  state?: GroupKaiaStatePayload;
}

export interface StreamingCatalogPayload {
  channels: StreamingChannel[];
  availableChannels?: StreamingChannel[];
  hiddenAdminChannelCount?: number;
  selectedChannelId: number | 'all';
  items: StreamingMediaItem[];
  hubEntries?: StreamingHubEntry[];
  hubSyncSummary?: HubSyncSummary;
  tmdbConfigured?: boolean;
}

export interface AppStatePayload {
  authState: AuthState;
  isRestoringSession?: boolean;
  hasSavedSessionToReconnect?: boolean;
  account: TelegramAccountInfo | null;
  hasSavedCredentials: boolean;
  savedApiId: string;
  pendingPhoneStage: 'code' | '2fa' | null;
  qrLogin: { tokenUrl: string; dataUrl: string; expiresUtc: string } | null;
  lastAuthError?: string | null;
  twoFactorHint?: string | null;
  isDemoMode?: boolean;
  mounted: boolean;
  driveLetter: string;
  stats: IndexStats;
  rootFolders: RootFolderSummary[];
  trash: TrashEntry[];
  queue: QueueSnapshot;
  settings: AppSettings;
  dependencies: DependencyStatus;
  logs: LogEntry[];
}

export interface DirectoryListing {
  path: string;
  folder?: VirtualFolder;
  folders: VirtualFolder[];
  files: VirtualFile[];
}

export interface UploadProgressInfo {
  phase: 'browser' | 'telegram' | 'finalizing';
  progressPct: number;
  uploadedBytes: number;
  totalBytes: number;
  currentSlice?: number;
  totalSlices?: number;
}

export interface DownloadProgressInfo {
  progressPct: number;
  downloadedBytes: number;
  totalBytes: number;
  currentPart?: number;
  totalParts?: number;
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  const text = await res.text().catch(() => '');
  if (!text) return fallback;
  try {
    const parsed = JSON.parse(text) as { error?: string };
    if (parsed?.error) return parsed.error;
  } catch {
    // Response was plain text or HTML (e.g. reverse proxy 413/502)
  }
  return fallback;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, `Erro HTTP ${res.status}`));
  }
  return (await res.json()) as T;
}

const ERP_TOKEN_KEY = 'teledisco_erp_token_v1';

export function getAuthToken(): string {
  try {
    return window.sessionStorage.getItem(ERP_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setAuthToken(token: string): void {
  try {
    window.sessionStorage.setItem(ERP_TOKEN_KEY, token);
  } catch {
    // Ignore storage quota / restriction
  }
}

export function clearAuthToken(): void {
  try {
    window.sessionStorage.removeItem(ERP_TOKEN_KEY);
  } catch {
    // Ignore storage error
  }
}

export async function apiRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init?.headers as Record<string, string> | undefined) ?? {}),
  };
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(url, {
    ...init,
    headers,
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, `Error HTTP ${res.status}`));
  }
  return (await res.json()) as T;
}

async function uploadViaSlicedSession<TResult>(
  initPayload: Record<string, unknown>,
  file: File,
  onProgress?: (info: UploadProgressInfo) => void,
  preSlicedChunks?: Blob[]
): Promise<TResult> {
  const initRes = await requestJson<{
    uploadId: string;
    sliceSize: number;
    totalSlices: number;
  }>('/api/uploads/init', {
    method: 'POST',
    body: JSON.stringify(initPayload),
  });

  const { uploadId, sliceSize } = initRes;
  const slices = computeUploadSlices(file.size, sliceSize);
  const canUsePreSliced =
    Array.isArray(preSlicedChunks) &&
    preSlicedChunks.length === slices.length &&
    preSlicedChunks.every((chunk, idx) => chunk.size === slices[idx]?.length);
  let aborted = false;

  try {
    for (const slice of slices) {
      const blob = canUsePreSliced
        ? preSlicedChunks![slice.index]
        : file.slice(slice.offset, slice.offset + slice.length);
      let uploadedSlice = false;
      let lastErr: Error | null = null;

      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const partRes = await fetch(
            `/api/uploads/${encodeURIComponent(uploadId)}/part?index=${slice.index}`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/octet-stream',
              },
              body: blob,
            }
          );
          if (!partRes.ok) {
            const msg = await parseErrorMessage(
              partRes,
              `Erro ao enviar parte ${slice.index + 1}/${slices.length} (HTTP ${partRes.status})`
            );
            // Retry only 5xx proxy/transient errors, fail immediately on 4xx
            if (partRes.status >= 500 && attempt < 2) {
              lastErr = new Error(msg);
              await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
              continue;
            }
            throw new Error(msg);
          }
          uploadedSlice = true;
          break;
        } catch (err) {
          lastErr = err instanceof Error ? err : new Error('Falha de rede durante envio.');
          if (attempt < 2) {
            await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
            continue;
          }
        }
      }

      if (!uploadedSlice) {
        throw lastErr ?? new Error('Falha ao enviar parte do arquivo.');
      }

      const uploadedBytes = slice.offset + slice.length;
      const pct =
        file.size > 0 ? Math.min(50, Math.round((uploadedBytes / file.size) * 50)) : 50;
      onProgress?.({
        phase: 'browser',
        progressPct: pct,
        uploadedBytes,
        totalBytes: file.size,
        currentSlice: slice.index + 1,
        totalSlices: slices.length,
      });
    }

    await requestJson<{ uploadId: string; status: string }>(
      `/api/uploads/${encodeURIComponent(uploadId)}/complete`,
      {
        method: 'POST',
        body: '{}',
      }
    );

    // Poll until background Telegram/index processing completes
    while (true) {
      await new Promise((r) => setTimeout(r, 250));
      const statusRes = await requestJson<
        TResult & {
          status: 'uploading' | 'processing' | 'completed' | 'failed' | 'cancelled';
          phase: 'browser' | 'telegram' | 'finalizing';
          progressPct: number;
          bytesTransferred: number;
          totalSize: number;
          error?: string;
        }
      >(`/api/uploads/${encodeURIComponent(uploadId)}`);

      if (statusRes.status === 'failed') {
        throw new Error(statusRes.error || 'Falha ao processar arquivo no servidor.');
      }
      if (statusRes.status === 'cancelled') {
        throw new Error('Envio cancelado.');
      }

      onProgress?.({
        phase: statusRes.phase,
        progressPct: statusRes.progressPct,
        uploadedBytes: statusRes.bytesTransferred,
        totalBytes: statusRes.totalSize,
      });

      if (statusRes.status === 'completed') {
        return statusRes;
      }
    }
  } catch (err) {
    aborted = true;
    void fetch(`/api/uploads/${encodeURIComponent(uploadId)}`, { method: 'DELETE' }).catch(() => {});
    throw err;
  } finally {
    if (aborted) {
      void fetch(`/api/uploads/${encodeURIComponent(uploadId)}`, { method: 'DELETE' }).catch(() => {});
    }
  }
}

async function streamFileRanges(
  virtualPath: string,
  totalSize: number,
  onChunk: (chunk: Uint8Array, startOffset: number) => Promise<void>,
  onProgress?: (info: DownloadProgressInfo) => void,
  signal?: AbortSignal
): Promise<void> {
  const ranges = computeDownloadRanges(totalSize, DEFAULT_DOWNLOAD_SLICE_BYTES);
  const downloadUrl = `/api/files/download?path=${encodeURIComponent(virtualPath)}`;

  for (const r of ranges) {
    if (signal?.aborted) {
      throw new DOMException('Download cancelado.', 'AbortError');
    }

    let chunk: Uint8Array | null = null;
    let lastErr: Error | null = null;

    for (let attempt = 0; attempt < 3; attempt++) {
      if (signal?.aborted) {
        throw new DOMException('Download cancelado.', 'AbortError');
      }
      try {
        const res = await fetch(downloadUrl, {
          headers: { Range: `bytes=${r.start}-${r.endInclusive}` },
          signal,
        });
        if (!res.ok && res.status !== 206) {
          const msg = await parseErrorMessage(
            res,
            `Erro no download parte ${r.index + 1}/${ranges.length} (HTTP ${res.status})`
          );
          if (res.status >= 500 && attempt < 2) {
            lastErr = new Error(msg);
            await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
            continue;
          }
          throw new Error(msg);
        }
        chunk = new Uint8Array(await res.arrayBuffer());
        break;
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') {
          throw err;
        }
        lastErr = err instanceof Error ? err : new Error('Falha de rede durante download.');
        if (attempt < 2) {
          await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
          continue;
        }
      }
    }

    if (!chunk) {
      throw lastErr ?? new Error('Falha ao baixar parte do arquivo.');
    }

    await onChunk(chunk, r.start);

    const downloadedBytes = r.endInclusive + 1;
    onProgress?.({
      progressPct: Math.min(100, Math.round((downloadedBytes / totalSize) * 100)),
      downloadedBytes,
      totalBytes: totalSize,
      currentPart: r.index + 1,
      totalParts: ranges.length,
    });
  }
}

export const api = {
  getState: () => requestJson<AppStatePayload>('/api/state'),

  saveCredentials: (apiId: string, apiHash: string) =>
    requestJson<{ ok: boolean; state: AppStatePayload }>('/api/auth/credentials', {
      method: 'POST',
      body: JSON.stringify({ apiId, apiHash }),
    }),

  startQrLogin: () =>
    requestJson<{ ok: boolean; state: AppStatePayload }>('/api/auth/qr/start', {
      method: 'POST',
      body: '{}',
    }),

  cancelQrLogin: () =>
    requestJson<{ ok: boolean; state: AppStatePayload }>('/api/auth/qr/cancel', {
      method: 'POST',
      body: '{}',
    }),

  startPhoneLogin: (phone: string) =>
    requestJson<{ ok: boolean; note?: string; state: AppStatePayload }>('/api/auth/phone/start', {
      method: 'POST',
      body: JSON.stringify({ phone }),
    }),

  submitPhoneStep: (value: string) =>
    requestJson<{ ok: boolean; state: AppStatePayload }>('/api/auth/phone/step', {
      method: 'POST',
      body: JSON.stringify({ value }),
    }),

  loginDemo: () =>
    requestJson<{ ok: boolean; state: AppStatePayload }>('/api/auth/demo', {
      method: 'POST',
      body: '{}',
    }),

  reconnectSavedSession: () =>
    requestJson<{ ok: boolean; state: AppStatePayload }>('/api/auth/reconnect', {
      method: 'POST',
      body: '{}',
    }),

  logout: () =>
    requestJson<{ ok: boolean; state: AppStatePayload }>('/api/auth/logout', {
      method: 'POST',
      body: '{}',
    }),

  mountDrive: (driveLetter: string) =>
    requestJson<{ ok: boolean; state: AppStatePayload }>('/api/mount', {
      method: 'POST',
      body: JSON.stringify({ driveLetter }),
    }),

  unmountDrive: () =>
    requestJson<{ ok: boolean; state: AppStatePayload }>('/api/unmount', {
      method: 'POST',
      body: '{}',
    }),

  listDirectory: (dirPath: string) =>
    requestJson<DirectoryListing>(`/api/files?path=${encodeURIComponent(dirPath)}`),

  getFolderTree: () =>
    requestJson<{ folders: VirtualFolder[] }>('/api/folders/tree'),

  searchFiles: (params: {
    path?: string;
    q?: string;
    scope?: 'folder' | 'all';
    dateFrom?: string;
    dateTo?: string;
    type?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params.path) qs.set('path', params.path);
    if (params.q) qs.set('q', params.q);
    if (params.scope) qs.set('scope', params.scope);
    if (params.dateFrom) qs.set('dateFrom', params.dateFrom);
    if (params.dateTo) qs.set('dateTo', params.dateTo);
    if (params.type) qs.set('type', params.type);
    return requestJson<{ folders: VirtualFolder[]; files: VirtualFile[] }>(`/api/files/search?${qs.toString()}`);
  },

  getFileMeta: (filePath: string) =>
    requestJson<{ file: VirtualFile }>(`/api/files/meta?path=${encodeURIComponent(filePath)}`),

  getDocxPreviewHtml: (filePath: string) =>
    requestJson<{ html: string; warnings: number }>(
      `/api/files/docx-html?path=${encodeURIComponent(filePath)}`
    ),

  createFolder: (folderPath: string, createTelegramChannel = false) =>
    requestJson<{ folder: VirtualFolder; state: AppStatePayload }>('/api/folders', {
      method: 'POST',
      body: JSON.stringify({ path: folderPath, createTelegramChannel }),
    }),

  linkFolderChannel: (folderPath: string) =>
    requestJson<{ folder: VirtualFolder; state: AppStatePayload }>('/api/folders/link-channel', {
      method: 'POST',
      body: JSON.stringify({ path: folderPath }),
    }),

  uploadFile: async (
    targetPath: string,
    file: File,
    onProgress?: (info: UploadProgressInfo) => void,
    preSlicedChunks?: Blob[]
  ) => {
    const res = await uploadViaSlicedSession<{ file: VirtualFile; state: AppStatePayload }>(
      {
        kind: 'file',
        targetPath,
        fileName: file.name,
        totalSize: file.size,
        contentType: file.type || 'application/octet-stream',
      },
      file,
      onProgress,
      preSlicedChunks
    );
    return { file: res.file, state: res.state };
  },

  fetchFileBytes: async (
    virtualPath: string,
    knownSize?: number,
    onProgress?: (info: DownloadProgressInfo) => void,
    signal?: AbortSignal
  ): Promise<Uint8Array> => {
    let totalSize = knownSize;
    if (totalSize === undefined || !Number.isFinite(totalSize)) {
      const metaRes = await requestJson<{ file: VirtualFile }>(
        `/api/files/meta?path=${encodeURIComponent(virtualPath)}`
      );
      totalSize = metaRes.file.size;
    }
    if (totalSize <= 0) {
      onProgress?.({ progressPct: 100, downloadedBytes: 0, totalBytes: 0 });
      return new Uint8Array(0);
    }

    const out = new Uint8Array(totalSize);
    await streamFileRanges(
      virtualPath,
      totalSize,
      async (chunk, start) => {
        out.set(chunk, start);
      },
      onProgress,
      signal
    );
    return out;
  },

  downloadFile: async (
    virtualPath: string,
    opts?: {
      size?: number;
      contentType?: string;
      onProgress?: (info: DownloadProgressInfo) => void;
      signal?: AbortSignal;
    }
  ): Promise<void> => {
    const fileName = virtualPath.split('/').filter(Boolean).pop() || 'arquivo.bin';

    // For very large files (>256 MB), attempt direct disk streaming via File System Access API
    // synchronously while user gesture is active; gracefully fall back to Blob inside iframes.
    type WritableHandle = {
      write: (data: BufferSource | Blob | string) => Promise<void>;
      close: () => Promise<void>;
      abort?: () => Promise<void>;
    };
    type SavePickerWindow = Window & {
      showSaveFilePicker?: (options?: { suggestedName?: string }) => Promise<{
        createWritable: () => Promise<WritableHandle>;
      }>;
    };

    let writable: WritableHandle | null = null;
    const win = window as SavePickerWindow;
    if ((opts?.size ?? 0) > 256 * 1024 * 1024 && typeof win.showSaveFilePicker === 'function') {
      try {
        const handle = await win.showSaveFilePicker({ suggestedName: fileName });
        writable = await handle.createWritable();
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') {
          return;
        }
        // SecurityError / NotAllowedError inside iframe -> fall back to Blob assembly
        writable = null;
      }
    }

    let totalSize = opts?.size;
    let contentType = opts?.contentType || 'application/octet-stream';
    if (totalSize === undefined || !Number.isFinite(totalSize)) {
      const metaRes = await requestJson<{ file: VirtualFile }>(
        `/api/files/meta?path=${encodeURIComponent(virtualPath)}`
      );
      totalSize = metaRes.file.size;
      contentType = metaRes.file.contentType || contentType;
    }

    const triggerBlobSave = (blob: Blob) => {
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = fileName;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    };

    if (totalSize <= 0) {
      opts?.onProgress?.({ progressPct: 100, downloadedBytes: 0, totalBytes: 0 });
      if (writable) {
        await writable.close();
      } else {
        triggerBlobSave(new Blob([], { type: contentType }));
      }
      return;
    }

    const blobParts: BlobPart[] = [];

    try {
      await streamFileRanges(
        virtualPath,
        totalSize,
        async (chunk) => {
          if (writable) {
            await writable.write(chunk as unknown as BufferSource);
          } else {
            blobParts.push(chunk as unknown as BlobPart);
          }
        },
        opts?.onProgress,
        opts?.signal
      );

      if (writable) {
        await writable.close();
      } else {
        triggerBlobSave(new Blob(blobParts, { type: contentType }));
      }
    } catch (err) {
      if (writable?.abort) {
        await writable.abort().catch(() => {});
      }
      throw err;
    }
  },

  moveItem: (sourcePath: string, destPath: string) =>
    requestJson<{ ok: boolean; state: AppStatePayload }>('/api/files/move', {
      method: 'POST',
      body: JSON.stringify({ sourcePath, destPath }),
    }),

  deleteItem: (targetPath: string, permanent = false) =>
    requestJson<{ ok: boolean; permanent?: boolean; telegramDeleted?: number; telegramFailed?: number; state: AppStatePayload }>(
      `/api/files?path=${encodeURIComponent(targetPath)}${permanent ? '&permanent=1' : ''}`,
      { method: 'DELETE' }
    ),

  restoreTrash: (id: string) =>
    requestJson<{ ok: boolean; state: AppStatePayload }>(`/api/trash/${encodeURIComponent(id)}/restore`, {
      method: 'POST',
      body: '{}',
    }),

  deleteTrashPermanent: (id: string) =>
    requestJson<{ ok: boolean; telegramDeleted?: number; telegramFailed?: number; state: AppStatePayload }>(
      `/api/trash/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),

  emptyTrash: () =>
    requestJson<{ ok: boolean; removed: number; telegramDeleted?: number; telegramFailed?: number; state: AppStatePayload }>(
      '/api/trash/empty',
      {
        method: 'POST',
        body: '{}',
      }
    ),

  syncPull: () =>
    requestJson<{ ok: boolean; state: AppStatePayload }>('/api/sync/pull', {
      method: 'POST',
      body: '{}',
    }),

  rebuildIndex: () =>
    requestJson<{ ok: boolean; state: AppStatePayload }>('/api/sync/rebuild', {
      method: 'POST',
      body: '{}',
    }),

  pauseTransfers: () =>
    requestJson<{ ok: boolean; state: AppStatePayload }>('/api/transfers/pause', {
      method: 'POST',
      body: '{}',
    }),

  resumeTransfers: () =>
    requestJson<{ ok: boolean; state: AppStatePayload }>('/api/transfers/resume', {
      method: 'POST',
      body: '{}',
    }),

  saveOptions: (opts: {
    autoMountOnStartup: boolean;
    startMinimized: boolean;
    cacheMaxSizeGb: number;
    customCacheDirectory: string | null;
  }) =>
    requestJson<{ ok: boolean; state: AppStatePayload }>('/api/options', {
      method: 'POST',
      body: JSON.stringify(opts),
    }),

  clearLocalCache: () =>
    requestJson<{ ok: boolean; state: AppStatePayload }>('/api/options/clear-cache', {
      method: 'POST',
      body: '{}',
    }),

  checkDependencies: () =>
    requestJson<{ ok: boolean; state: AppStatePayload }>('/api/dependencies/check', {
      method: 'POST',
      body: '{}',
    }),

  rotateWebDavPassword: () =>
    requestJson<{ ok: boolean; state: AppStatePayload }>('/api/webdav/rotate-password', {
      method: 'POST',
      body: '{}',
    }),

  clearLogs: () =>
    requestJson<{ ok: boolean; state: AppStatePayload }>('/api/logs/clear', {
      method: 'POST',
      body: '{}',
    }),

  resetAllSystemData: (confirmText: string) =>
    requestJson<{ ok: boolean; executedAt: string; state: AppStatePayload }>('/api/system/reset-all', {
      method: 'POST',
      body: JSON.stringify({ confirmText }),
    }),

  getStreamingCatalog: (refresh = false) =>
    requestJson<StreamingCatalogPayload>(`/api/streaming/catalog${refresh ? '?refresh=1' : ''}`),

  selectStreamingChannel: (channelId: number | 'all') =>
    requestJson<StreamingCatalogPayload>('/api/streaming/channels/select', {
      method: 'POST',
      body: JSON.stringify({ channelId }),
    }),

  updateStreamingChannelPreferences: (enabledChannelIds: number[]) =>
    requestJson<StreamingCatalogPayload>('/api/streaming/channels/preferences', {
      method: 'POST',
      body: JSON.stringify({ enabledChannelIds }),
    }),

  createStreamingChannel: (title: string) =>
    requestJson<StreamingCatalogPayload>('/api/streaming/channels/create', {
      method: 'POST',
      body: JSON.stringify({ title }),
    }),

  getStreamingHub: (channelId: number | 'all', refresh = false) =>
    requestJson<{ entries: StreamingHubEntry[] }>(
      `/api/streaming/hub?channelId=${encodeURIComponent(String(channelId))}${refresh ? '&refresh=1' : ''}`
    ),

  openStreamingHubEntry: (entryId: string, refresh = false) =>
    requestJson<OpenedHubSeriesResult>('/api/streaming/hub/open', {
      method: 'POST',
      body: JSON.stringify({ entryId, refresh }),
    }),

  openAllStreamingHubEntries: (
    channelId: number | 'all',
    options?: {
      entryIds?: string[];
      batchEntryIds?: string[];
      verify?: boolean;
      limit?: number;
    }
  ) =>
    requestJson<{
      openedCount: number;
      alreadyOpenCount: number;
      newlyOpenedCount: number;
      failedCount: number;
      missingRemainingCount: number;
      remainingEntryIds: string[];
      totalCount: number;
      floodWaitMessage?: string | null;
      entries: StreamingHubEntry[];
      results: OpenedHubSeriesResult[];
      catalog?: StreamingCatalogPayload;
    }>('/api/streaming/hub/open-all', {
      method: 'POST',
      body: JSON.stringify({
        channelId,
        entryIds: options?.entryIds,
        batchEntryIds: options?.batchEntryIds,
        verify: options?.verify ?? true,
        limit: options?.limit,
      }),
    }),

  syncStreamingHubStep: (limit = 2) =>
    requestJson<{
      skipped: boolean;
      reason?: string;
      newlyOpenedCount: number;
      resolvedTitles: string[];
      floodWaitMessage?: string | null;
      catalog: StreamingCatalogPayload;
    }>('/api/streaming/hub/sync-step', {
      method: 'POST',
      body: JSON.stringify({ limit }),
    }),

  uploadStreamingVideo: async (params: {
    channelId: number;
    file: File;
    title?: string;
    category?: string;
    year?: number;
    synopsis?: string;
    coverUrl?: string;
    backdropUrl?: string;
    onProgress?: (info: UploadProgressInfo) => void;
  }) => {
    const res = await uploadViaSlicedSession<{
      item: StreamingMediaItem;
      catalog: StreamingCatalogPayload;
    }>(
      {
        kind: 'streaming',
        channelId: params.channelId,
        fileName: params.file.name,
        totalSize: params.file.size,
        contentType: params.file.type || 'video/mp4',
        title: params.title,
        category: params.category,
        year: params.year,
        synopsis: params.synopsis,
        coverUrl: params.coverUrl,
        backdropUrl: params.backdropUrl,
      },
      params.file,
      params.onProgress
    );
    return { item: res.item, catalog: res.catalog };
  },

  updateStreamingItem: (
    id: string,
    patch: {
      title?: string;
      category?: string;
      year?: number;
      synopsis?: string;
      coverUrl?: string | null;
      backdropUrl?: string | null;
    }
  ) =>
    requestJson<{ ok: boolean; catalog: StreamingCatalogPayload }>(
      `/api/streaming/items/${encodeURIComponent(id)}`,
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }
    ),

  searchTmdb: (query: string, year?: number) => {
    const qs = new URLSearchParams({ q: query });
    if (year && Number.isFinite(year)) qs.set('year', String(year));
    return requestJson<{ results: TmdbMovieMatch[] }>(
      `/api/streaming/tmdb/search?${qs.toString()}`
    );
  },

  enrichStreamingWithTmdb: (overwriteExisting = false) =>
    requestJson<{ enrichedCount: number; catalog: StreamingCatalogPayload }>(
      '/api/streaming/tmdb/enrich',
      {
        method: 'POST',
        body: JSON.stringify({ overwriteExisting }),
      }
    ),

  enrichStreamingSeries: (payload: {
    itemIds: string[];
    seriesTitle?: string;
    year?: number;
  }) =>
    requestJson<{
      enrichedCount: number;
      items: StreamingMediaItem[];
      catalog: StreamingCatalogPayload;
    }>('/api/streaming/series/enrich', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  probeStreamingMedia: (id: string) =>
    requestJson<MediaProbeResult>(`/api/streaming/probe/${encodeURIComponent(id)}`),

  probeFileMedia: (filePath: string) =>
    requestJson<MediaProbeResult>(`/api/files/probe?path=${encodeURIComponent(filePath)}`),

  getMobileDevices: () =>
    requestJson<{
      devices: PairedMobileDevice[];
      currentBaseUrl: string;
      lanUrls: string[];
    }>('/api/mobile/devices'),

  createMobileLink: (baseUrl?: string) =>
    requestJson<{
      link: MobilePairingLink;
      currentBaseUrl: string;
      lanUrls: string[];
    }>('/api/mobile/link', {
      method: 'POST',
      body: JSON.stringify(baseUrl ? { baseUrl } : {}),
    }),

  redeemMobilePair: (payload: { token?: string; code?: string }) =>
    requestJson<{ ok: boolean; device: PairedMobileDevice; state: AppStatePayload }>(
      '/api/mobile/pair',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  getMobileSession: () =>
    requestJson<{ paired: boolean; device: PairedMobileDevice | null; revoked: boolean }>(
      '/api/mobile/session'
    ),

  revokeMobileDevice: (deviceId: string) =>
    requestJson<{ ok: boolean; devices: PairedMobileDevice[] }>(
      `/api/mobile/devices/${encodeURIComponent(deviceId)}`,
      { method: 'DELETE' }
    ),

  groupKaia: {
    getState: () => requestJson<GroupKaiaStatePayload>('/api/groupkaia/state'),

    updateLeadStatus: (id: string, estado: KaiaProspectStatus) =>
      requestJson<{ ok: boolean; lead: KaiaProspectLead; state: GroupKaiaStatePayload }>(
        `/api/groupkaia/leads/${encodeURIComponent(id)}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ estado }),
        }
      ),

    previewImport: (payload: unknown) =>
      requestJson<GroupKaiaImportSummary>('/api/groupkaia/import/preview', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    commitImport: (payload: unknown) =>
      requestJson<GroupKaiaImportSummary & { ok: boolean; state: GroupKaiaStatePayload }>(
        '/api/groupkaia/import/commit',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      ),

    saveQuoteProject: (input: KaiaQuoteInput, codcliente?: string) =>
      requestJson<{
        ok: boolean;
        project: KaiaProject;
        finance: KaiaFinanceRecord;
        quote: KaiaQuoteRecord;
        updatedExisting: boolean;
        erpDoc?: { iddoc: number; codigo: string; codcliente: string } | null;
        state: GroupKaiaStatePayload;
      }>('/api/groupkaia/projects', {
        method: 'POST',
        body: JSON.stringify(codcliente ? { input, codcliente } : { input }),
      }),

    attachProjectFile: (
      projectId: string,
      payload: { section: KaiaSectionName; fileName: string; virtualPath: string; sizeBytes: number }
    ) =>
      requestJson<{ ok: boolean; project: KaiaProject; state: GroupKaiaStatePayload }>(
        `/api/groupkaia/projects/${encodeURIComponent(projectId)}/attach-file`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      ),

    deleteProjectFile: (
      projectId: string,
      payload: { section: KaiaSectionName; fileName: string }
    ) =>
      requestJson<{ ok: boolean; state: GroupKaiaStatePayload }>(
        `/api/groupkaia/projects/${encodeURIComponent(projectId)}/files`,
        {
          method: 'DELETE',
          body: JSON.stringify(payload),
        }
      ),

    syncDrive: () =>
      requestJson<{ ok: boolean; state: GroupKaiaStatePayload }>(
        '/api/groupkaia/projects/sync-drive',
        { method: 'POST' }
      ),

    getDocumentation: () =>
      requestJson<GroupKaiaDocumentationPayload>('/api/groupkaia/documentation'),

    syncDocumentation: (forceOverwrite = false) =>
      requestJson<GroupKaiaDocumentationPayload>('/api/groupkaia/documentation/sync', {
        method: 'POST',
        body: JSON.stringify({ forceOverwrite }),
      }),

    generateDocumentationContract: (payload: {
      folderPath?: string;
      kind: KaiaContractKind;
      title: string;
      clientName?: string;
      scopeSummary?: string;
      amountEur?: number;
      paymentTerms?: string;
      durationLabel?: string;
    }) =>
      requestJson<{
        ok: boolean;
        virtualPath: string;
        fileName: string;
        sizeBytes: number;
        codigo: string;
        folders: GroupKaiaDocFolderListing[];
      }>('/api/groupkaia/documentation/contracts', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    deleteDocumentationFile: (virtualPath: string) =>
      requestJson<{ ok: boolean; folders: GroupKaiaDocFolderListing[] }>(
        '/api/groupkaia/documentation/file',
        {
          method: 'DELETE',
          body: JSON.stringify({ virtualPath }),
        }
      ),

    togglePayment: (clienteId: string, index: number) =>
      requestJson<{ ok: boolean; state: GroupKaiaStatePayload }>(
        `/api/groupkaia/finances/${encodeURIComponent(clienteId)}/pagos/${index}/toggle`,
        { method: 'POST' }
      ),

    updateFinance: (
      clienteId: string,
      patch: {
        dominio_nombre?: string;
        dominio?: Partial<KaiaFinanceRecord['dominio']>;
        hosting?: Partial<KaiaFinanceRecord['hosting']>;
        accesos?: KaiaAccessEntry[];
      }
    ) =>
      requestJson<{ ok: boolean; state: GroupKaiaStatePayload }>(
        `/api/groupkaia/finances/${encodeURIComponent(clienteId)}`,
        {
          method: 'PUT',
          body: JSON.stringify(patch),
        }
      ),

    saveProfile: (profile: Partial<KaiaStudioProfile>) =>
      requestJson<{ ok: boolean; state: GroupKaiaStatePayload }>('/api/groupkaia/profile', {
        method: 'PUT',
        body: JSON.stringify(profile),
      }),

    toggleTestData: (action: 'cargar' | 'quitar') =>
      requestJson<{ ok: boolean; testActive: boolean; state: GroupKaiaStatePayload }>(
        '/api/groupkaia/testdata',
        {
          method: 'POST',
          body: JSON.stringify({ action }),
        }
      ),

    restoreBackup: (backupPayload: unknown) =>
      requestJson<{ ok: boolean; state: GroupKaiaStatePayload }>('/api/groupkaia/backup', {
        method: 'POST',
        body: JSON.stringify(backupPayload),
      }),
  },

  erp: {
    archiveDocumentToTeleDisco: (iddoc: number) =>
      apiRequest<{ ok: boolean; virtualPath: string; fileName: string; sizeBytes: number }>(
        `/api/erp/documents/${iddoc}/archive-teledisco`,
        { method: 'POST' }
      ),

    generateClientContract: (
      codcliente: string,
      payload: {
        kind: KaiaContractKind;
        title?: string;
        scopeSummary?: string;
        amountEur?: number;
        paymentTerms?: string;
        durationLabel?: string;
        fecha?: string;
      }
    ) =>
      apiRequest<{
        ok: boolean;
        virtualPath: string;
        fileName: string;
        sizeBytes: number;
        codigo: string;
      }>(`/api/erp/customers/${encodeURIComponent(codcliente)}/contracts`, {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    archiveMaintenanceReportToTeleDisco: (payload: {
      codcliente: string;
      mes: string;
      observaciones_cierre?: string;
    }) =>
      apiRequest<{ ok: boolean; virtualPath: string; fileName: string; sizeBytes: number }>(
        '/api/erp/maintenance/reports/archive-teledisco',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        }
      ),

    syncBackupToTeleDisco: () =>
      apiRequest<{ ok: boolean; virtualPath: string; fileName: string; sizeBytes: number }>(
        '/api/erp/teledisco/sync-backup',
        { method: 'POST' }
      ),

    syncKaiaToErp: () =>
      apiRequest<{
        ok: boolean;
        clientsSynced: number;
        quotesSynced: number;
        domainsSynced: number;
      }>('/api/erp/teledisco/sync-kaia', { method: 'POST' }),
  },
};
