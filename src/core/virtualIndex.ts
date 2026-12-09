import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  FileChunkRef,
  FileSyncState,
  IndexStats,
  RootFolderSummary,
  TrashEntry,
  VirtualFile,
  VirtualFolder,
  VirtualIndex,
} from './types';

export const ONE_PEBIBYTE_BYTES = 1024 ** 5; // 1 PB = 1,125,899,906,842,624 bytes
export const DEFAULT_CHUNK_SIZE_BYTES = 1900 * 1024 * 1024; // 1.9 GB in desktop; configurable for Web tests

export function normalizePath(rawPath: string): string {
  if (!rawPath || !rawPath.trim()) {
    throw new Error('Caminho não pode ser vazio.');
  }
  if (rawPath.includes('\\')) {
    throw new Error("Caractere '\\' não é permitido em caminhos virtuais.");
  }
  for (let i = 0; i < rawPath.length; i++) {
    const code = rawPath.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) {
      throw new Error('Caracteres de controle não são permitidos em caminhos virtuais.');
    }
  }

  let trimmed = rawPath.trim();
  if (!trimmed.startsWith('/')) {
    trimmed = '/' + trimmed;
  }

  const segments = trimmed.split('/').filter((s) => s.length > 0);
  for (const seg of segments) {
    if (seg === '.' || seg === '..') {
      throw new Error("Sequência de path traversal ('.' ou '..') bloqueada.");
    }
    if (!seg.trim()) {
      throw new Error('Segmento de caminho inválido.');
    }
  }

  return segments.length === 0 ? '/' : '/' + segments.join('/');
}

export function getParentPath(normalizedPath: string): string {
  if (normalizedPath === '/') return '/';
  const idx = normalizedPath.lastIndexOf('/');
  return idx <= 0 ? '/' : normalizedPath.slice(0, idx);
}

export function getName(normalizedPath: string): string {
  if (normalizedPath === '/') return '';
  const idx = normalizedPath.lastIndexOf('/');
  return idx < 0 ? normalizedPath : normalizedPath.slice(idx + 1);
}

export function formatBytesPtBr(bytes: number): string {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
  let value = bytes;
  let unitIdx = 0;
  while (value >= 1024 && unitIdx < units.length - 1) {
    value /= 1024;
    unitIdx++;
  }
  if (unitIdx === 0) {
    return `${Math.round(value)} B`;
  }
  return `${value.toFixed(1).replace('.', ',')} ${units[unitIdx]}`;
}

const MIME_BY_EXT: Record<string, string> = {
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.log': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.yaml': 'text/yaml; charset=utf-8',
  '.yml': 'text/yaml; charset=utf-8',
  '.ts': 'text/plain; charset=utf-8',
  '.tsx': 'text/plain; charset=utf-8',
  '.js': 'text/plain; charset=utf-8',
  '.py': 'text/plain; charset=utf-8',
  '.sql': 'text/plain; charset=utf-8',
  '.ini': 'text/plain; charset=utf-8',
  '.env': 'text/plain; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.avif': 'image/avif',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac',
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.doc': 'application/msword',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.zip': 'application/zip',
};

export function inferContentType(filePath: string, storedType?: string): string {
  if (storedType && storedType !== 'application/octet-stream') {
    return storedType;
  }
  const lower = filePath.toLowerCase();
  const dot = lower.lastIndexOf('.');
  if (dot >= 0) {
    const ext = lower.slice(dot);
    if (MIME_BY_EXT[ext]) {
      return MIME_BY_EXT[ext];
    }
  }
  return storedType || 'application/octet-stream';
}

export function parseSingleByteRange(
  headerValue: string,
  totalLength: number
): { start: number; end: number } | null {
  if (totalLength <= 0 || !headerValue || !headerValue.trim()) {
    return null;
  }

  const trimmed = headerValue.trim();
  if (!trimmed.toLowerCase().startsWith('bytes=')) {
    return null;
  }

  const spec = trimmed.slice('bytes='.length).trim();
  if (spec.includes(',')) {
    return null;
  }

  const dash = spec.indexOf('-');
  if (dash < 0) {
    return null;
  }

  const startStr = spec.slice(0, dash).trim();
  const endStr = spec.slice(dash + 1).trim();
  if (!startStr && !endStr) {
    return null;
  }

  if (!startStr) {
    if (!/^\d+$/.test(endStr)) return null;
    const suffix = Number(endStr);
    if (suffix <= 0) return null;
    return {
      start: Math.max(0, totalLength - suffix),
      end: totalLength - 1,
    };
  }

  if (!/^\d+$/.test(startStr)) return null;
  const start = Number(startStr);
  if (start >= totalLength) return null;

  if (!endStr) {
    return { start, end: totalLength - 1 };
  }

  if (!/^\d+$/.test(endStr)) return null;
  let end = Number(endStr);
  if (end < start) return null;
  if (end >= totalLength) {
    end = totalLength - 1;
  }

  return { start, end };
}

export interface ChunkStorageBackend {
  storeChunk(channelId: number, chunkIndex: number, data: Buffer): FileChunkRef;
  readChunkSlice(chunk: FileChunkRef, localStart: number, localLength: number): Buffer;
  deleteChunks(chunks: FileChunkRef[]): void;
}

export class InMemoryChunkStorage implements ChunkStorageBackend {
  private readonly store = new Map<number, Buffer>();
  private nextMessageId = 1000;
  private nextDocumentId = 50000;

