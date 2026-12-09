import { Check, Copy, Download, Upload, X } from 'lucide-react';
import { FormEvent, useState } from 'react';
import { buildWorkspaceMarkdownExport } from '../../core/promptParser';
import type {
  BrandVoice,
  PromptItem,
  PromptWorkspace,
  StatusTone,
  WorkspaceColumn,
} from '../../core/promptVaultTypes';
import { StatusGlyph } from './StatusGlyph';

interface WorkspaceFormModalProps {
  mode: 'create' | 'edit';
  initialWorkspace?: PromptWorkspace;
  voices: BrandVoice[];
  onClose: () => void;
  onSubmit: (payload: {
    name: string;
    description: string;
    defaultVoiceId: string | null;
  }) => Promise<void>;
}

export function WorkspaceFormModal({
  mode,
  initialWorkspace,
  voices,
  onClose,
  onSubmit,
}: WorkspaceFormModalProps) {
  const [name, setName] = useState(initialWorkspace?.name ?? '');
  const [description, setDescription] = useState(initialWorkspace?.description ?? '');
  const [defaultVoiceId, setDefaultVoiceId] = useState(
    initialWorkspace?.defaultVoiceId ?? ''
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('El nombre del espacio es obligatorio.');
      return;
    }
    setSaving(true);
    try {
      await onSubmit({
        name: name.trim(),
        description: description.trim(),
        defaultVoiceId: defaultVoiceId || null,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ws-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5 text-[#08080A] shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 id="ws-modal-title" className="text-[15.5px] font-semibold text-[#08080A]">
            {mode === 'create' ? 'Nuevo espacio de trabajo' : 'Editar espacio'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="rounded-lg p-1 text-[#52525A] hover:bg-[#FAFAFC] hover:text-[#08080A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {error && (
            <div className="rounded-xl border border-[#08080A] bg-[#FAFAFC] px-3 py-2 text-[12.5px] font-medium text-[#08080A]">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="ws-name" className="block text-[12px] font-medium text-[#52525A]">
              Nombre del espacio
            </label>
            <input
              id="ws-name"
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej. Automatizaciones n8n, Ventas, Social..."
              className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13.5px] text-[#08080A] placeholder-[#8C8C96] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="ws-desc" className="block text-[12px] font-medium text-[#52525A]">
              Descripción (opcional)
            </label>
            <input
              id="ws-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Qué tipo de prompts y notas guardas aquí"
              className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13.5px] text-[#08080A] placeholder-[#8C8C96] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="ws-voice" className="block text-[12px] font-medium text-[#52525A]">
              Voz de contexto predeterminada
            </label>
            <select
              id="ws-voice"
              value={defaultVoiceId}
              onChange={(e) => setDefaultVoiceId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13.5px] text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
            >
              <option value="">Sin voz predeterminada</option>
              {voices.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3.5 py-2 text-[13px] font-medium text-[#08080A] hover:bg-[#E9E9E9]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-[#000000] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#1A1A1E] disabled:opacity-50"
            >
              {saving ? 'Guardando...' : mode === 'create' ? 'Crear espacio' : 'Guardar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ColumnFormModalProps {
  onClose: () => void;
  onSubmit: (payload: { title: string; tone: StatusTone }) => Promise<void>;
}

export function ColumnFormModal({ onClose, onSubmit }: ColumnFormModalProps) {
  const [title, setTitle] = useState('');
  const [tone, setTone] = useState<StatusTone>('ideas');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const TONES: Array<{ id: StatusTone; label: string }> = [
    { id: 'ideas', label: 'Borrador / Ideas' },
    { id: 'research', label: 'En pruebas' },
    { id: 'outline', label: 'Esquema / Refinando' },
    { id: 'done', label: 'Listo / Producción' },
  ];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('El título de la columna es obligatorio.');
      return;
    }
    setSaving(true);
    try {
      await onSubmit({ title: title.trim(), tone });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al crear columna.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="col-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-sm rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5 text-[#08080A] shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 id="col-modal-title" className="text-[15.5px] font-semibold text-[#08080A]">
            Nueva columna
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="rounded-lg p-1 text-[#52525A] hover:bg-[#FAFAFC] hover:text-[#08080A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {error && (
            <div className="rounded-xl border border-[#08080A] bg-[#FAFAFC] px-3 py-2 text-[12.5px] font-medium text-[#08080A]">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="col-title" className="block text-[12px] font-medium text-[#52525A]">
              Nombre de la columna
            </label>
            <input
              id="col-title"
              type="text"
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Verificados, Archivado..."
              className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13.5px] text-[#08080A] placeholder-[#8C8C96] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
            />
          </div>

          <div>
            <div className="mb-1.5 text-[12px] font-medium text-[#52525A]">Icono de estado</div>
            <div className="grid grid-cols-2 gap-2">
              {TONES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTone(t.id)}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-[12.5px] font-medium ${
                    tone === t.id
                      ? 'border-[#000000] bg-[#E9E9E9] text-[#08080A]'
                      : 'border-[#E6E6EC] bg-[#FAFAFC] text-[#52525A] hover:text-[#08080A]'
                  }`}
                >
                  <StatusGlyph tone={t.id} size={15} />
                  <span className="truncate">{t.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3.5 py-2 text-[13px] font-medium text-[#08080A] hover:bg-[#E9E9E9]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-[#000000] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#1A1A1E]"
            >
              {saving ? 'Creando...' : 'Crear columna'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface ShareExportModalProps {
  workspace: PromptWorkspace;
  columns: WorkspaceColumn[];
  items: PromptItem[];
  voices: BrandVoice[];
  onClose: () => void;
  onImportItems: (
    items: Array<{ title: string; content: string; tag?: string }>
  ) => Promise<void>;
}

export function ShareExportModal({
  workspace,
  columns,
  items,
  voices,
  onClose,
  onImportItems,
}: ShareExportModalProps) {
  const [copiedMd, setCopiedMd] = useState(false);
  const [importJsonText, setImportJsonText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  const markdown = buildWorkspaceMarkdownExport(workspace, columns, items, voices);
  const wsItems = items.filter((i) => i.workspaceId === workspace.id);

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(markdown);
    } catch {
      // Fallback ignored
    }
    setCopiedMd(true);
    setTimeout(() => setCopiedMd(false), 1600);
  };

  const downloadFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setImportError(null);
    const raw = importJsonText.trim();
    if (!raw) {
      setImportError('Pega un JSON válido o texto para importar.');
      return;
    }
    setImporting(true);
    try {
      let parsedItems: Array<{ title: string; content: string; tag?: string }> = [];
      if (raw.startsWith('[') || raw.startsWith('{')) {
        const parsed = JSON.parse(raw);
        const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed.items) ? parsed.items : [parsed];
        parsedItems = list
          .filter((x: unknown): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
          .map((x: Record<string, unknown>) => ({
            title: String(x.title ?? 'Elemento importado'),
            content: String(x.content ?? ''),
            tag: x.tag ? String(x.tag) : '',
          }));
      } else {
        const firstLine = raw.split(/\r?\n/)[0].replace(/^#+\s*/, '').trim();
        parsedItems = [{ title: firstLine.slice(0, 80) || 'Prompt importado', content: raw }];
      }
      if (parsedItems.length === 0) {
        setImportError('No se encontraron elementos importables.');
        return;
      }
      await onImportItems(parsedItems);
      onClose();
    } catch {
      setImportError('Formato JSON inválido. Verifica la estructura.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-xl rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5 text-[#08080A] shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 id="share-modal-title" className="text-[15.5px] font-semibold text-[#08080A]">
            Compartir, exportar e importar · {workspace.name}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="rounded-lg p-1 text-[#52525A] hover:bg-[#FAFAFC] hover:text-[#08080A]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div className="rounded-2xl border border-[#E6E6EC] bg-[#FAFAFC] p-3.5">
            <div className="text-[13px] font-semibold text-[#08080A]">
              Exportar espacio ({wsItems.length} elementos)
            </div>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleCopyMarkdown()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E6EC] bg-[#FFFFFF] px-3 py-1.5 text-[12.5px] font-medium text-[#08080A] hover:bg-[#E9E9E9]"
              >
                {copiedMd ? <Check className="h-3.5 w-3.5 text-[#000000]" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedMd ? 'Markdown copiado' : 'Copiar Markdown'}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  downloadFile(
                    `${workspace.name.toLowerCase().replace(/\s+/g, '-')}.md`,
                    markdown,
                    'text/markdown;charset=utf-8'
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E6EC] bg-[#FFFFFF] px-3 py-1.5 text-[12.5px] font-medium text-[#08080A] hover:bg-[#E9E9E9]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Descargar .md</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  downloadFile(
                    `${workspace.name.toLowerCase().replace(/\s+/g, '-')}.json`,
                    JSON.stringify({ workspace, items: wsItems }, null, 2),
                    'application/json;charset=utf-8'
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E6EC] bg-[#FFFFFF] px-3 py-1.5 text-[12.5px] font-medium text-[#08080A] hover:bg-[#E9E9E9]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Respaldo .json</span>
              </button>
            </div>
          </div>

          <form onSubmit={handleImportSubmit} className="space-y-2.5">
            <label htmlFor="import-box" className="block text-[13px] font-semibold text-[#08080A]">
              Importar rápido (JSON o texto plano)
            </label>
            <textarea
              id="import-box"
              rows={4}
              value={importJsonText}
              onChange={(e) => setImportJsonText(e.target.value)}
              placeholder='Pega un texto para crear un prompt o un JSON [{"title": "...", "content": "..."}]'
              className="w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 font-mono text-[12px] text-[#08080A] placeholder-[#8C8C96] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
            />
            {importError && (
              <div className="text-[12.5px] font-medium text-[#08080A]">{importError}</div>
            )}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={importing}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#000000] px-3.5 py-2 text-[12.5px] font-semibold text-white hover:bg-[#1A1A1E] disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{importing ? 'Importando...' : 'Importar en este espacio'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
