export const DEFAULT_HTTP_SLICE_BYTES = 8 * 1024 * 1024; // 8 MiB (safely under 32 MiB proxy limits)
export const DEFAULT_DOWNLOAD_SLICE_BYTES = 8 * 1024 * 1024; // 8 MiB per HTTP 206 Range download slice
export const CLOUD_PROXY_LIMIT_BYTES = 32 * 1024 * 1024; // 32 MiB HTTP request/response cap on reverse proxy
export const TELEGRAM_SAFE_CHUNK_BYTES = 1900 * 1024 * 1024; // ~1.85 GiB (under Telegram 2 GB free limit)
export const TELEGRAM_SINGLE_VIDEO_LIMIT_FREE = 2000 * 1024 * 1024; // ~1.95 GiB
export const TELEGRAM_SINGLE_VIDEO_LIMIT_PREMIUM = 4000 * 1024 * 1024; // ~3.90 GiB

export interface UploadSlicePlan {
  index: number;
  offset: number;
  length: number;
}

export interface DownloadRangePlan {
  index: number;
  start: number;
  endInclusive: number;
  length: number;
}

export function computeDownloadRanges(
  totalSize: number,
  sliceSizeBytes = DEFAULT_DOWNLOAD_SLICE_BYTES
): DownloadRangePlan[] {
  if (!Number.isFinite(totalSize) || totalSize < 0) {
    throw new Error('Tamanho de arquivo inválido.');
  }
  if (totalSize === 0) {
    return [];
  }
  const effectiveSlice = Math.max(1024, Math.floor(sliceSizeBytes));
  const ranges: DownloadRangePlan[] = [];
  let index = 0;
  for (let start = 0; start < totalSize; start += effectiveSlice) {
    const endInclusive = Math.min(totalSize - 1, start + effectiveSlice - 1);
    ranges.push({
      index,
      start,
      endInclusive,
      length: endInclusive - start + 1,
    });
    index++;
  }
  return ranges;
}

export interface TelegramChunkPlan {
  index: number;
  totalChunks: number;
  offset: number;
  length: number;
  chunkName: string;
}

export function computeUploadSlices(
  totalSize: number,
  sliceSizeBytes = DEFAULT_HTTP_SLICE_BYTES
): UploadSlicePlan[] {
  if (!Number.isFinite(totalSize) || totalSize < 0) {
    throw new Error('Tamanho de arquivo inválido.');
  }
  if (totalSize === 0) {
    return [];
  }
  const effectiveSlice = Math.max(1024, Math.floor(sliceSizeBytes));
  const totalSlices = Math.ceil(totalSize / effectiveSlice);
  const slices: UploadSlicePlan[] = [];
  for (let i = 0; i < totalSlices; i++) {
    const offset = i * effectiveSlice;
    const length = Math.min(effectiveSlice, totalSize - offset);
    slices.push({ index: i, offset, length });
  }
  return slices;
}

export function sliceFileForUpload(
  file: Blob,
  sliceSizeBytes = DEFAULT_HTTP_SLICE_BYTES
): Blob[] {
  const plan = computeUploadSlices(file.size, sliceSizeBytes);
  return plan.map((slice) => file.slice(slice.offset, slice.offset + slice.length));
}

export function getEffectiveTelegramChunkSize(configuredBytes?: number): number {
  if (
    typeof configuredBytes === 'number' &&
    Number.isFinite(configuredBytes) &&
    configuredBytes >= 64 * 1024 * 1024
  ) {
    return Math.min(Math.floor(configuredBytes), TELEGRAM_SAFE_CHUNK_BYTES);
  }
  return TELEGRAM_SAFE_CHUNK_BYTES;
}

export function computeTelegramChunkPlan(
  totalSize: number,
  baseName: string,
  chunkSizeBytes = TELEGRAM_SAFE_CHUNK_BYTES
): TelegramChunkPlan[] {
  if (!Number.isFinite(totalSize) || totalSize < 0) {
    throw new Error('Tamanho de arquivo inválido.');
  }
  if (totalSize === 0) {
    return [];
  }
  const effectiveChunk = Math.max(1024 * 1024, Math.floor(chunkSizeBytes));
  const totalChunks = Math.ceil(totalSize / effectiveChunk);
  const cleanName = baseName.trim() || 'arquivo';
  const plan: TelegramChunkPlan[] = [];
  for (let i = 0; i < totalChunks; i++) {
    const offset = i * effectiveChunk;
    const length = Math.min(effectiveChunk, totalSize - offset);
    const chunkName =
      totalChunks === 1
        ? cleanName
        : `${cleanName}.part${String(i + 1).padStart(3, '0')}of${String(totalChunks).padStart(3, '0')}`;
    plan.push({
      index: i,
      totalChunks,
      offset,
      length,
      chunkName,
    });
  }
  return plan;
}

export function validateStreamingVideoSize(
  totalSize: number,
  isPremium: boolean
): { ok: true } | { ok: false; error: string } {
  const limit = isPremium
    ? TELEGRAM_SINGLE_VIDEO_LIMIT_PREMIUM
    : TELEGRAM_SINGLE_VIDEO_LIMIT_FREE;
  if (totalSize <= limit) {
    return { ok: true };
  }
  const limitLabel = isPremium ? '4 GB (Telegram Premium)' : '2 GB (conta gratuita do Telegram)';
  return {
    ok: false,
    error: `Vídeos reproduzíveis direto no canal de Streaming têm limite de ${limitLabel} por mensagem. Para arquivos maiores, envie pelo Explorador de Arquivos (que divide automaticamente em partes sem limite de GB).`,
  };
}