  storeChunk(channelId: number, chunkIndex: number, data: Buffer): FileChunkRef {
    const messageId = this.nextMessageId++;
    const documentId = this.nextDocumentId++;
    const sha256 = crypto.createHash('sha256').update(data).digest('hex');
    this.store.set(messageId, Buffer.from(data));
    return {
      index: chunkIndex,
      channelId,
      messageId,
      documentId,
      offset: 0, // caller sets file-wide offset
      length: data.length,
      sha256,
    };
  }

  readChunkSlice(chunk: FileChunkRef, localStart: number, localLength: number): Buffer {
    const buf = this.store.get(chunk.messageId);
    if (!buf) {
      // Seeded virtual files without binary payload return deterministic synthetic bytes
      const synthetic = Buffer.alloc(localLength);
      synthetic.fill(`TeleDisco:${chunk.messageId}:`);
      return synthetic;
    }
    return buf.subarray(localStart, localStart + localLength);
  }

  deleteChunks(chunks: FileChunkRef[]): void {
    for (const c of chunks) {
      this.store.delete(c.messageId);
    }
  }
}

interface DiskChunkLocation {
  filePath: string;
  offset: number;
  length: number;
  ownedFile: boolean;
}

export class HybridChunkStorage implements ChunkStorageBackend {
  private readonly memStore = new Map<number, Buffer>();
  private readonly diskStore = new Map<number, DiskChunkLocation>();
  private nextMessageId = 1000;
  private nextDocumentId = 50000;
  private readonly baseDir: string;

  constructor(baseDir = path.join(os.tmpdir(), 'teledisco-demo-chunks')) {
    this.baseDir = baseDir;
    fs.mkdirSync(this.baseDir, { recursive: true });
  }

  storeChunk(channelId: number, chunkIndex: number, data: Buffer): FileChunkRef {
    const messageId = this.nextMessageId++;
    const documentId = this.nextDocumentId++;
    const sha256 = crypto.createHash('sha256').update(data).digest('hex');
    if (data.length <= 8 * 1024 * 1024) {
      this.memStore.set(messageId, Buffer.from(data));
    } else {
      fs.mkdirSync(this.baseDir, { recursive: true });
      const chunkFilePath = path.join(this.baseDir, `chunk-${messageId}.bin`);
      fs.writeFileSync(chunkFilePath, data);
      this.diskStore.set(messageId, {
        filePath: chunkFilePath,
        offset: 0,
        length: data.length,
        ownedFile: true,
      });
    }
    return {
      index: chunkIndex,
      channelId,
      messageId,
      documentId,
      offset: 0,
      length: data.length,
      sha256,
    };
  }

  async storeChunkFromFileSlice(
    channelId: number,
    chunkIndex: number,
    sourcePath: string,
    sourceOffset: number,
    length: number
  ): Promise<FileChunkRef> {
    const messageId = this.nextMessageId++;
    const documentId = this.nextDocumentId++;
    fs.mkdirSync(this.baseDir, { recursive: true });
    const chunkFilePath = path.join(this.baseDir, `chunk-${messageId}.bin`);

    const hash = crypto.createHash('sha256');
    await new Promise<void>((resolve, reject) => {
      if (length <= 0) {
        fs.writeFileSync(chunkFilePath, Buffer.alloc(0));
        resolve();
        return;
      }
      const rs = fs.createReadStream(sourcePath, {
        start: sourceOffset,
        end: sourceOffset + length - 1,
      });
      const ws = fs.createWriteStream(chunkFilePath);
      rs.on('data', (chunk) => hash.update(chunk));
      rs.on('error', reject);
      ws.on('error', reject);
      ws.on('finish', resolve);
      rs.pipe(ws);
    });

    this.diskStore.set(messageId, {
      filePath: chunkFilePath,
      offset: 0,
      length,
      ownedFile: true,
    });

    return {
      index: chunkIndex,
      channelId,
      messageId,
      documentId,
      offset: sourceOffset,
      length,
      sha256: hash.digest('hex'),
    };
  }

  readChunkSlice(chunk: FileChunkRef, localStart: number, localLength: number): Buffer {
    const mem = this.memStore.get(chunk.messageId);
    if (mem) {
      return mem.subarray(localStart, localStart + localLength);
    }
    const disk = this.diskStore.get(chunk.messageId);
    if (disk && fs.existsSync(disk.filePath)) {
      const out = Buffer.alloc(localLength);
      const fd = fs.openSync(disk.filePath, 'r');
      try {
        fs.readSync(fd, out, 0, localLength, disk.offset + localStart);
      } finally {
        fs.closeSync(fd);
      }
      return out;
    }
    const synthetic = Buffer.alloc(localLength);
    synthetic.fill(`TeleDisco:${chunk.messageId}:`);
    return synthetic;
  }

  deleteChunks(chunks: FileChunkRef[]): void {
    for (const c of chunks) {
      this.memStore.delete(c.messageId);
      const disk = this.diskStore.get(c.messageId);
      if (disk) {
        this.diskStore.delete(c.messageId);
        if (disk.ownedFile) {
          try {
            fs.unlinkSync(disk.filePath);
          } catch {
            // Ignore cleanup failure
          }
        }
      }
    }
  }

  clearAll(): void {
    this.memStore.clear();
    for (const disk of this.diskStore.values()) {
      if (disk.ownedFile) {
        try {
          if (fs.existsSync(disk.filePath)) {
            fs.unlinkSync(disk.filePath);
          }
        } catch {
          // Ignore cleanup failure
        }
      }
    }
    this.diskStore.clear();
    try {
      if (fs.existsSync(this.baseDir)) {
        for (const entry of fs.readdirSync(this.baseDir)) {
          if (entry.endsWith('.bin')) {
            try {
              fs.unlinkSync(path.join(this.baseDir, entry));
            } catch {
              // Ignore cleanup failure
            }
          }
        }
      }
    } catch {
      // Ignore cleanup failure
    }
  }
}

