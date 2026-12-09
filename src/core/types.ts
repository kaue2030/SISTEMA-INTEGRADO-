export enum AuthState {
  Disconnected = 'Disconnected',
  Connecting = 'Connecting',
  WaitingForQrScan = 'WaitingForQrScan',
  WaitingForPhone = 'WaitingForPhone',
  WaitingForVerificationCode = 'WaitingForVerificationCode',
  WaitingForTwoFactorPassword = 'WaitingForTwoFactorPassword',
  Authenticated = 'Authenticated',
  Error = 'Error',
}

export enum FileSyncState {
  PendingUpload = 'PendingUpload',
  Uploading = 'Uploading',
  Synced = 'Synced',
  Error = 'Error',
}

export enum TransferDirection {
  Upload = 'Upload',
  Download = 'Download',
}

export enum TransferStatus {
  Queued = 'Queued',
  InProgress = 'InProgress',
  PausedFloodWait = 'PausedFloodWait',
  Completed = 'Completed',
  Failed = 'Failed',
  Cancelled = 'Cancelled',
}

export enum LogLevel {
  Debug = 'Debug',
  Info = 'Info',
  Warning = 'Warning',
  Error = 'Error',
}

export interface FileChunkRef {
  index: number;
  channelId: number;
  messageId: number;
  documentId: number;
  offset: number;
  length: number;
  sha256?: string;
}

export interface VirtualFolder {
  path: string;
  createdUtc: string;
  modifiedUtc: string;
  linkedChannelId: number | null;
}

export interface VirtualFile {
  id: string;
  path: string;
  size: number;
  contentType: string;
  createdUtc: string;
  modifiedUtc: string;
  etag: string;
  syncState: FileSyncState;
  chunks: FileChunkRef[];
}

export interface TrashEntry {
  id: string;
  originalPath: string;
  deletedAtUtc: string;
  isFolder: boolean;
  file?: VirtualFile;
  folder?: VirtualFolder;
  childFiles: VirtualFile[];
  childFolders: VirtualFolder[];
}

export interface VirtualIndex {
  schemaVersion: number;
  revision: number;
  updatedAtUtc: string;
  primaryChannelId: number;
  folders: Record<string, VirtualFolder>;
  files: Record<string, VirtualFile>;
  trash: TrashEntry[];
  ignoredChannelIds?: number[];
}

export interface IndexStats {
  folderCount: number;
  fileCount: number;
  trashCount: number;
  totalBytes: number;
  revision: number;
  updatedAtUtc: string;
}

export interface RootFolderSummary {
  name: string;
  path: string;
  fileCount: number;
}

