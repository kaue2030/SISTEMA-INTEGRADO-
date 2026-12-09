import { useCallback, useEffect, useMemo, useRef, useState, FormEvent, DragEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  Calendar,
  ChevronRight,
  Download,
  Eye,
  File as FileIcon,
  FileArchive,
  FileCode2,
  FileText,
  Film,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Image as ImageIcon,
  LayoutGrid,
  List as ListIcon,
  MessageSquarePlus,
  Music,
  PanelRight,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api, UploadProgressInfo } from '../api/client';
import { VirtualFile, VirtualFolder } from '../core/types';
import { useChunkedDownload } from '../hooks/useChunkedDownload';
import { ExplorerFilePreviewThumb } from './ExplorerFilePreviewThumb';
import { FilePreviewModal } from './FilePreviewModal';
import { WindowsFolderIcon } from './WindowsFolderIcon';

interface ExplorerModalProps {
  initialPath: string;
  driveLetter: string;
  onClose: () => void;
  onMutated: () => Promise<void>;
}

type SortField = 'name' | 'date' | 'size' | 'type';
type ViewMode = 'grid' | 'details';
type DatePreset = 'all' | 'today' | '7d' | '30d' | 'custom';
type TypeFilter = 'all' | 'folders' | 'images' | 'videos' | 'audio' | 'documents' | 'archives';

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

function formatDatePt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getBaseName(p: string): string {
  if (p === '/') return 'Armazenamento';
  return p.split('/').filter(Boolean).pop() || p;
}

function getParentFolder(p: string): string {
  if (p === '/') return '/';
  const parts = p.split('/').filter(Boolean);
  parts.pop();
  return parts.length === 0 ? '/' : '/' + parts.join('/');
}

function getExtension(p: string): string {
  const name = getBaseName(p).toLowerCase();
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx + 1) : '';
}

function getFileTypeLabel(file: VirtualFile): string {
  const ext = getExtension(file.path).toUpperCase();
  return ext ? `Arquivo ${ext}` : 'Arquivo';
}

function isoDateDaysAgo(days: number): string {
  const d = new Date(Date.now() - days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

function renderFileVisualIcon(file: VirtualFile, sizeClass = 'h-12 w-12') {
  const mime = (file.contentType || '').toLowerCase();
  const ext = getExtension(file.path);
  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext)) {
    return <ImageIcon className={`${sizeClass} text-[#4C7397]`} />;
  }
  if (mime.startsWith('video/') || ['mp4', 'mkv', 'mov', 'webm', 'm4v'].includes(ext)) {
    return <Film className={`${sizeClass} text-[#557044]`} />;
  }
  if (mime.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'flac', 'm4a'].includes(ext)) {
    return <Music className={`${sizeClass} text-[#557044]`} />;
  }
  if (mime.includes('pdf') || ext === 'pdf') {
    return <FileText className={`${sizeClass} text-[#C46A52]`} />;
  }
  if (['zip', 'rar', '7z', 'tar', 'gz', 'backup'].includes(ext)) {
    return <FileArchive className={`${sizeClass} text-[#B98B38]`} />;
  }
  if (['txt', 'md', 'json', 'ts', 'tsx', 'js', 'py', 'sql', 'log', 'csv'].includes(ext)) {
    return <FileCode2 className={`${sizeClass} text-[#4C7397]`} />;
  }
  return <FileIcon className={`${sizeClass} text-[#6B6B68]`} />;
}