export function createEmptyIndex(primaryChannelId = 778899001): VirtualIndex {
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    revision: 0,
    updatedAtUtc: now,
    primaryChannelId,
    folders: {
      '/': {
        path: '/',
        createdUtc: now,
        modifiedUtc: now,
        linkedChannelId: null,
      },
    },
    files: {},
    trash: [],
    ignoredChannelIds: [],
  };
}

export function createSeededDemoIndex(
  storage: ChunkStorageBackend,
  primaryChannelId = 778899001
): VirtualIndex {
  const index = createEmptyIndex(primaryChannelId);
  index.revision = 143;

  const now = new Date().toISOString();
  const daysAgoIso = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  const rootFolders: Array<{ path: string; linkedChannelId: number | null; daysAgo: number }> = [
    { path: '/Projetos', linkedChannelId: null, daysAgo: 0 },
    { path: '/Projetos/WebDAV', linkedChannelId: null, daysAgo: 2 },
    { path: '/Backup-Postgres', linkedChannelId: null, daysAgo: 12 },
    { path: '/Cursos-e-Videos', linkedChannelId: 778899042, daysAgo: 5 },
    { path: '/Documentos', linkedChannelId: null, daysAgo: 1 },
    { path: '/Documentos/Manuais', linkedChannelId: null, daysAgo: 25 },
  ];
  for (const rf of rootFolders) {
    const ts = daysAgoIso(rf.daysAgo);
    index.folders[rf.path.toLowerCase()] = {
      path: rf.path,
      createdUtc: ts,
      modifiedUtc: ts,
      linkedChannelId: rf.linkedChannelId,
    };
  }

  const addDemoTextFile = (
    virtualPath: string,
    content: string,
    displaySize?: number,
    daysAgo = 0,
    channelId = primaryChannelId
  ) => {
    const buf = Buffer.from(content, 'utf8');
    const chunk = storage.storeChunk(channelId, 0, buf);
    chunk.offset = 0;
    const actualSize = displaySize ?? buf.length;
    chunk.length = actualSize;
    const ts = daysAgoIso(daysAgo);
    index.files[virtualPath.toLowerCase()] = {
      id: crypto.randomUUID().replace(/-/g, ''),
      path: virtualPath,
      size: actualSize,
      contentType: inferContentType(virtualPath),
      createdUtc: ts,
      modifiedUtc: ts,
      etag: crypto.randomUUID().replace(/-/g, ''),
      syncState: FileSyncState.Synced,
      chunks: [chunk],
    };
  };

  addDemoTextFile(
    '/Projetos/README-TeleDisco.txt',
    'TeleDisco — Unidade virtual montada via WebDAV com indexacao no canal privado Armazenamento.\n',
    undefined,
    0
  );
  addDemoTextFile(
    '/Projetos/Backup-2026.zip',
    'PK\x03\x04 TeleDisco Demo Archive — Backup-2026.zip (2 chunks)',
    2_254_857_830,
    3
  );
  addDemoTextFile(
    '/Projetos/WebDAV/config-rclone.txt',
    '[teledisco]\ntype = webdav\nurl = http://127.0.0.1:3000/webdav/\n',
    undefined,
    2
  );
  addDemoTextFile(
    '/Backup-Postgres/pg_dump_prod_2026.backup',
    '-- PostgreSQL dump header (TeleDisco backup demo)\n',
    1_420_000_000,
    12
  );
  addDemoTextFile(
    '/Cursos-e-Videos/Aula-07-Edicao-Video.mp4',
    'FTYPMP42 TeleDisco Demo Media Stream',
    1_027_604_480,
    5,
    778899042
  );
  addDemoTextFile(
    '/Documentos/Arquitetura-TeleDisco.md',
    '# TeleDisco\n\nArmazenamento em nuvem privada no Telegram com WebDAV + Chunking.\n',
    undefined,
    1
  );
  addDemoTextFile(
    '/Documentos/Inventario-Servidores.json',
    JSON.stringify({ environment: 'production', storage: 'Telegram Private Channel', quota: '1 PB' }, null, 2),
    undefined,
    18
  );
  addDemoTextFile(
    '/Documentos/Manuais/Guia-Rapido.txt',
    'Guia rapido de organizacao em pastas virtuais e busca por data no TeleDisco.\n',
    undefined,
    25
  );

  index.trash = [
    {
      id: 'trash-1',
      originalPath: '/Antigos/Rascunho-Orcamento.pdf',
      deletedAtUtc: new Date(Date.now() - 3600_000).toISOString(),
      isFolder: false,
      file: {
        id: 'trash-file-1',
        path: '/Antigos/Rascunho-Orcamento.pdf',
        size: 1_840_210,
        contentType: 'application/pdf',
        createdUtc: now,
        modifiedUtc: now,
        etag: 'trashetag1',
        syncState: FileSyncState.Synced,
        chunks: [],
      },
      childFiles: [],
      childFolders: [],
    },
    {
      id: 'trash-2',
      originalPath: '/Videos/Teste-Gravacao.mp4',
      deletedAtUtc: new Date(Date.now() - 1800_000).toISOString(),
      isFolder: false,
      file: {
        id: 'trash-file-2',
        path: '/Videos/Teste-Gravacao.mp4',
        size: 48_120_500,
        contentType: 'video/mp4',
        createdUtc: now,
        modifiedUtc: now,
        etag: 'trashetag2',
        syncState: FileSyncState.Synced,
        chunks: [],
      },
      childFiles: [],
      childFolders: [],
    },
  ];

  return index;
}