export interface TransferJob {
  id: string;
  fileId: string;
  virtualPath: string;
  direction: TransferDirection;
  totalBytes: number;
  transferredBytes: number;
  status: TransferStatus;
  errorMessage?: string;
  currentChunkIndex: number;
  totalChunks: number;
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface QueueSnapshot {
  isPaused: boolean;
  floodWaitUntilUtc: string | null;
  activeCount: number;
  queuedCount: number;
  completedCount: number;
  failedCount: number;
  jobs: TransferJob[];
}

export interface TelegramAccountInfo {
  userId: number;
  displayName: string;
  username?: string;
  maskedPhone?: string;
  isPremium: boolean;
  isDemo: boolean;
}

export interface AppSettings {
  driveLetter: string;
  autoMountOnStartup: boolean;
  startMinimized: boolean;
  cacheMaxSizeGb: number;
  customCacheDirectory: string | null;
  maxConcurrentUploads: number;
  chunkSizeBytes: number;
  storageChannelTitle: string;
}

export interface LogEntry {
  timestampUtc: string;
  level: LogLevel;
  source: string;
  message: string;
}

export interface DependencyStatus {
  runtimeName: string;
  platform: string;
  webDavActive: boolean;
  webDavUrl: string;
  webDavUsername: string;
  webDavObscuredPass: string;
  winFspInstalled: boolean;
  winFspNote: string;
  rcloneInstalled: boolean;
  rcloneNote: string;
  nativeMountSupported?: boolean;
  nativeMountActive?: boolean;
  nativeMountPid?: number | null;
  nativeMountLetter?: string | null;
  nativeMountError?: string | null;
}

export interface StreamingChannel {
  id: number;
  title: string;
  description?: string;
  itemCount: number;
  isDedicatedFolderChannel: boolean;
  isOwnerOrAdmin?: boolean;
  isCreator?: boolean;
  isAdmin?: boolean;
  isEnabled?: boolean;
  isSelected: boolean;
}

export interface TmdbCastMember {
  name: string;
  character?: string;
  profileUrl: string | null;
}

export interface MissingEpisodeInfo {
  seasonNumber: number;
  episodeNumber: number;
  label: string;
  tmdbTitle?: string;
}

export interface SeriesCompletenessReport {
  hasMissingEpisodes: boolean;
  missingEpisodes: MissingEpisodeInfo[];
  duplicateRemovedCount: number;
  expectedTotalCount?: number;
  presentCount: number;
}

export interface HubSyncSummary {
  totalCount: number;
  syncedCount: number;
  pendingCount: number;
  errorCount: number;
  floodWaitUntilUtc: string | null;
  floodWaitMessage: string | null;
  lastSyncedAtUtc: string | null;
}

export interface StreamingMediaItem {
  id: string;
  channelId: number;
  channelTitle: string;
  messageId: number;
  title: string;
  fileName: string;
  synopsis: string;
  category: string;
  categories?: string[];
  year: number;
  durationSeconds: number;
  sizeBytes: number;
  contentType: string;
  resolution?: string;
  coverUrl: string | null;
  backdropUrl: string | null;
  addedAtUtc: string;
  source: 'telegram' | 'demo';
  demoAssetPath?: string;
  hasTelegramThumb?: boolean;
  thumbChannelId?: number;
  thumbMessageId?: number;
  seriesTitle?: string;
  seasonNumber?: number;
  episodeNumber?: number;
  episodeLabel?: string;
  episodeTitle?: string;
  episodeOverview?: string;
  stillUrl?: string | null;
  tmdbId?: number;
  tmdbMediaType?: 'movie' | 'tv';
  tmdbSeasonEpisodeCount?: number;
  tmdbCast?: TmdbCastMember[];
  manualEdited?: boolean;
}

export interface StreamingSeriesEpisode {
  item: StreamingMediaItem;
  seriesTitle: string;
  seriesKey: string;
  seasonNumber: number;
  episodeNumber: number;
  episodeLabel: string;
}

export interface StreamingSeriesGroup {
  kind: 'series';
  id: string;
  seriesKey: string;
  title: string;
  channelId: number;
  channelTitle: string;
  coverUrl: string | null;
  backdropUrl: string | null;
  year: number;
  category: string;
  categories: string[];
  synopsis: string;
  resolution?: string;
  episodeCount: number;
  seasons: number[];
  episodes: StreamingSeriesEpisode[];
  latestAddedAtUtc: string;
  tmdbId?: number;
  tmdbSeasonEpisodeCounts?: Record<number, number>;
  cast?: TmdbCastMember[];
  completeness?: SeriesCompletenessReport;
}

export interface StreamingSingleEntry {
  kind: 'movie';
  id: string;
  item: StreamingMediaItem;
}

export type StreamingDisplayEntry = StreamingSeriesGroup | StreamingSingleEntry;

export type HubLinkKind = 'invite' | 'username' | 'username_message' | 'private_message';

export interface StreamingHubEntry {
  id: string;
  hubChannelId: number;
  hubChannelTitle: string;
  messageId: number;
  title: string;
  synopsis: string;
  coverUrl: string | null;
  targetUrl: string;
  linkKind: HubLinkKind;
  inviteHash?: string;
  username?: string;
  targetChannelShortId?: number;
  targetMessageId?: number;
  addedAtUtc: string;
  cachedEpisodeCount?: number;
  resolvedChannelId?: number;
  resolvedChannelTitle?: string;
  resolveError?: string;
}

export interface OpenedHubSeriesResult {
  entry: StreamingHubEntry;
  resolvedChannelId: number;
  resolvedChannelTitle: string;
  episodes: StreamingMediaItem[];
}

export interface MobilePairingLink {
  id: string;
  pairCode: string;
  mobileUrl: string;
  qrDataUrl: string;
  createdAtUtc: string;
  expiresAtUtc: string;
}

export interface PairedMobileDevice {
  id: string;
  deviceName: string;
  linkedAtUtc: string;
  lastSeenAtUtc: string;
}