export function ExplorerModal({
  initialPath,
  driveLetter,
  onClose,
  onMutated,
}: ExplorerModalProps) {
  const [currentPath, setCurrentPath] = useState(initialPath || '/');
  const [history, setHistory] = useState<string[]>([initialPath || '/']);
  const [historyIdx, setHistoryIdx] = useState(0);

  const [allFolders, setAllFolders] = useState<VirtualFolder[]>([]);
  const [rawFolders, setRawFolders] = useState<VirtualFolder[]>([]);
  const [rawFiles, setRawFiles] = useState<VirtualFile[]>([]);
  const [currentFolderMeta, setCurrentFolderMeta] = useState<VirtualFolder | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Explorer layout & controls
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [sortBy, setSortBy] = useState<SortField>('name');
  const [sortAsc, setSortAsc] = useState(true);
  const [showDetailsPane, setShowDetailsPane] = useState(true);
  const [showMobileTree, setShowMobileTree] = useState(false);
  const [selectedPaths, setSelectedPaths] = useState<string[]>([]);
  const [expandedTreePaths, setExpandedTreePaths] = useState<Record<string, boolean>>({ '/': true });

  // Search & Date Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [searchScope, setSearchScope] = useState<'folder' | 'all'>('all');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');

  // Inline creation / rename / move / preview
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [createDedicatedChannel, setCreateDedicatedChannel] = useState(false);
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [syncingRefresh, setSyncingRefresh] = useState(false);
  const [uploadState, setUploadState] = useState<{
    fileName: string;
    fileIndex: number;
    totalFiles: number;
    info: UploadProgressInfo;
  } | null>(null);
  const { downloadState, startDownload } = useChunkedDownload();
  const [renamingPath, setRenamingPath] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState('');
  const [moveModalPaths, setMoveModalPaths] = useState<string[] | null>(null);
  const [moveDestFolder, setMoveDestFolder] = useState('/');
  const [deleteConfirmPaths, setDeleteConfirmPaths] = useState<string[] | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [previewFile, setPreviewFile] = useState<VirtualFile | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const isSearchActive =
    searchQuery.trim().length > 0 ||
    datePreset !== 'all' ||
    Boolean(dateFrom) ||
    Boolean(dateTo) ||
    typeFilter !== 'all';

  const effectiveDateRange = useMemo(() => {
    const today = isoDateDaysAgo(0);
    if (datePreset === 'today') return { from: today, to: today };
    if (datePreset === '7d') return { from: isoDateDaysAgo(7), to: today };
    if (datePreset === '30d') return { from: isoDateDaysAgo(30), to: today };
    if (datePreset === 'custom') return { from: dateFrom, to: dateTo };
    return { from: '', to: '' };
  }, [datePreset, dateFrom, dateTo]);

  const loadFolderTree = useCallback(async () => {
    try {
      const res = await api.getFolderTree();
      setAllFolders(res.folders);
    } catch {
      // Ignore tree fetch error silently
    }
  }, []);

  const loadDirectory = useCallback(
    async (dirPath: string) => {
      setLoading(true);
      setError(null);
      try {
        const [dirRes, treeRes] = await Promise.all([
          api.listDirectory(dirPath),
          api.getFolderTree(),
        ]);
        setCurrentPath(dirRes.path);
        setCurrentFolderMeta(dirRes.folder ?? null);
        setRawFolders(dirRes.folders);
        setRawFiles(dirRes.files);
        setAllFolders(treeRes.folders);
        setSelectedPaths([]);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erro ao listar pasta.');
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const runSearch = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.searchFiles({
        path: currentPath,
        q: searchQuery,
        scope: searchScope,
        dateFrom: effectiveDateRange.from || undefined,
        dateTo: effectiveDateRange.to || undefined,
        type: typeFilter,
      });
      setRawFolders(res.folders);
      setRawFiles(res.files);
      setSelectedPaths([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro na busca.');
    } finally {
      setLoading(false);
    }
  }, [currentPath, searchQuery, searchScope, effectiveDateRange, typeFilter]);

  useEffect(() => {
    setCurrentPath(initialPath || '/');
  }, [initialPath]);

  useEffect(() => {
    if (!isSearchActive) {
      void loadDirectory(currentPath);
      return;
    }
    const t = setTimeout(() => {
      void runSearch();
    }, 180);
    return () => clearTimeout(t);
  }, [isSearchActive, currentPath, runSearch, loadDirectory]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !previewFile && !moveModalPaths && !deleteConfirmPaths) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, previewFile, moveModalPaths, deleteConfirmPaths]);

  const navigateTo = (targetPath: string, pushHistory = true) => {
    if (isSearchActive) {
      setSearchQuery('');
      setDatePreset('all');
      setDateFrom('');
      setDateTo('');
      setTypeFilter('all');
    }
    if (pushHistory && targetPath !== currentPath) {
      const sliced = history.slice(0, historyIdx + 1);
      sliced.push(targetPath);
      setHistory(sliced);
      setHistoryIdx(sliced.length - 1);
    }
    setCurrentPath(targetPath);
    setShowMobileTree(false);
    setExpandedTreePaths((prev) => ({ ...prev, [targetPath]: true }));
  };

  const goBack = () => {
    if (historyIdx <= 0) return;
    const nextIdx = historyIdx - 1;
    setHistoryIdx(nextIdx);
    navigateTo(history[nextIdx], false);
  };

  const goForward = () => {
    if (historyIdx >= history.length - 1) return;
    const nextIdx = historyIdx + 1;
    setHistoryIdx(nextIdx);
    navigateTo(history[nextIdx], false);
  };

  const goUp = () => {
    if (currentPath === '/') return;
    navigateTo(getParentFolder(currentPath));
  };

  const sortedFolders = useMemo(() => {
    const copy = [...rawFolders];
    copy.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'date') {
        cmp = Date.parse(a.modifiedUtc) - Date.parse(b.modifiedUtc);
      } else {
        cmp = getBaseName(a.path).localeCompare(getBaseName(b.path));
      }
      return sortAsc ? cmp : -cmp;
    });
    return copy;
  }, [rawFolders, sortBy, sortAsc]);

  const sortedFiles = useMemo(() => {
    const copy = [...rawFiles];
    copy.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'date') {
        cmp = Date.parse(a.modifiedUtc) - Date.parse(b.modifiedUtc);
      } else if (sortBy === 'size') {
        cmp = a.size - b.size;
      } else if (sortBy === 'type') {
        cmp = getExtension(a.path).localeCompare(getExtension(b.path));
      } else {
        cmp = getBaseName(a.path).localeCompare(getBaseName(b.path));
      }
      return sortAsc ? cmp : -cmp;
    });
    return copy;
  }, [rawFiles, sortBy, sortAsc]);

  const folderHasSubitemsMap = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const f of allFolders) {
      if (f.path === '/') continue;
      const parent = getParentFolder(f.path);
      map.set(parent.toLowerCase(), true);
    }
    return map;
  }, [allFolders]);

  const selectedFolderObj = useMemo(() => {
    if (selectedPaths.length !== 1) return null;
    return sortedFolders.find((f) => f.path === selectedPaths[0]) ?? null;
  }, [selectedPaths, sortedFolders]);

  const selectedFileObj = useMemo(() => {
    if (selectedPaths.length !== 1) return null;
    return sortedFiles.find((f) => f.path === selectedPaths[0]) ?? null;
  }, [selectedPaths, sortedFiles]);

  const toggleSelect = (itemPath: string, multiKey: boolean) => {
    if (multiKey) {
      setSelectedPaths((prev) =>
        prev.includes(itemPath) ? prev.filter((p) => p !== itemPath) : [...prev, itemPath]
      );
    } else {
      setSelectedPaths([itemPath]);
    }
  };

  const refreshCurrent = async () => {
    if (isSearchActive) {
      await runSearch();
      await loadFolderTree();
    } else {
      await loadDirectory(currentPath);
    }
  };

  const handleManualRefresh = async () => {
    setSyncingRefresh(true);
    setError(null);
    try {
      await api.syncPull();
      await refreshCurrent();
      await onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar da nuvem.');
    } finally {
      setSyncingRefresh(false);
    }
  };

  const handleCreateFolder = async (e: FormEvent) => {
    e.preventDefault();
    if (creatingFolder) return;
    const clean = newFolderName.trim().replace(/^\/+|\/+$/g, '');
    if (!clean || clean.includes('/') || clean.includes('\\') || clean === '.' || clean === '..') {
      setError('Informe um nome de pasta válido (sem barras ou "..").');
      return;
    }
    setError(null);
    setCreatingFolder(true);
    try {
      const target = currentPath === '/' ? `/${clean}` : `${currentPath}/${clean}`;
      await api.createFolder(target, createDedicatedChannel);
      setNewFolderName('');
      setCreateDedicatedChannel(false);
      setShowNewFolder(false);
      await refreshCurrent();
      await onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar pasta.');
    } finally {
      setCreatingFolder(false);
    }
  };

  const handleUploadFiles = async (fileList: FileList) => {
    setError(null);
    const files = Array.from(fileList);
    try {
      for (let idx = 0; idx < files.length; idx++) {
        const file = files[idx];
        const target = currentPath === '/' ? `/${file.name}` : `${currentPath}/${file.name}`;
        setUploadState({
          fileName: file.name,
          fileIndex: idx + 1,
          totalFiles: files.length,
          info: {
            phase: 'browser',
            progressPct: 0,
            uploadedBytes: 0,
            totalBytes: file.size,
          },
        });
        await api.uploadFile(target, file, (info) => {
          setUploadState({
            fileName: file.name,
            fileIndex: idx + 1,
            totalFiles: files.length,
            info,
          });
        });
      }
      await refreshCurrent();
      await onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao enviar arquivo.');
    } finally {
      setUploadState(null);
    }
  };

  const handleDownloadFile = async (file: VirtualFile) => {
    setError(null);
    try {
      await startDownload(file.path, {
        size: file.size,
        contentType: file.contentType,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao baixar arquivo.');
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void handleUploadFiles(e.dataTransfer.files);
    }
  };

  const handleDeleteItems = async (pathsToDelete: string[], permanent: boolean) => {
    setError(null);
    setDeleting(true);
    try {
      for (const p of pathsToDelete) {
        await api.deleteItem(p, permanent);
        if (previewFile?.path === p) {
          setPreviewFile(null);
        }
      }
      setDeleteConfirmPaths(null);
      setSelectedPaths([]);
      await refreshCurrent();
      await onMutated();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : permanent
            ? 'Erro ao excluir permanentemente do Telegram.'
            : 'Erro ao mover para lixeira.'
      );
    } finally {
      setDeleting(false);
    }
  };

  const handleRenameSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!renamingPath) return;
    const clean = renameTarget.trim().replace(/^\/+|\/+$/g, '');
    if (!clean || clean.includes('/')) {
      setError('Nome inválido.');
      return;
    }
    const parent = getParentFolder(renamingPath);
    const destPath = parent === '/' ? `/${clean}` : `${parent}/${clean}`;
    try {
      await api.moveItem(renamingPath, destPath);
      setRenamingPath(null);
      setRenameTarget('');
      await refreshCurrent();
      await onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao renomear.');
    }
  };

  const handleMoveSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!moveModalPaths || moveModalPaths.length === 0) return;
    setError(null);
    try {
      for (const src of moveModalPaths) {
        const base = getBaseName(src);
        const dest = moveDestFolder === '/' ? `/${base}` : `${moveDestFolder}/${base}`;
        if (src !== dest) {
          await api.moveItem(src, dest);
        }
      }
      setMoveModalPaths(null);
      setSelectedPaths([]);
      await refreshCurrent();
      await onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao mover item(ns).');
    }
  };

  const handleLinkChannel = async (folderPath: string) => {
    setError(null);
    try {
      await api.linkFolderChannel(folderPath);
      await refreshCurrent();
      await onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar canal dedicado no Telegram.');
    }
  };

  const breadcrumbs = useMemo(() => {
    const segs = currentPath.split('/').filter(Boolean);
    const crumbs: Array<{ label: string; path: string }> = [
      { label: `Central Nube (${driveLetter}:)`, path: '/' },
    ];
    let acc = '';
    for (const seg of segs) {
      acc += '/' + seg;
      crumbs.push({ label: seg, path: acc });
    }
    return crumbs;
  }, [currentPath, driveLetter]);

  const rootQuickFolders = useMemo(
    () => allFolders.filter((f) => f.path !== '/' && getParentFolder(f.path) === '/'),
    [allFolders]
  );

  const renderTreeBranch = (parentPath: string, depth: number) => {
    const children = allFolders.filter(
      (f) => f.path !== '/' && getParentFolder(f.path).toLowerCase() === parentPath.toLowerCase()
    );
    return children.map((folder) => {
      const hasKids = folderHasSubitemsMap.get(folder.path.toLowerCase()) ?? false;
      const isExpanded = Boolean(expandedTreePaths[folder.path]);
      const isActive = currentPath.toLowerCase() === folder.path.toLowerCase() && !isSearchActive;
      return (
        <div key={folder.path}>
          <div
            className={`flex items-center gap-1 rounded-lg px-1.5 py-1 text-[12.5px] transition-colors ${
              isActive
                ? 'bg-[#EEF3EA] font-semibold text-[#171717]'
                : 'text-[#6B6B68] hover:bg-[#F7F7F3] hover:text-[#171717]'
            }`}
            style={{ paddingLeft: `${8 + depth * 14}px` }}
          >
            {hasKids ? (
              <button
                type="button"
                aria-label={`Expandir ${getBaseName(folder.path)}`}
                onClick={() =>
                  setExpandedTreePaths((prev) => ({ ...prev, [folder.path]: !prev[folder.path] }))
                }
                className="rounded p-0.5 text-[#8E8E89] hover:text-[#171717]"
              >
                <ChevronRight
                  className={`h-3 w-3 transition-transform ${isExpanded ? 'rotate-90' : ''}`}
                />
              </button>
            ) : (
              <span className="inline-block w-4 shrink-0" />
            )}
            <button
              type="button"
              onClick={() => navigateTo(folder.path)}
              className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
            >
              <Folder className="h-3.5 w-3.5 shrink-0 text-[#B98B38]" />
              <span className="truncate">{getBaseName(folder.path)}</span>
              {folder.linkedChannelId && (
                <span
                  title="Canal separado no Telegram"
                  className="ml-auto shrink-0 rounded bg-[#EEF3EA] px-1 text-[9.5px] font-semibold tracking-wider text-[#3F5831]"
                >
                  TG
                </span>
              )}
            </button>
          </div>
          {hasKids && isExpanded && renderTreeBranch(folder.path, depth + 1)}
        </div>
      );
    });
  };

  const totalShownCount = sortedFolders.length + sortedFiles.length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Explorador da unidade ${driveLetter}:`}
      className="fixed inset-0 z-50 flex flex-col bg-[#EFEFEA] text-[#171717]"
    >
      <div className="flex h-full w-full flex-col overflow-hidden bg-[#EFEFEA]">
        {/* 1. Top Window Header */}
        <div className="flex items-center justify-between gap-2 border-b border-black/[0.08] bg-[#FCFCFA] px-3 py-2.5 sm:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <HardDrive className="h-4 w-4 shrink-0 text-[#557044]" />
            <h2 className="truncate text-[13.5px] font-semibold tracking-[-0.01em] text-[#171717]">
              Explorador de Arquivos · Central Nube ({driveLetter}:)
            </h2>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar explorador"
              className="rounded-xl border border-black/[0.08] bg-white p-1.5 text-[#6B6B68] hover:text-[#171717]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 2. Navigation Arrows + Address Breadcrumbs + Search Box */}
        <div className="flex flex-wrap items-center gap-2 border-b border-black/[0.08] bg-[#FCFCFA] px-3 py-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={historyIdx <= 0}
              onClick={goBack}
              aria-label="Voltar para pasta anterior"
              title="Voltar"
              className="rounded-lg p-1.5 text-[#3F3F3C] hover:bg-black/[0.05] disabled:opacity-35"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={historyIdx >= history.length - 1}
              onClick={goForward}
              aria-label="Avançar"
              title="Avançar"
              className="rounded-lg p-1.5 text-[#3F3F3C] hover:bg-black/[0.05] disabled:opacity-35"
            >
              <ArrowRight className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={currentPath === '/'}
              onClick={goUp}
              aria-label="Subir pasta"
              title="Subir um nível"
              className="rounded-lg p-1.5 text-[#3F3F3C] hover:bg-black/[0.05] disabled:opacity-35"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={syncingRefresh}
              onClick={() => void handleManualRefresh()}
              aria-label="Atualizar"
              title="Atualizar e sincronizar pastas do Telegram"
              className="rounded-lg p-1.5 text-[#3F3F3C] hover:bg-black/[0.05] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingRefresh ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {/* Clickable Breadcrumbs */}
          <nav
            aria-label="Caminho da pasta"
            className="flex min-w-[200px] flex-1 items-center gap-1 overflow-x-auto rounded-xl border border-black/[0.08] bg-[#F7F7F3] px-2.5 py-1.5 text-[12.5px]"
          >
            {breadcrumbs.map((crumb, idx) => (
              <div key={crumb.path} className="flex shrink-0 items-center gap-1">
                {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-[#9D9D99]" />}
                <button
                  type="button"
                  onClick={() => navigateTo(crumb.path)}
                  className={`rounded-md px-1.5 py-0.5 transition-colors ${
                    idx === breadcrumbs.length - 1 && !isSearchActive
                      ? 'font-semibold text-[#171717]'
                      : 'text-[#6B6B68] hover:bg-black/[0.05] hover:text-[#171717]'
                  }`}
                >
                  {crumb.label}
                </button>
              </div>
            ))}
            {isSearchActive && (
              <span className="ml-1 text-[11px] font-semibold text-[#557044]">
                · Resultados da busca
              </span>
            )}
          </nav>

          {/* Search Input + Date/Type Filter Toggle */}
          <div className="flex w-full items-center gap-1.5 sm:w-auto">
            <div className="relative flex-1 sm:w-[240px]">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#6B6B68]" />
              <input
                type="search"
                aria-label="Buscar arquivos e pastas"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Buscar em ${getBaseName(currentPath)}`}
                className="w-full rounded-xl border border-black/[0.08] bg-[#F7F7F3] py-1.5 pr-3 pl-8 text-[12.5px] text-[#171717] placeholder-[#9D9D99] focus:border-[#557044] focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowFilters((v) => !v)}
              aria-label="Filtros por data e tipo"
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[12px] font-medium transition-colors ${
                showFilters || datePreset !== 'all' || typeFilter !== 'all'
                  ? 'border-[#171717] bg-[#171717] text-white'
                  : 'border-black/[0.08] bg-white text-[#171717] hover:bg-[#F7F7F3]'
              }`}
            >
              <Calendar className="h-3.5 w-3.5" />
              <span>Data/Filtros</span>
            </button>
          </div>
        </div>

        {/* Expandable Date & Type Search Bar */}
        {showFilters && (
          <div className="flex flex-wrap items-center gap-3 border-b border-black/[0.08] bg-white px-4 py-2.5 text-[12px]">
            <div className="flex items-center gap-1.5">
              <span className="text-[#6B6B68]">Data:</span>
              <select
                aria-label="Filtro de período"
                value={datePreset}
                onChange={(e) => setDatePreset(e.target.value as DatePreset)}
                className="rounded-lg border border-black/[0.1] bg-[#F7F7F3] px-2 py-1 text-[#171717] focus:border-[#557044] focus:outline-none"
              >
                <option value="all">Qualquer data</option>
                <option value="today">Hoje</option>
                <option value="7d">Últimos 7 dias</option>
                <option value="30d">Últimos 30 dias</option>
                <option value="custom">Intervalo personalizado</option>
              </select>
            </div>

            {datePreset === 'custom' && (
              <div className="flex items-center gap-1.5">
                <input
                  type="date"
                  aria-label="Data inicial"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="rounded-lg border border-black/[0.1] bg-[#F7F7F3] px-2 py-1 tabular-nums text-[#171717]"
                />
                <span className="text-[#6B6B68]">até</span>
                <input
                  type="date"
                  aria-label="Data final"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="rounded-lg border border-black/[0.1] bg-[#F7F7F3] px-2 py-1 tabular-nums text-[#171717]"
                />
              </div>
            )}

            <div className="flex items-center gap-1.5">
              <span className="text-[#6B6B68]">Tipo:</span>
              <select
                aria-label="Filtro de tipo"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
                className="rounded-lg border border-black/[0.1] bg-[#F7F7F3] px-2 py-1 text-[#171717] focus:border-[#557044] focus:outline-none"
              >
                <option value="all">Todos</option>
                <option value="folders">Somente pastas</option>
                <option value="documents">Documentos / Texto / PDF</option>
                <option value="images">Imagens</option>
                <option value="videos">Vídeos</option>
                <option value="audio">Áudio</option>
                <option value="archives">Compactados / Backups</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-[#6B6B68]">Escopo:</span>
              <select
                aria-label="Escopo da busca"
                value={searchScope}
                onChange={(e) => setSearchScope(e.target.value as 'folder' | 'all')}
                className="rounded-lg border border-black/[0.1] bg-[#F7F7F3] px-2 py-1 text-[#171717] focus:border-[#557044] focus:outline-none"
              >
                <option value="all">Toda a unidade ({driveLetter}:)</option>
                <option value="folder">Pasta atual e subpastas</option>
              </select>
            </div>

            {isSearchActive && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setDatePreset('all');
                  setDateFrom('');
                  setDateTo('');
                  setTypeFilter('all');
                }}
                className="ml-auto rounded-lg border border-black/[0.1] bg-[#F7F7F3] px-2.5 py-1 font-medium text-[#171717] hover:bg-[#EFEFEA]"
              >
                Limpar filtros
              </button>
            )}
          </div>
        )}

        {/* 3. Command Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.08] bg-white px-3 py-2 sm:px-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowMobileTree((v) => !v)}
              aria-label="Mostrar árvore de pastas"
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[12px] font-medium md:hidden ${
                showMobileTree
                  ? 'border-[#171717] bg-[#171717] text-white'
                  : 'border-black/[0.08] bg-[#F7F7F3] text-[#171717]'
              }`}
            >
              <Folder className="h-3.5 w-3.5 text-[#B98B38]" />
              <span>Pastas</span>
            </button>

            <button
              type="button"
              onClick={() => setShowNewFolder((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] bg-[#F7F7F3] px-3 py-1.5 text-[12.5px] font-medium text-[#171717] hover:bg-[#EFEFEA]"
            >
              <FolderPlus className="h-3.5 w-3.5 text-[#B98B38]" />
              <span>Nova pasta</span>
            </button>

            <input
              ref={uploadInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  void handleUploadFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />
            <button
              type="button"
              disabled={uploadState !== null}
              onClick={() => uploadInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#171717] px-3 py-1.5 text-[12.5px] font-semibold text-white hover:bg-[#2E2E2B] disabled:opacity-60"
            >
              <Upload className="h-3.5 w-3.5 text-[#E3F16D]" />
              <span>{uploadState ? `Enviando ${uploadState.info.progressPct}%` : 'Enviar arquivo'}</span>
            </button>

            <span className="mx-1 hidden h-5 w-px bg-black/[0.08] sm:inline-block" />

            {selectedFolderObj && (
              <button
                type="button"
                onClick={() => navigateTo(selectedFolderObj.path)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#557044]/30 bg-[#EEF3EA] px-2.5 py-1.5 text-[12px] font-semibold text-[#3F5831] hover:bg-[#E1EBD9]"
              >
                <FolderOpen className="h-3.5 w-3.5 text-[#557044]" />
                <span>Abrir</span>
              </button>
            )}

            {selectedFileObj && (
              <button
                type="button"
                onClick={() => setPreviewFile(selectedFileObj)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] bg-[#F7F7F3] px-2.5 py-1.5 text-[12px] font-medium text-[#171717] hover:bg-[#EFEFEA]"
              >
                <Eye className="h-3.5 w-3.5 text-[#557044]" />
                <span>Pré-visualizar</span>
              </button>
            )}

            <button
              type="button"
              disabled={selectedPaths.length === 0}
              onClick={() => {
                setMoveDestFolder(currentPath);
                setMoveModalPaths(selectedPaths);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] bg-[#F7F7F3] px-2.5 py-1.5 text-[12px] font-medium text-[#171717] hover:bg-[#EFEFEA] disabled:opacity-35"
            >
              <FolderInput className="h-3.5 w-3.5" />
              <span>Mover para</span>
            </button>

            <button
              type="button"
              disabled={selectedPaths.length !== 1}
              onClick={() => {
                const target = selectedPaths[0];
                if (target) {
                  setRenamingPath(target);
                  setRenameTarget(getBaseName(target));
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-black/[0.08] bg-[#F7F7F3] px-2.5 py-1.5 text-[12px] font-medium text-[#171717] hover:bg-[#EFEFEA] disabled:opacity-35"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Renomear</span>
            </button>

            <button
              type="button"
              disabled={selectedPaths.length === 0}
              onClick={() => setDeleteConfirmPaths(selectedPaths)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#C46A52]/25 bg-[#FDF1ED] px-2.5 py-1.5 text-[12px] font-medium text-[#9A422B] hover:bg-[#FAE2DA] disabled:opacity-35"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Excluir</span>
            </button>
          </div>

          {/* Sort, View Mode & Details Toggle */}
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 rounded-xl border border-black/[0.08] bg-[#F7F7F3] px-2 py-1 text-[12px]">
              <ArrowUpDown className="h-3.5 w-3.5 text-[#6B6B68]" />
              <select
                aria-label="Ordenar por"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortField)}
                className="bg-transparent font-medium text-[#171717] focus:outline-none"
              >
                <option value="name">Nome</option>
                <option value="date">Data</option>
                <option value="size">Tamanho</option>
                <option value="type">Tipo</option>
              </select>
              <button
                type="button"
                onClick={() => setSortAsc((v) => !v)}
                aria-label="Inverter ordenação"
                className="rounded px-1 font-semibold text-[#171717] hover:bg-black/[0.05]"
              >
                {sortAsc ? '↑' : '↓'}
              </button>
            </div>

            <div className="inline-flex rounded-xl border border-black/[0.08] bg-[#F7F7F3] p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="Visualizar ícones grandes"
                title="Ícones grandes"
                className={`rounded-lg p-1.5 ${
                  viewMode === 'grid'
                    ? 'bg-[#171717] text-white'
                    : 'text-[#6B6B68] hover:text-[#171717]'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('details')}
                aria-label="Visualizar detalhes"
                title="Lista com detalhes"
                className={`rounded-lg p-1.5 ${
                  viewMode === 'details'
                    ? 'bg-[#171717] text-white'
                    : 'text-[#6B6B68] hover:text-[#171717]'
                }`}
              >
                <ListIcon className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowDetailsPane((v) => !v)}
              aria-label="Alternar painel de detalhes"
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[12px] font-medium ${
                showDetailsPane
                  ? 'border-[#171717] bg-[#171717] text-white'
                  : 'border-black/[0.08] bg-[#F7F7F3] text-[#6B6B68]'
              }`}
            >
              <PanelRight className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Detalhes</span>
            </button>
          </div>
        </div>

        {/* Inline New Folder Bar */}
        {showNewFolder && (
          <form
            onSubmit={handleCreateFolder}
            className="flex flex-wrap items-center gap-3 border-b border-black/[0.08] bg-[#FCFCFA] px-4 py-2.5"
          >
            <label htmlFor="new-folder-input" className="text-[12.5px] text-[#6B6B68]">
              Nova pasta em <span className="font-mono font-medium text-[#171717]">{currentPath}</span>:
            </label>
            <input
              id="new-folder-input"
              type="text"
              autoFocus
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Ex.: Documentos-2026"
              className="min-w-[200px] flex-1 rounded-xl border border-black/[0.1] bg-white px-3 py-1.5 text-[13px] text-[#171717] focus:border-[#557044] focus:outline-none"
            />
            <label className="flex cursor-pointer items-center gap-2 text-[12px] text-[#3F3F3C]">
              <input
                type="checkbox"
                checked={createDedicatedChannel}
                onChange={(e) => setCreateDedicatedChannel(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#557044]"
              />
              <span>Criar canal privado separado no Telegram para esta pasta</span>
            </label>
            <button
              type="submit"
              disabled={creatingFolder}
              className="rounded-xl bg-[#171717] px-3.5 py-1.5 text-[12.5px] font-semibold text-white hover:bg-[#2E2E2B] disabled:opacity-50"
            >
              {creatingFolder ? 'Criando...' : 'Criar'}
            </button>
            <button
              type="button"
              disabled={creatingFolder}
              onClick={() => setShowNewFolder(false)}
              className="rounded-xl border border-black/[0.1] bg-white px-3 py-1.5 text-[12px] text-[#6B6B68] disabled:opacity-50"
            >
              Cancelar
            </button>
          </form>
        )}

        {/* Inline Rename Bar */}
        {renamingPath && (
          <form
            onSubmit={handleRenameSubmit}
            className="flex items-center gap-2 border-b border-black/[0.08] bg-[#FCFCFA] px-4 py-2.5"
          >
            <label htmlFor="rename-input" className="text-[12.5px] text-[#6B6B68]">
              Novo nome para {getBaseName(renamingPath)}:
            </label>
            <input
              id="rename-input"
              type="text"
              autoFocus
              value={renameTarget}
              onChange={(e) => setRenameTarget(e.target.value)}
              className="flex-1 rounded-xl border border-black/[0.1] bg-white px-3 py-1.5 text-[13px] text-[#171717] focus:border-[#557044] focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-xl bg-[#171717] px-3.5 py-1.5 text-[12.5px] font-semibold text-white"
            >
              Salvar
            </button>
            <button
              type="button"
              onClick={() => setRenamingPath(null)}
              className="rounded-xl border border-black/[0.1] bg-white px-3 py-1.5 text-[12.5px] text-[#6B6B68]"
            >
              Cancelar
            </button>
          </form>
        )}

        {uploadState && (
          <div
            role="status"
            aria-label="Progresso do envio"
            className="border-b border-black/[0.08] bg-white px-4 py-2.5"
          >
            <div className="flex items-center justify-between gap-3 text-[12px]">
              <span className="truncate font-semibold text-[#171717]">
                {uploadState.totalFiles > 1
                  ? `[${uploadState.fileIndex}/${uploadState.totalFiles}] `
                  : ''}
                {uploadState.fileName}{' '}
                <span className="font-normal text-[#6B6B68]">
                  ·{' '}
                  {uploadState.info.phase === 'browser'
                    ? uploadState.info.totalSlices && uploadState.info.totalSlices > 1
                      ? `enviando parte ${uploadState.info.currentSlice ?? 1}/${uploadState.info.totalSlices}`
                      : 'enviando para o servidor'
                    : uploadState.info.phase === 'telegram'
                      ? 'enviando para o Telegram (partes automáticas)'
                      : 'finalizando registro'}
                </span>
              </span>
              <span className="shrink-0 tabular-nums text-[#3F3F3C]">
                {formatSize(uploadState.info.uploadedBytes)} / {formatSize(uploadState.info.totalBytes)} ({uploadState.info.progressPct}%)
              </span>
            </div>
            <div className="mt-1.5 h-[4px] w-full overflow-hidden rounded-full bg-black/[0.08]">
              <div
                className="h-full rounded-full bg-[#557044] transition-all duration-200"
                style={{ width: `${Math.max(2, uploadState.info.progressPct)}%` }}
              />
            </div>
          </div>
        )}

        {downloadState && (
          <div
            role="status"
            aria-label="Progresso do download"
            className="border-b border-black/[0.08] bg-white px-4 py-2.5"
          >
            <div className="flex items-center justify-between gap-3 text-[12px]">
              <span className="truncate font-semibold text-[#171717]">
                {downloadState.fileName}{' '}
                <span className="font-normal text-[#6B6B68]">
                  ·{' '}
                  {downloadState.info.totalParts && downloadState.info.totalParts > 1
                    ? `baixando parte ${downloadState.info.currentPart ?? 1}/${downloadState.info.totalParts}`
                    : 'baixando arquivo'}
                </span>
              </span>
              <span className="shrink-0 tabular-nums text-[#3F3F3C]">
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

        {error && (
          <div className="border-b border-[#C46A52]/30 bg-[#FDF1ED] px-4 py-2 text-[12.5px] text-[#9A422B]">
            {error}
          </div>
        )}

        {/* 4. 3-Pane Explorer Body */}
        <div className="relative flex min-h-0 flex-1">
          {showMobileTree && (
            <div
              onClick={() => setShowMobileTree(false)}
              className="fixed inset-0 z-[55] bg-black/35 md:hidden"
              aria-hidden="true"
            />
          )}
          <aside
            aria-label="Árvore de pastas"
            className={`${
              showMobileTree
                ? 'fixed inset-y-0 left-0 z-[60] block w-[260px] shadow-2xl'
                : 'hidden md:block md:w-[225px]'
            } shrink-0 overflow-y-auto border-r border-black/[0.08] bg-[#FCFCFA] p-2.5`}
          >
            {showMobileTree && (
              <div className="mb-2 flex items-center justify-between border-b border-black/[0.08] pb-2 md:hidden">
                <span className="px-2 text-[12px] font-semibold text-[#171717]">Pastas</span>
                <button
                  type="button"
                  onClick={() => setShowMobileTree(false)}
                  aria-label="Fechar árvore de pastas"
                  className="rounded-md p-1 text-[#6B6B68] hover:text-[#171717]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
            <div className="mb-3">
              <div className="px-2 py-1 text-[11px] font-semibold text-[#8E8E89]">
                Acesso rápido
              </div>
              <button
                type="button"
                onClick={() => navigateTo('/')}
                className={`mt-0.5 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] ${
                  currentPath === '/' && !isSearchActive
                    ? 'bg-[#EEF3EA] font-semibold text-[#171717]'
                    : 'text-[#6B6B68] hover:bg-[#F7F7F3] hover:text-[#171717]'
                }`}
              >
                <HardDrive className="h-3.5 w-3.5 shrink-0 text-[#557044]" />
                <span className="truncate">Central Nube ({driveLetter}:)</span>
              </button>
              {rootQuickFolders.map((rf) => (
                <button
                  key={`quick-${rf.path}`}
                  type="button"
                  onClick={() => navigateTo(rf.path)}
                  className={`mt-0.5 flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[12.5px] ${
                    currentPath === rf.path && !isSearchActive
                      ? 'bg-[#EEF3EA] font-semibold text-[#171717]'
                      : 'text-[#6B6B68] hover:bg-[#F7F7F3] hover:text-[#171717]'
                  }`}
                >
                  <Folder className="h-3.5 w-3.5 shrink-0 text-[#B98B38]" />
                  <span className="truncate">{getBaseName(rf.path)}</span>
                </button>
              ))}
            </div>

            <div className="border-t border-black/[0.08] pt-2.5">
              <div className="px-2 py-1 text-[11px] font-semibold text-[#8E8E89]">
                Pastas virtuais
              </div>
              <button
                type="button"
                onClick={() => navigateTo('/')}
                className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1 text-left text-[12.5px] font-medium text-[#171717] hover:bg-[#F7F7F3]"
              >
                <HardDrive className="h-3.5 w-3.5 text-[#557044]" />
                <span>Armazenamento ({driveLetter}:)</span>
              </button>
              <div className="mt-0.5 space-y-0.5">{renderTreeBranch('/', 0)}</div>
            </div>
          </aside>

          {/* Center Main View (Supports Drag & Drop Upload) */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setSelectedPaths([]);
              }
            }}
            className={`relative flex-1 overflow-y-auto p-4 transition-colors ${
              dragOver ? 'bg-[#EEF3EA]/70' : 'bg-[#EFEFEA]'
            }`}
          >
            {dragOver && (
              <div className="pointer-events-none absolute inset-3 z-10 flex items-center justify-center rounded-2xl border-2 border-dashed border-[#557044] bg-white/90">
                <p className="text-[14px] font-semibold text-[#171717]">
                  Solte os arquivos para enviar para {currentPath}
                </p>
              </div>
            )}

            {loading ? (
              <p className="p-4 text-[13px] text-[#6B6B68]">Carregando conteúdo...</p>
            ) : totalShownCount === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-black/[0.12] bg-white p-12 text-center">
                <WindowsFolderIcon hasContent={false} size={64} />
                <p className="mt-3 text-[14px] font-semibold text-[#171717]">
                  {isSearchActive
                    ? 'Nenhum item encontrado com os filtros atuais.'
                    : 'Esta pasta virtual está vazia.'}
                </p>
                <p className="mt-1 text-[12.5px] text-[#6B6B68]">
                  {isSearchActive
                    ? 'Tente outro termo de busca ou ajuste o intervalo de datas.'
                    : 'Arraste arquivos aqui, clique em "Enviar arquivo" ou crie uma subpasta.'}
                </p>
              </div>
            ) : viewMode === 'grid' ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {sortedFolders.map((folder) => {
                  const name = getBaseName(folder.path);
                  const isSelected = selectedPaths.includes(folder.path);
                  return (
                    <div
                      key={folder.path}
                      role="button"
                      tabIndex={0}
                      onClick={(e) => toggleSelect(folder.path, e.ctrlKey || e.metaKey)}
                      onDoubleClick={() => navigateTo(folder.path)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') navigateTo(folder.path);
                      }}
                      className={`group relative flex cursor-pointer flex-col items-center rounded-2xl border p-3 text-center transition-all select-none ${
                        isSelected
                          ? 'border-[#557044]/50 bg-[#EEF3EA] shadow-xs'
                          : 'border-black/[0.05] bg-white/75 hover:border-black/[0.12] hover:bg-white'
                      }`}
                    >
                      <WindowsFolderIcon
                        hasContent={true}
                        hasDedicatedChannel={Boolean(folder.linkedChannelId)}
                        size={74}
                      />
                      <span className="mt-2 line-clamp-2 w-full text-[12.5px] font-semibold text-[#171717]">
                        {name}
                      </span>
                      {isSearchActive && (
                        <span className="mt-0.5 truncate w-full text-[10.5px] text-[#6B6B68]">
                          {getParentFolder(folder.path)}
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigateTo(folder.path);
                        }}
                        className={`mt-1.5 rounded-lg border border-black/[0.1] bg-white px-2.5 py-0.5 text-[10.5px] font-medium text-[#171717] transition-opacity hover:bg-[#F7F7F3] ${
                          isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                        }`}
                      >
                        Abrir
                      </button>
                    </div>
                  );
                })}

                {sortedFiles.map((file) => {
                  const name = getBaseName(file.path);
                  const isSelected = selectedPaths.includes(file.path);
                  return (
                    <div
                      key={file.id}
                      role="button"
                      tabIndex={0}
                      onClick={(e) => toggleSelect(file.path, e.ctrlKey || e.metaKey)}
                      onDoubleClick={() => setPreviewFile(file)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') setPreviewFile(file);
                      }}
                      className={`group relative flex cursor-pointer flex-col items-center rounded-2xl border p-3 text-center transition-all select-none ${
                        isSelected
                          ? 'border-[#557044]/50 bg-[#EEF3EA] shadow-xs'
                          : 'border-black/[0.05] bg-white/75 hover:border-black/[0.12] hover:bg-white'
                      }`}
                    >
                      <ExplorerFilePreviewThumb
                        file={file}
                        name={name}
                        fallbackIcon={renderFileVisualIcon(file, 'h-8 w-8')}
                      />

                      <span className="mt-2 line-clamp-2 w-full text-[12.5px] font-medium text-[#171717]">
                        {name}
                      </span>
                      <span className="mt-0.5 text-[10.5px] tabular-nums text-[#6B6B68]">
                        {formatSize(file.size)} · {new Date(file.modifiedUtc).toLocaleDateString('pt-BR')}
                      </span>

                      <button
                        type="button"
                        aria-label={`Pré-visualizar ${name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setPreviewFile(file);
                        }}
                        className={`mt-1.5 inline-flex items-center gap-1 rounded-lg border border-black/[0.1] bg-white px-2.5 py-0.5 text-[10.5px] font-medium text-[#171717] transition-opacity hover:bg-[#F7F7F3] ${
                          isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                        }`}
                      >
                        <Eye className="h-3 w-3 text-[#557044]" />
                        Ver
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : (
              /* Details Table View */
              <div className="overflow-x-auto rounded-2xl border border-black/[0.08] bg-white">
                <table className="w-full text-left text-[12.5px]">
                  <thead className="border-b border-black/[0.08] bg-[#FCFCFA] text-[11px] font-semibold text-[#6B6B68]">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Nome</th>
                      <th className="px-3 py-2 font-semibold">Data de modificação</th>
                      <th className="px-3 py-2 font-semibold">Tipo</th>
                      <th className="px-3 py-2 font-semibold">Tamanho</th>
                      <th className="px-3 py-2 text-right font-semibold">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/[0.06]">
                    {sortedFolders.map((folder) => {
                      const name = getBaseName(folder.path);
                      const isSelected = selectedPaths.includes(folder.path);
                      return (
                        <tr
                          key={folder.path}
                          onClick={(e) => toggleSelect(folder.path, e.ctrlKey || e.metaKey)}
                          onDoubleClick={() => navigateTo(folder.path)}
                          className={`cursor-pointer ${
                            isSelected ? 'bg-[#EEF3EA]' : 'hover:bg-[#F7F7F3]'
                          }`}
                        >
                          <td className="px-3 py-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                navigateTo(folder.path);
                              }}
                              className="flex items-center gap-2 font-medium text-[#171717] hover:underline"
                            >
                              <Folder className="h-4 w-4 shrink-0 text-[#B98B38]" />
                              <span>{name}</span>
                              {folder.linkedChannelId && (
                                <span className="text-[10.5px] font-normal text-[#557044]">
                                  · Canal TG
                                </span>
                              )}
                            </button>
                          </td>
                          <td className="px-3 py-2 tabular-nums text-[#6B6B68]">{formatDatePt(folder.modifiedUtc)}</td>
                          <td className="px-3 py-2 text-[#6B6B68]">Pasta de arquivos</td>
                          <td className="px-3 py-2 tabular-nums text-[#6B6B68]">—</td>
                          <td className="px-3 py-2 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                aria-label={`Renomear pasta ${name}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setRenamingPath(folder.path);
                                  setRenameTarget(name);
                                }}
                                className="rounded p-1 text-[#6B6B68] hover:bg-black/[0.05] hover:text-[#171717]"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Excluir pasta ${name}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDeleteConfirmPaths([folder.path]);
                                }}
                                className="rounded p-1 text-[#6B6B68] hover:bg-[#FDF1ED] hover:text-[#C46A52]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}

                    {sortedFiles.map((file) => {
                      const name = getBaseName(file.path);
                      const isSelected = selectedPaths.includes(file.path);
                      return (
                        <tr
                          key={file.id}
                          onClick={(e) => toggleSelect(file.path, e.ctrlKey || e.metaKey)}
                          onDoubleClick={() => setPreviewFile(file)}
                          className={`cursor-pointer ${
                            isSelected ? 'bg-[#EEF3EA]' : 'hover:bg-[#F7F7F3]'
                          }`}
                        >
                          <td className="px-3 py-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPreviewFile(file);
                              }}
                              className="flex items-center gap-2 text-left font-medium text-[#171717] hover:underline"
                            >
                              {renderFileVisualIcon(file, 'h-4 w-4 shrink-0')}
                              <span className="truncate">{name}</span>
                            </button>
                          </td>
                          <td className="px-3 py-2 tabular-nums text-[#6B6B68]">{formatDatePt(file.modifiedUtc)}</td>
                          <td className="px-3 py-2 text-[#6B6B68]">{getFileTypeLabel(file)}</td>
                          <td className="px-3 py-2 tabular-nums text-[#6B6B68]">{formatSize(file.size)}</td>
                          <td className="px-3 py-2 text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                aria-label={`Pré-visualizar ${name}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPreviewFile(file);
                                }}
                                className="rounded p-1 text-[#6B6B68] hover:bg-black/[0.05] hover:text-[#171717]"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={downloadState !== null}
                                aria-label={`Baixar ${name}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleDownloadFile(file);
                                }}
                                className="rounded p-1 text-[#6B6B68] hover:bg-black/[0.05] hover:text-[#B98B38] disabled:opacity-40"
                              >
                                <Download className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Renomear ${name}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setRenamingPath(file.path);
                                  setRenameTarget(name);
                                }}
                                className="rounded p-1 text-[#6B6B68] hover:bg-black/[0.05] hover:text-[#171717]"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Excluir ${name}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDeleteConfirmPaths([file.path]);
                                }}
                                className="rounded p-1 text-[#6B6B68] hover:bg-[#FDF1ED] hover:text-[#C46A52]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Right Details Inspector Pane */}
          {showDetailsPane && (
            <aside
              aria-label="Detalhes do item"
              className="hidden w-[250px] shrink-0 overflow-y-auto border-l border-black/[0.08] bg-[#FCFCFA] p-4 lg:block"
            >
              {selectedFileObj ? (
                <div className="space-y-4">
                  <div className="flex flex-col items-center rounded-2xl border border-black/[0.08] bg-white p-4 text-center">
                    {renderFileVisualIcon(selectedFileObj, 'h-12 w-12')}
                    <p className="mt-2 break-all text-[13.5px] font-semibold text-[#171717]">
                      {getBaseName(selectedFileObj.path)}
                    </p>
                    <p className="mt-0.5 text-[11.5px] text-[#6B6B68]">
                      {getFileTypeLabel(selectedFileObj)}
                    </p>
                  </div>

                  <div className="space-y-2.5 text-[12px]">
                    <div>
                      <span className="block text-[#8E8E89]">Caminho</span>
                      <span className="break-all font-mono text-[#171717]">{selectedFileObj.path}</span>
                    </div>
                    <div>
                      <span className="block text-[#8E8E89]">Tamanho</span>
                      <span className="tabular-nums font-medium text-[#171717]">{formatSize(selectedFileObj.size)}</span>
                    </div>
                    <div>
                      <span className="block text-[#8E8E89]">Modificado em</span>
                      <span className="tabular-nums text-[#171717]">{formatDatePt(selectedFileObj.modifiedUtc)}</span>
                    </div>
                    <div>
                      <span className="block text-[#8E8E89]">Chunks / Canal</span>
                      <span className="tabular-nums text-[#171717]">
                        {selectedFileObj.chunks.length} chunk(s)
                        {selectedFileObj.chunks[0]?.channelId
                          ? ` · Canal #${selectedFileObj.chunks[0].channelId}`
                          : ''}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2 border-t border-black/[0.08] pt-3">
                    <button
                      type="button"
                      onClick={() => setPreviewFile(selectedFileObj)}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#171717] px-3 py-2 text-[12.5px] font-semibold text-white hover:bg-[#2E2E2B]"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Pré-visualizar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMoveDestFolder(getParentFolder(selectedFileObj.path));
                        setMoveModalPaths([selectedFileObj.path]);
                      }}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-black/[0.1] bg-white px-3 py-1.5 text-[12px] font-medium text-[#171717] hover:bg-[#F7F7F3]"
                    >
                      <FolderInput className="h-3.5 w-3.5" />
                      Mover para pasta...
                    </button>
                    <button
                      type="button"
                      disabled={downloadState !== null}
                      onClick={() => void handleDownloadFile(selectedFileObj)}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-black/[0.1] bg-white px-3 py-1.5 text-[12px] font-medium text-[#171717] hover:bg-[#F7F7F3] disabled:opacity-60"
                    >
                      <Download className="h-3.5 w-3.5 text-[#B98B38]" />
                      {downloadState && downloadState.fileName === getBaseName(selectedFileObj.path)
                        ? `Baixando ${downloadState.info.progressPct}%`
                        : 'Baixar arquivo'}
                    </button>
                  </div>
                </div>
              ) : selectedFolderObj || currentFolderMeta ? (
                (() => {
                  const targetFolder = selectedFolderObj || currentFolderMeta!;
                  return (
                    <div className="space-y-4">
                      <div className="flex flex-col items-center rounded-2xl border border-black/[0.08] bg-white p-4 text-center">
                        <WindowsFolderIcon
                          hasContent={true}
                          hasDedicatedChannel={Boolean(targetFolder.linkedChannelId)}
                          size={64}
                        />
                        <p className="mt-2 break-all text-[13.5px] font-semibold text-[#171717]">
                          {getBaseName(targetFolder.path)}
                        </p>
                        <p className="mt-0.5 text-[11.5px] text-[#6B6B68]">Pasta virtual</p>
                      </div>

                      <div className="space-y-2.5 text-[12px]">
                        <div>
                          <span className="block text-[#8E8E89]">Caminho</span>
                          <span className="break-all font-mono text-[#171717]">{targetFolder.path}</span>
                        </div>
                        <div>
                          <span className="block text-[#8E8E89]">Modificado em</span>
                          <span className="tabular-nums text-[#171717]">{formatDatePt(targetFolder.modifiedUtc)}</span>
                        </div>
                        <div>
                          <span className="block text-[#8E8E89]">Chat / Canal no Telegram</span>
                          <span className="tabular-nums text-[#171717]">
                            {targetFolder.linkedChannelId
                              ? `Canal dedicado (#${targetFolder.linkedChannelId})`
                              : 'Canal principal (Armazenamento)'}
                          </span>
                        </div>
                      </div>

                      {targetFolder.path !== '/' && (
                        <div className="space-y-2 border-t border-black/[0.08] pt-3">
                          {selectedFolderObj && (
                            <button
                              type="button"
                              onClick={() => navigateTo(selectedFolderObj.path)}
                              className="w-full rounded-xl bg-[#171717] px-3 py-2 text-[12.5px] font-semibold text-white hover:bg-[#2E2E2B]"
                            >
                              Abrir pasta
                            </button>
                          )}
                          {!targetFolder.linkedChannelId && (
                            <button
                              type="button"
                              onClick={() => void handleLinkChannel(targetFolder.path)}
                              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-black/[0.1] bg-white px-3 py-2 text-[12px] font-medium text-[#171717] hover:bg-[#F7F7F3]"
                            >
                              <MessageSquarePlus className="h-3.5 w-3.5 text-[#557044]" />
                              Criar canal dedicado no Telegram
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()
              ) : (
                <div className="text-[12.5px] text-[#6B6B68]">
                  Selecione um arquivo ou pasta para ver os detalhes, data e canal do Telegram.
                </div>
              )}
            </aside>
          )}
        </div>

        {/* 5. Bottom Status Bar */}
        <div className="flex items-center justify-between border-t border-black/[0.08] bg-[#FCFCFA] px-4 py-1.5 text-[11.5px] tabular-nums text-[#6B6B68]">
          <span>
            {totalShownCount} {totalShownCount === 1 ? 'item' : 'itens'}
            {selectedPaths.length > 0 ? ` · ${selectedPaths.length} selecionado(s)` : ''}
          </span>
          <span className="hidden sm:inline">
            Dica: dê duplo clique na pasta para abrir ou selecione e clique em &quot;Mover para&quot; para organizar arquivos.
          </span>
        </div>
      </div>

      {/* Move to Folder Modal */}
      {moveModalPaths && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mover para pasta"
          className="fixed inset-0 z-[65] flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
        >
          <form
            onSubmit={handleMoveSubmit}
            className="w-full max-w-md rounded-2xl border border-black/[0.08] bg-[#EFEFEA] p-5 shadow-2xl"
          >
            <h3 className="text-[15px] font-semibold tracking-[-0.015em] text-[#171717]">
              Mover {moveModalPaths.length} {moveModalPaths.length === 1 ? 'item' : 'itens'}
            </h3>
            <p className="mt-1 text-[12.5px] text-[#6B6B68]">
              Escolha a pasta virtual de destino para organizar seus arquivos:
            </p>
            <div className="mt-3 max-h-60 space-y-1 overflow-y-auto rounded-xl border border-black/[0.08] bg-white p-2">
              {allFolders.map((f) => (
                <label
                  key={`dest-${f.path}`}
                  className={`flex cursor-pointer items-center gap-2 rounded-lg px-3 py-1.5 text-[13px] ${
                    moveDestFolder === f.path
                      ? 'bg-[#EEF3EA] font-semibold text-[#171717]'
                      : 'text-[#3F3F3C] hover:bg-[#F7F7F3]'
                  }`}
                >
                  <input
                    type="radio"
                    name="move-dest"
                    value={f.path}
                    checked={moveDestFolder === f.path}
                    onChange={() => setMoveDestFolder(f.path)}
                    className="accent-[#557044]"
                  />
                  <Folder className="h-4 w-4 text-[#B98B38]" />
                  <span className="truncate font-mono text-[12px]">{f.path}</span>
                </label>
              ))}
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMoveModalPaths(null)}
                className="rounded-xl border border-black/[0.1] bg-white px-4 py-1.5 text-[12.5px] font-medium text-[#171717]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#171717] px-4 py-1.5 text-[12.5px] font-semibold text-white hover:bg-[#2E2E2B]"
              >
                Mover aqui
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Modal */}
      {deleteConfirmPaths && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar exclusão"
          className="fixed inset-0 z-[65] flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
        >
          <div className="w-full max-w-md rounded-2xl border border-black/[0.08] bg-[#EFEFEA] p-5 shadow-2xl">
            <h3 className="text-[15.5px] font-semibold tracking-[-0.015em] text-[#171717]">
              Excluir {deleteConfirmPaths.length}{' '}
              {deleteConfirmPaths.length === 1 ? 'item' : 'itens'}
            </h3>
            <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#6B6B68]">
              Escolha se deseja apagar também as mensagens do canal no Telegram ou apenas mover para
              a Lixeira Segura (<strong className="font-semibold text-[#171717]">Sincronizar → Fora da unidade</strong>).
            </p>
            <div className="mt-3 max-h-28 space-y-1 overflow-y-auto rounded-xl border border-black/[0.08] bg-white p-2.5 font-mono text-[11.5px] text-[#171717]">
              {deleteConfirmPaths.map((p) => (
                <div key={p} className="truncate">
                  {p}
                </div>
              ))}
            </div>
            <div className="mt-4 flex flex-col gap-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDeleteItems(deleteConfirmPaths, true)}
                className="w-full rounded-xl bg-[#C46A52] px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#B15840] disabled:opacity-50"
              >
                {deleting ? 'Excluindo...' : 'Excluir da Nube e do Telegram'}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleDeleteItems(deleteConfirmPaths, false)}
                className="w-full rounded-xl border border-black/[0.1] bg-white px-4 py-2 text-[12.5px] font-medium text-[#171717] transition-colors hover:bg-[#F7F7F3] disabled:opacity-50"
              >
                Mover para Lixeira (manter no Telegram)
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteConfirmPaths(null)}
                className="w-full rounded-xl px-4 py-1.5 text-[12.5px] text-[#6B6B68] hover:text-[#171717] disabled:opacity-50"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {previewFile && (
        <FilePreviewModal
          virtualPath={previewFile.path}
          initialFile={previewFile}
          onClose={() => setPreviewFile(null)}
        />
      )}
    </div>
  );
}