export class VirtualIndexEngine {
  private index: VirtualIndex;
  private readonly storage: ChunkStorageBackend;

  constructor(storage: ChunkStorageBackend, initialIndex?: VirtualIndex) {
    this.storage = storage;
    this.index = initialIndex ?? createEmptyIndex();
  }

  getSnapshot(): VirtualIndex {
    return structuredClone(this.index);
  }

  getStats(): IndexStats {
    const files = Object.values(this.index.files);
    const totalBytes = files.reduce((acc, f) => acc + f.size, 0);
    return {
      folderCount: Math.max(0, Object.keys(this.index.folders).length - 1),
      fileCount: files.length,
      trashCount: this.index.trash.length,
      totalBytes,
      revision: this.index.revision,
      updatedAtUtc: this.index.updatedAtUtc,
    };
  }

  getRootFolderSummaries(): RootFolderSummary[] {
    const rootFolders = Object.values(this.index.folders)
      .filter((f) => f.path !== '/' && getParentPath(f.path) === '/')
      .sort((a, b) => a.path.localeCompare(b.path));

    return rootFolders.map((folder) => {
      const prefix = folder.path.toLowerCase() + '/';
      const fileCount = Object.values(this.index.files).filter((file) =>
        file.path.toLowerCase().startsWith(prefix)
      ).length;
      return {
        name: getName(folder.path),
        path: folder.path,
        fileCount,
      };
    });
  }

  getFolder(rawPath: string): VirtualFolder | null {
    const norm = normalizePath(rawPath);
    const key = this.findFolderKey(norm);
    return key ? structuredClone(this.index.folders[key]) : null;
  }

  getFile(rawPath: string): VirtualFile | null {
    const norm = normalizePath(rawPath);
    const key = this.findFileKey(norm);
    return key ? structuredClone(this.index.files[key]) : null;
  }

  getFileById(id: string): VirtualFile | null {
    const found = Object.values(this.index.files).find((f) => f.id === id);
    return found ? structuredClone(found) : null;
  }

  getAllFolders(): VirtualFolder[] {
    return Object.values(this.index.folders)
      .sort((a, b) => a.path.localeCompare(b.path))
      .map((f) => structuredClone(f));
  }

  listChildren(rawPath: string): { folders: VirtualFolder[]; files: VirtualFile[] } {
    const norm = normalizePath(rawPath);
    const folders = Object.values(this.index.folders)
      .filter((f) => f.path !== '/' && getParentPath(f.path).toLowerCase() === norm.toLowerCase())
      .sort((a, b) => a.path.localeCompare(b.path))
      .map((f) => structuredClone(f));

    const files = Object.values(this.index.files)
      .filter((f) => getParentPath(f.path).toLowerCase() === norm.toLowerCase())
      .sort((a, b) => a.path.localeCompare(b.path))
      .map((f) => structuredClone(f));

    return { folders, files };
  }

  createFolder(rawPath: string, linkedChannelId: number | null = null): VirtualFolder {
    const norm = normalizePath(rawPath);
    if (norm === '/') {
      return structuredClone(this.index.folders['/']);
    }
    if (this.findFileKey(norm)) {
      throw new Error(`Já existe um arquivo em '${norm}'.`);
    }
    const existingKey = this.findFolderKey(norm);
    if (existingKey) {
      if (linkedChannelId !== null && this.index.folders[existingKey].linkedChannelId === null) {
        this.index.folders[existingKey].linkedChannelId = linkedChannelId;
        this.index.folders[existingKey].modifiedUtc = new Date().toISOString();
        this.bumpRevision();
      }
      return structuredClone(this.index.folders[existingKey]);
    }

    // Ensure parent exists (recursively create if needed)
    const parent = getParentPath(norm);
    if (!this.findFolderKey(parent)) {
      this.createFolder(parent);
    }

    const now = new Date().toISOString();
    const folder: VirtualFolder = {
      path: norm,
      createdUtc: now,
      modifiedUtc: now,
      linkedChannelId,
    };
    this.index.folders[norm.toLowerCase()] = folder;
    this.bumpRevision();
    return structuredClone(folder);
  }

  setFolderChannel(rawPath: string, linkedChannelId: number | null): VirtualFolder {
    const norm = normalizePath(rawPath);
    const key = this.findFolderKey(norm);
    if (!key) {
      throw new Error(`Pasta '${norm}' não encontrada.`);
    }
    this.index.folders[key].linkedChannelId = linkedChannelId;
    this.index.folders[key].modifiedUtc = new Date().toISOString();
    this.bumpRevision();
    return structuredClone(this.index.folders[key]);
  }

  resolveChannelForPath(rawPath: string): number {
    let current = normalizePath(rawPath);
    while (current !== '/') {
      const folderKey = this.findFolderKey(current);
      if (folderKey && this.index.folders[folderKey].linkedChannelId) {
        return this.index.folders[folderKey].linkedChannelId!;
      }
      current = getParentPath(current);
    }
    return this.index.primaryChannelId;
  }

  searchItems(options: {
    basePath?: string;
    query?: string;
    scope?: 'folder' | 'all';
    dateFrom?: string;
    dateTo?: string;
    type?: 'all' | 'folders' | 'images' | 'videos' | 'audio' | 'documents' | 'archives';
  }): { folders: VirtualFolder[]; files: VirtualFile[] } {
    const base = normalizePath(options.basePath || '/');
    const scope = options.scope || 'all';
    const q = (options.query || '').trim().toLowerCase();
    const typeFilter = options.type || 'all';

    const fromMs = options.dateFrom ? Date.parse(`${options.dateFrom}T00:00:00.000Z`) : null;
    const toMs = options.dateTo ? Date.parse(`${options.dateTo}T23:59:59.999Z`) : null;

    const matchesScope = (itemPath: string): boolean => {
      if (scope === 'all' || base === '/') return itemPath !== '/';
      const lowerBase = base.toLowerCase() + '/';
      return itemPath.toLowerCase().startsWith(lowerBase);
    };

    const matchesDate = (iso: string): boolean => {
      const ts = Date.parse(iso);
      if (!Number.isFinite(ts)) return true;
      if (fromMs !== null && Number.isFinite(fromMs) && ts < fromMs) return false;
      if (toMs !== null && Number.isFinite(toMs) && ts > toMs) return false;
      return true;
    };

    const matchesFileType = (file: VirtualFile): boolean => {
      if (typeFilter === 'all') return true;
      if (typeFilter === 'folders') return false;
      const mime = inferContentType(file.path, file.contentType).toLowerCase();
      const lower = file.path.toLowerCase();
      if (typeFilter === 'images') return mime.startsWith('image/');
      if (typeFilter === 'videos') return mime.startsWith('video/');
      if (typeFilter === 'audio') return mime.startsWith('audio/');
      if (typeFilter === 'archives') {
        return /\.(zip|rar|7z|tar|gz|bz2|xz|backup|iso|bin)$/.test(lower);
      }
      if (typeFilter === 'documents') {
        return (
          mime.startsWith('text/') ||
          mime.includes('pdf') ||
          mime.includes('json') ||
          mime.includes('xml') ||
          /\.(doc|docx|xls|xlsx|ppt|pptx|odt|ods|rtf)$/.test(lower)
        );
      }
      return true;
    };

    const folders =
      typeFilter !== 'all' && typeFilter !== 'folders'
        ? []
        : Object.values(this.index.folders)
            .filter((f) => {
              if (!matchesScope(f.path)) return false;
              if (q && !f.path.toLowerCase().includes(q)) return false;
              if (!matchesDate(f.modifiedUtc)) return false;
              return true;
            })
            .sort((a, b) => a.path.localeCompare(b.path))
            .map((f) => structuredClone(f));

    const files =
      typeFilter === 'folders'
        ? []
        : Object.values(this.index.files)
            .filter((f) => {
              if (!matchesScope(f.path)) return false;
              if (q && !f.path.toLowerCase().includes(q)) return false;
              if (!matchesDate(f.modifiedUtc)) return false;
              if (!matchesFileType(f)) return false;
              return true;
            })
            .sort((a, b) => a.path.localeCompare(b.path))
            .map((f) => structuredClone(f));

    return { folders, files };
  }

  putFileFromBuffer(
    rawPath: string,
    data: Buffer,
    contentType = 'application/octet-stream',
    chunkSizeBytes = 512 * 1024
  ): VirtualFile {
    const norm = normalizePath(rawPath);
    if (norm === '/') {
      throw new Error('Caminho inválido para arquivo.');
    }
    if (this.findFolderKey(norm)) {
      throw new Error(`Já existe uma pasta em '${norm}'.`);
    }

    const parent = getParentPath(norm);
    if (!this.findFolderKey(parent)) {
      this.createFolder(parent);
    }

    const existingKey = this.findFileKey(norm);
    if (existingKey) {
      this.storage.deleteChunks(this.index.files[existingKey].chunks);
      delete this.index.files[existingKey];
    }

    const targetChannelId = this.resolveChannelForPath(norm);
    const effectiveChunkSize = Math.max(1024, chunkSizeBytes);
    const chunks: FileChunkRef[] = [];
    if (data.length > 0) {
      const totalChunks = Math.ceil(data.length / effectiveChunkSize);
      for (let i = 0; i < totalChunks; i++) {
        const offset = i * effectiveChunkSize;
        const slice = data.subarray(offset, Math.min(data.length, offset + effectiveChunkSize));
        const chunkRef = this.storage.storeChunk(targetChannelId, i, slice);
        chunkRef.offset = offset;
        chunks.push(chunkRef);
      }
    }

    const now = new Date().toISOString();
    const file: VirtualFile = {
      id: crypto.randomUUID().replace(/-/g, ''),
      path: norm,
      size: data.length,
      contentType: contentType || 'application/octet-stream',
      createdUtc: now,
      modifiedUtc: now,
      etag: crypto.randomUUID().replace(/-/g, ''),
      syncState: FileSyncState.Synced,
      chunks,
    };

    this.index.files[norm.toLowerCase()] = file;
    this.bumpRevision();
    return structuredClone(file);
  }

  replaceIndex(nextIndex: VirtualIndex): void {
    const cloned = structuredClone(nextIndex);
    if (!cloned.folders['/']) {
      const now = new Date().toISOString();
      cloned.folders['/'] = {
        path: '/',
        createdUtc: now,
        modifiedUtc: now,
        linkedChannelId: null,
      };
    }
    const normFolders: Record<string, VirtualFolder> = {};
    for (const folder of Object.values(cloned.folders)) {
      const norm = normalizePath(folder.path);
      normFolders[norm.toLowerCase()] = { ...folder, path: norm };
    }
    const normFiles: Record<string, VirtualFile> = {};
    for (const file of Object.values(cloned.files)) {
      const norm = normalizePath(file.path);
      normFiles[norm.toLowerCase()] = { ...file, path: norm };
    }
    cloned.folders = normFolders;
    cloned.files = normFiles;
    cloned.ignoredChannelIds = Array.isArray(cloned.ignoredChannelIds)
      ? Array.from(
          new Set(
            cloned.ignoredChannelIds.filter((id) => Number.isInteger(id) && id > 0)
          )
        )
      : [];
    this.index = cloned;
  }

  registerExternalFile(
    rawPath: string,
    size: number,
    contentType: string,
    chunks: FileChunkRef[],
    existingId?: string
  ): VirtualFile {
    const norm = normalizePath(rawPath);
    if (norm === '/') {
      throw new Error('Caminho inválido para arquivo.');
    }
    if (this.findFolderKey(norm)) {
      throw new Error(`Já existe uma pasta em '${norm}'.`);
    }

    const parent = getParentPath(norm);
    if (!this.findFolderKey(parent)) {
      this.createFolder(parent);
    }

    const existingKey = this.findFileKey(norm);
    if (existingKey) {
      this.storage.deleteChunks(this.index.files[existingKey].chunks);
      delete this.index.files[existingKey];
    }

    const now = new Date().toISOString();
    const file: VirtualFile = {
      id: existingId || crypto.randomUUID().replace(/-/g, ''),
      path: norm,
      size,
      contentType: contentType || 'application/octet-stream',
      createdUtc: now,
      modifiedUtc: now,
      etag: crypto.randomUUID().replace(/-/g, ''),
      syncState: FileSyncState.Synced,
      chunks: structuredClone(chunks),
    };

    this.index.files[norm.toLowerCase()] = file;
    this.bumpRevision();
    return structuredClone(file);
  }

  readFileRange(file: VirtualFile, start: number, endInclusive: number): Buffer {
    if (file.size === 0) {
      return Buffer.alloc(0);
    }
    if (start < 0 || endInclusive < start || endInclusive >= file.size) {
      throw new Error(`Intervalo [${start}-${endInclusive}] inválido para arquivo de ${file.size} bytes.`);
    }

    const orderedChunks = [...file.chunks].sort((a, b) => a.offset - b.offset);
    if (orderedChunks.length === 0) {
      throw new Error(`Arquivo '${file.path}' não possui chunks disponíveis para leitura.`);
    }

    const parts: Buffer[] = [];
    for (const chunk of orderedChunks) {
      const chunkStart = chunk.offset;
      const chunkEnd = chunk.offset + chunk.length - 1;
      if (chunkEnd < start) continue;
      if (chunkStart > endInclusive) break;

      const intersectStart = Math.max(start, chunkStart);
      const intersectEnd = Math.min(endInclusive, chunkEnd);
      const localStart = intersectStart - chunkStart;
      const localLength = intersectEnd - intersectStart + 1;

      parts.push(this.storage.readChunkSlice(chunk, localStart, localLength));
    }

    return Buffer.concat(parts);
  }

  move(rawSource: string, rawDest: string, overwrite = true): boolean {
    const src = normalizePath(rawSource);
    const dst = normalizePath(rawDest);
    if (src === '/' || dst === '/') {
      throw new Error('Não é possível mover a raiz.');
    }

    const srcFileKey = this.findFileKey(src);
    if (srcFileKey) {
      const dstFolderKey = this.findFolderKey(dst);
      if (dstFolderKey) throw new Error('Destino é uma pasta.');

      const dstFileKey = this.findFileKey(dst);
      const existed = Boolean(dstFileKey);
      if (existed && !overwrite) {
        throw new Error('Destino já existe e Overwrite=F.');
      }

      const parent = getParentPath(dst);
      if (!this.findFolderKey(parent)) {
        this.createFolder(parent);
      }

      if (dstFileKey) {
        this.storage.deleteChunks(this.index.files[dstFileKey].chunks);
        delete this.index.files[dstFileKey];
      }

      const file = this.index.files[srcFileKey];
      delete this.index.files[srcFileKey];
      file.path = dst;
      file.modifiedUtc = new Date().toISOString();
      this.index.files[dst.toLowerCase()] = file;
      this.bumpRevision();
      return existed;
    }

    const srcFolderKey = this.findFolderKey(src);
    if (!srcFolderKey) {
      throw new Error(`Origem '${src}' não encontrada.`);
    }

    if (dst.toLowerCase().startsWith(src.toLowerCase() + '/')) {
      throw new Error('Não é possível mover pasta para dentro de si mesma.');
    }

    const existingDstFolder = this.findFolderKey(dst);
    if (existingDstFolder && !overwrite) {
      throw new Error('Pasta de destino já existe.');
    }

    const srcPrefix = src.toLowerCase() + '/';
    const foldersToMove = Object.entries(this.index.folders).filter(
      ([, f]) => f.path.toLowerCase() === src.toLowerCase() || f.path.toLowerCase().startsWith(srcPrefix)
    );
    const filesToMove = Object.entries(this.index.files).filter(([, f]) =>
      f.path.toLowerCase().startsWith(srcPrefix)
    );

    for (const [key, folder] of foldersToMove) {
      delete this.index.folders[key];
      const suffix = folder.path.slice(src.length);
      folder.path = dst + suffix;
      folder.modifiedUtc = new Date().toISOString();
      this.index.folders[folder.path.toLowerCase()] = folder;
    }

    for (const [key, file] of filesToMove) {
      delete this.index.files[key];
      const suffix = file.path.slice(src.length);
      file.path = dst + suffix;
      file.modifiedUtc = new Date().toISOString();
      this.index.files[file.path.toLowerCase()] = file;
    }

    this.bumpRevision();
    return Boolean(existingDstFolder);
  }

  deleteToTrash(rawPath: string): TrashEntry {
    const norm = normalizePath(rawPath);
    if (norm === '/') {
      throw new Error('Não é possível excluir a pasta raiz.');
    }

    const fileKey = this.findFileKey(norm);
    if (fileKey) {
      const file = this.index.files[fileKey];
      delete this.index.files[fileKey];
      const entry: TrashEntry = {
        id: crypto.randomUUID().replace(/-/g, ''),
        originalPath: file.path,
        deletedAtUtc: new Date().toISOString(),
        isFolder: false,
        file,
        childFiles: [],
        childFolders: [],
      };
      this.index.trash.unshift(entry);
      this.bumpRevision();
      return structuredClone(entry);
    }

    const folderKey = this.findFolderKey(norm);
    if (!folderKey) {
      throw new Error(`Item '${norm}' não encontrado.`);
    }

    const folder = this.index.folders[folderKey];
    delete this.index.folders[folderKey];

    const prefix = norm.toLowerCase() + '/';
    const childFolders: VirtualFolder[] = [];
    for (const [k, cf] of Object.entries(this.index.folders)) {
      if (cf.path.toLowerCase().startsWith(prefix)) {
        childFolders.push(cf);
        delete this.index.folders[k];
      }
    }

    const childFiles: VirtualFile[] = [];
    for (const [k, cf] of Object.entries(this.index.files)) {
      if (cf.path.toLowerCase().startsWith(prefix)) {
        childFiles.push(cf);
        delete this.index.files[k];
      }
    }

    const entry: TrashEntry = {
      id: crypto.randomUUID().replace(/-/g, ''),
      originalPath: folder.path,
      deletedAtUtc: new Date().toISOString(),
      isFolder: true,
      folder,
      childFiles,
      childFolders,
    };
    this.index.trash.unshift(entry);
    this.bumpRevision();
    return structuredClone(entry);
  }

  restoreFromTrash(trashId: string): boolean {
    const idx = this.index.trash.findIndex((t) => t.id === trashId);
    if (idx < 0) return false;

    const [entry] = this.index.trash.splice(idx, 1);
    if (entry.isFolder && entry.folder) {
      this.createFolder(getParentPath(entry.folder.path));
      this.index.folders[entry.folder.path.toLowerCase()] = entry.folder;
      this.unignoreChannelId(entry.folder.linkedChannelId);
      for (const cf of entry.childFolders) {
        this.index.folders[cf.path.toLowerCase()] = cf;
        this.unignoreChannelId(cf.linkedChannelId);
      }
      for (const cf of entry.childFiles) {
        this.index.files[cf.path.toLowerCase()] = cf;
      }
    } else if (entry.file) {
      this.createFolder(getParentPath(entry.file.path));
      this.index.files[entry.file.path.toLowerCase()] = entry.file;
    }

    this.bumpRevision();
    return true;
  }

  deletePermanently(rawPath: string): { removedPath: string; chunks: FileChunkRef[] } {
    const norm = normalizePath(rawPath);
    if (norm === '/') {
      throw new Error('Não é possível excluir a pasta raiz.');
    }

    const fileKey = this.findFileKey(norm);
    if (fileKey) {
      const file = this.index.files[fileKey];
      const chunks = structuredClone(file.chunks);
      this.storage.deleteChunks(file.chunks);
      delete this.index.files[fileKey];
      this.bumpRevision();
      return { removedPath: file.path, chunks };
    }

    const folderKey = this.findFolderKey(norm);
    if (!folderKey) {
      throw new Error(`Item '${norm}' não encontrado.`);
    }

    const folder = this.index.folders[folderKey];
    this.ignoreChannelId(folder.linkedChannelId);
    delete this.index.folders[folderKey];

    const prefix = norm.toLowerCase() + '/';
    for (const [k, cf] of Object.entries(this.index.folders)) {
      if (cf.path.toLowerCase().startsWith(prefix)) {
        this.ignoreChannelId(cf.linkedChannelId);
        delete this.index.folders[k];
      }
    }

    const removedChunks: FileChunkRef[] = [];
    for (const [k, cf] of Object.entries(this.index.files)) {
      if (cf.path.toLowerCase().startsWith(prefix)) {
        removedChunks.push(...structuredClone(cf.chunks));
        this.storage.deleteChunks(cf.chunks);
        delete this.index.files[k];
      }
    }

    this.bumpRevision();
    return { removedPath: folder.path, chunks: removedChunks };
  }

  removeTrashEntry(trashId: string): { entry: TrashEntry; chunks: FileChunkRef[] } | null {
    const idx = this.index.trash.findIndex((t) => t.id === trashId);
    if (idx < 0) return null;

    const [entry] = this.index.trash.splice(idx, 1);
    const chunks = this.collectTrashEntryChunks(entry);
    if (entry.folder) {
      this.ignoreChannelId(entry.folder.linkedChannelId);
    }
    for (const cf of entry.childFolders) {
      this.ignoreChannelId(cf.linkedChannelId);
    }
    if (entry.file) {
      this.storage.deleteChunks(entry.file.chunks);
    }
    for (const cf of entry.childFiles) {
      this.storage.deleteChunks(cf.chunks);
    }
    this.bumpRevision();
    return { entry: structuredClone(entry), chunks };
  }

  collectTrashEntryChunks(entry: TrashEntry): FileChunkRef[] {
    const chunks: FileChunkRef[] = [];
    if (entry.file) {
      chunks.push(...structuredClone(entry.file.chunks));
    }
    for (const cf of entry.childFiles) {
      chunks.push(...structuredClone(cf.chunks));
    }
    return chunks;
  }

  collectAllTrashChunks(): FileChunkRef[] {
    const chunks: FileChunkRef[] = [];
    for (const entry of this.index.trash) {
      chunks.push(...this.collectTrashEntryChunks(entry));
    }
    return chunks;
  }

  emptyTrash(): number {
    const count = this.index.trash.length;
    for (const entry of this.index.trash) {
      if (entry.folder) {
        this.ignoreChannelId(entry.folder.linkedChannelId);
      }
      for (const cf of entry.childFolders) {
        this.ignoreChannelId(cf.linkedChannelId);
      }
      if (entry.file) {
        this.storage.deleteChunks(entry.file.chunks);
      }
      for (const cf of entry.childFiles) {
        this.storage.deleteChunks(cf.chunks);
      }
    }
    this.index.trash = [];
    this.bumpRevision();
    return count;
  }

  reconcileDedicatedChannels(
    channels: Array<{ channelId: number; folderPath: string }>
  ): { addedPaths: string[]; updatedPaths: string[] } {
    const addedPaths: string[] = [];
    const updatedPaths: string[] = [];

    const linkedChannelsInFolders = new Set<number>();
    for (const folder of Object.values(this.index.folders)) {
      if (folder.linkedChannelId && folder.linkedChannelId > 0) {
        linkedChannelsInFolders.add(folder.linkedChannelId);
      }
    }

    const trashedChannelIds = new Set<number>();
    for (const entry of this.index.trash) {
      if (entry.folder?.linkedChannelId && entry.folder.linkedChannelId > 0) {
        trashedChannelIds.add(entry.folder.linkedChannelId);
      }
      for (const cf of entry.childFolders) {
        if (cf.linkedChannelId && cf.linkedChannelId > 0) {
          trashedChannelIds.add(cf.linkedChannelId);
        }
      }
    }

    const ignoredSet = new Set<number>(this.index.ignoredChannelIds ?? []);

    for (const ch of channels) {
      if (!Number.isInteger(ch.channelId) || ch.channelId <= 0) continue;
      if (linkedChannelsInFolders.has(ch.channelId)) continue;
      if (trashedChannelIds.has(ch.channelId) || ignoredSet.has(ch.channelId)) continue;

      let candidatePath: string;
      try {
        candidatePath = normalizePath(ch.folderPath);
      } catch {
        continue;
      }
      if (candidatePath === '/') continue;

      const existingKey = this.findFolderKey(candidatePath);
      if (existingKey) {
        const existing = this.index.folders[existingKey];
        if (!existing.linkedChannelId) {
          existing.linkedChannelId = ch.channelId;
          existing.modifiedUtc = new Date().toISOString();
          linkedChannelsInFolders.add(ch.channelId);
          updatedPaths.push(existing.path);
          this.bumpRevision();
          continue;
        }
        if (existing.linkedChannelId === ch.channelId) {
          linkedChannelsInFolders.add(ch.channelId);
          continue;
        }
        candidatePath = `${candidatePath} (${ch.channelId})`;
      }

      if (this.findFileKey(candidatePath)) {
        candidatePath = `${candidatePath} (${ch.channelId})`;
      }
      if (this.findFileKey(candidatePath) || this.findFolderKey(candidatePath)) {
        continue;
      }

      const created = this.createFolder(candidatePath, ch.channelId);
      linkedChannelsInFolders.add(ch.channelId);
      addedPaths.push(created.path);
    }

    return { addedPaths, updatedPaths };
  }

  rebuildIndexCheck(): { revision: number; fileCount: number; folderCount: number } {
    // Re-verifies parent folders for all indexed files and bumps revision
    for (const file of Object.values(this.index.files)) {
      const parent = getParentPath(file.path);
      if (!this.findFolderKey(parent)) {
        this.createFolder(parent);
      }
    }
    this.bumpRevision();
    const stats = this.getStats();
    return {
      revision: stats.revision,
      fileCount: stats.fileCount,
      folderCount: stats.folderCount,
    };
  }

  getTrashEntries(): TrashEntry[] {
    return structuredClone(this.index.trash);
  }

  private findFolderKey(normPath: string): string | undefined {
    const target = normPath.toLowerCase();
    return Object.keys(this.index.folders).find((k) => k.toLowerCase() === target);
  }

  private findFileKey(normPath: string): string | undefined {
    const target = normPath.toLowerCase();
    return Object.keys(this.index.files).find((k) => k.toLowerCase() === target);
  }

  private ignoreChannelId(channelId: number | null | undefined): void {
    if (!channelId || !Number.isInteger(channelId) || channelId <= 0) return;
    if (!this.index.ignoredChannelIds) {
      this.index.ignoredChannelIds = [];
    }
    if (!this.index.ignoredChannelIds.includes(channelId)) {
      this.index.ignoredChannelIds.push(channelId);
    }
  }

  private unignoreChannelId(channelId: number | null | undefined): void {
    if (!channelId || !this.index.ignoredChannelIds?.length) return;
    this.index.ignoredChannelIds = this.index.ignoredChannelIds.filter((id) => id !== channelId);
  }

  private bumpRevision(): void {
    this.index.revision += 1;
    this.index.updatedAtUtc = new Date().toISOString();
  }
}
