import {
  Check,
  Copy,
  CopyPlus,
  ExternalLink,
  Link2,
  Plus,
  Save,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { FormEvent, useEffect, useMemo, useState } from 'react';
import { compilePromptTemplate, extractPromptVariables } from '../../core/promptParser';
import type {
  BrandVoice,
  ItemKind,
  PromptItem,
  PromptWorkspace,
  ReferenceLink,
  TargetModel,
  WorkspaceColumn,
} from '../../core/promptVaultTypes';

interface PromptEditorModalProps {
  mode: 'create' | 'edit';
  initialItem?: PromptItem;
  defaultWorkspaceId: string;
  defaultColumnId: string;
  defaultKind?: ItemKind;
  workspaces: PromptWorkspace[];
  columns: WorkspaceColumn[];
  voices: BrandVoice[];
  onClose: () => void;
  onSave: (payload: {
    id?: string;
    workspaceId: string;
    columnId: string;
    kind: ItemKind;
    title: string;
    content: string;
    systemNotes: string;
    negativePrompt: string;
    tag: string;
    targetModel: TargetModel;
    voiceId: string | null;
    links: ReferenceLink[];
    isFavorite: boolean;
  }) => Promise<void>;
  onDuplicate?: (id: string) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
  onCopiedUsage?: (id: string) => Promise<void>;
}

export function PromptEditorModal({
  mode,
  initialItem,
  defaultWorkspaceId,
  defaultColumnId,
  defaultKind = 'prompt',
  workspaces,
  columns,
  voices,
  onClose,
  onSave,
  onDuplicate,
  onDelete,
  onCopiedUsage,
}: PromptEditorModalProps) {
  const [title, setTitle] = useState(initialItem?.title ?? '');
  const [kind, setKind] = useState<ItemKind>(initialItem?.kind ?? defaultKind);
  const [workspaceId, setWorkspaceId] = useState(
    initialItem?.workspaceId ?? defaultWorkspaceId
  );
  const [columnId, setColumnId] = useState(initialItem?.columnId ?? defaultColumnId);
  const [targetModel, setTargetModel] = useState<TargetModel>(
    initialItem?.targetModel ?? 'General'
  );
  const [voiceId, setVoiceId] = useState<string>(initialItem?.voiceId ?? '');
  const [tag, setTag] = useState(initialItem?.tag ?? '');
  const [content, setContent] = useState(initialItem?.content ?? '');
  const [systemNotes, setSystemNotes] = useState(initialItem?.systemNotes ?? '');
  const [negativePrompt, setNegativePrompt] = useState(
    initialItem?.negativePrompt ?? ''
  );
  const [links, setLinks] = useState<ReferenceLink[]>(initialItem?.links ?? []);
  const [isFavorite, setIsFavorite] = useState(initialItem?.isFavorite ?? false);

  const [newLinkLabel, setNewLinkLabel] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');
  const [varValues, setVarValues] = useState<Record<string, string>>({});
  const [includeVoiceInCopy, setIncludeVoiceInCopy] = useState(true);
  const [copiedCompiled, setCopiedCompiled] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const availableColumns = useMemo(
    () =>
      columns
        .filter((c) => c.workspaceId === workspaceId)
        .sort((a, b) => a.position - b.position),
    [columns, workspaceId]
  );

  useEffect(() => {
    if (!availableColumns.some((c) => c.id === columnId) && availableColumns[0]) {
      setColumnId(availableColumns[0].id);
    }
  }, [availableColumns, columnId]);

  const detectedVars = useMemo(() => extractPromptVariables(content), [content]);
  const selectedVoice = useMemo(
    () => voices.find((v) => v.id === voiceId) ?? null,
    [voices, voiceId]
  );

  const compiledText = useMemo(
    () =>
      compilePromptTemplate(
        content,
        varValues,
        selectedVoice,
        includeVoiceInCopy && Boolean(selectedVoice)
      ),
    [content, varValues, selectedVoice, includeVoiceInCopy]
  );

  const handleAddLink = () => {
    const cleanUrl = newLinkUrl.trim();
    if (!cleanUrl) return;
    const safeUrl = /^https?:\/\//i.test(cleanUrl) ? cleanUrl : `https://${cleanUrl}`;
    const label = newLinkLabel.trim() || safeUrl;
    setLinks((prev) => [
      ...prev,
      { id: `lnk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, label, url: safeUrl },
    ]);
    setNewLinkLabel('');
    setNewLinkUrl('');
  };

  const handleCopyCompiled = async () => {
    const textToCopy = compiledText.trim() || content;
    try {
      await navigator.clipboard.writeText(textToCopy);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = textToCopy;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedCompiled(true);
    setTimeout(() => setCopiedCompiled(false), 1800);
    if (initialItem?.id && onCopiedUsage) {
      await onCopiedUsage(initialItem.id);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!title.trim()) {
      setError('El título es obligatorio.');
      return;
    }
    setSaving(true);
    try {
      await onSave({
        id: initialItem?.id,
        workspaceId,
        columnId,
        kind,
        title: title.trim(),
        content,
        systemNotes,
        negativePrompt,
        tag: tag.trim(),
        targetModel,
        voiceId: voiceId || null,
        links,
        isFavorite,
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
      aria-labelledby="prompt-editor-heading"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-[2px] sm:p-6"
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[#E6E6EC] bg-[#E9E9E9] text-[#08080A] shadow-2xl">
        {/* Top Modal Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#E6E6EC] bg-[#FFFFFF] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <h2
              id="prompt-editor-heading"
              className="text-[15px] font-semibold text-[#08080A]"
            >
              {mode === 'create' ? 'Nuevo elemento' : 'Editar elemento'}
            </h2>
            {initialItem && (
              <span className="text-[12px] tabular-nums text-[#8C8C96]">
                · Usado {initialItem.usageCount} {initialItem.usageCount === 1 ? 'vez' : 'veces'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsFavorite((f) => !f)}
              aria-label={isFavorite ? 'Quitar de favoritos' : 'Marcar como favorito'}
              aria-pressed={isFavorite}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[12.5px] font-medium transition-colors ${
                isFavorite
                  ? 'border-[#000000] bg-[#000000] text-white'
                  : 'border-[#E6E6EC] bg-[#FAFAFC] text-[#08080A] hover:bg-[#E9E9E9]'
              }`}
            >
              <Star className={`h-3.5 w-3.5 ${isFavorite ? 'fill-white text-white' : ''}`} />
              <span>Favorito</span>
            </button>

            {mode === 'edit' && initialItem && onDuplicate && (
              <button
                type="button"
                onClick={async () => {
                  await onDuplicate(initialItem.id);
                  onClose();
                }}
                aria-label="Duplicar elemento"
                title="Duplicar"
                className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] p-1.5 text-[#52525A] hover:bg-[#E9E9E9] hover:text-[#08080A]"
              >
                <CopyPlus className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar editor"
              className="rounded-xl p-1.5 text-[#52525A] hover:bg-[#E9E9E9] hover:text-[#08080A]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-12">
            {/* Left: Main Content */}
            <div className="space-y-4 bg-[#FFFFFF] p-5 lg:col-span-7 lg:border-r lg:border-[#E6E6EC]">
              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#08080A] bg-[#FAFAFC] px-3.5 py-2.5 text-[13px] font-medium text-[#08080A]"
                >
                  {error}
                </div>
              )}

              <div>
                <label htmlFor="item-title" className="block text-[12px] font-medium text-[#52525A]">
                  Título
                </label>
                <input
                  id="item-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej. Secuencia de bienvenida para nuevos usuarios"
                  className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3.5 py-2.5 text-[15px] font-semibold text-[#08080A] placeholder-[#8C8C96] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <div>
                  <label htmlFor="item-kind" className="block text-[12px] font-medium text-[#52525A]">
                    Tipo
                  </label>
                  <select
                    id="item-kind"
                    value={kind}
                    onChange={(e) => setKind(e.target.value as ItemKind)}
                    className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-2.5 py-2 text-[13px] text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
                  >
                    <option value="prompt">Prompt</option>
                    <option value="note">Nota</option>
                    <option value="snippet">Snippet</option>
                    <option value="resource">Recurso / Link</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="item-workspace" className="block text-[12px] font-medium text-[#52525A]">
                    Espacio
                  </label>
                  <select
                    id="item-workspace"
                    value={workspaceId}
                    onChange={(e) => setWorkspaceId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-2.5 py-2 text-[13px] text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
                  >
                    {workspaces.map((ws) => (
                      <option key={ws.id} value={ws.id}>
                        {ws.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="item-column" className="block text-[12px] font-medium text-[#52525A]">
                    Columna / Estado
                  </label>
                  <select
                    id="item-column"
                    value={columnId}
                    onChange={(e) => setColumnId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-2.5 py-2 text-[13px] text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
                  >
                    {availableColumns.map((col) => (
                      <option key={col.id} value={col.id}>
                        {col.title}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="item-model" className="block text-[12px] font-medium text-[#52525A]">
                    Modelo IA
                  </label>
                  <select
                    id="item-model"
                    value={targetModel}
                    onChange={(e) => setTargetModel(e.target.value as TargetModel)}
                    className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-2.5 py-2 text-[13px] text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
                  >
                    <option value="General">General</option>
                    <option value="Gemini">Gemini</option>
                    <option value="Claude">Claude</option>
                    <option value="GPT">GPT</option>
                    <option value="Midjourney">Midjourney</option>
                    <option value="Cursor">Cursor</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="item-voice" className="block text-[12px] font-medium text-[#52525A]">
                    Voz / Contexto
                  </label>
                  <select
                    id="item-voice"
                    value={voiceId}
                    onChange={(e) => setVoiceId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-2.5 py-2 text-[13px] text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
                  >
                    <option value="">Sin voz vinculada</option>
                    {voices.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="item-tag" className="block text-[12px] font-medium text-[#52525A]">
                    Etiqueta
                  </label>
                  <input
                    id="item-tag"
                    type="text"
                    value={tag}
                    onChange={(e) => setTag(e.target.value)}
                    placeholder="SEO, Código, Datos..."
                    className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-2.5 py-2 text-[13px] text-[#08080A] placeholder-[#8C8C96] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="item-content" className="block text-[12px] font-medium text-[#52525A]">
                    Contenido del prompt / nota / snippet
                  </label>
                  <span className="text-[11.5px] text-[#8C8C96]">
                    Usa <code className="font-mono font-semibold text-[#000000]">{'{{variable}}'}</code> para campos dinámicos
                  </span>
                </div>
                <textarea
                  id="item-content"
                  rows={8}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="- Puntos clave o contexto&#10;&#10;Escribe aquí tu prompt, plantilla o código..."
                  className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3.5 py-3 font-mono text-[13px] leading-[1.6] text-[#08080A] placeholder-[#8C8C96] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="item-notes" className="block text-[12px] font-medium text-[#52525A]">
                  Notas internas, instrucciones extra o ejemplo de salida
                </label>
                <textarea
                  id="item-notes"
                  rows={3}
                  value={systemNotes}
                  onChange={(e) => setSystemNotes(e.target.value)}
                  placeholder="Cuándo usarlo, qué revisar, ejemplos de respuesta esperada..."
                  className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3.5 py-2.5 text-[13px] leading-[1.5] text-[#08080A] placeholder-[#8C8C96] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
                />
              </div>

              {(targetModel === 'Midjourney' || negativePrompt.trim().length > 0) && (
                <div>
                  <label htmlFor="item-negative" className="block text-[12px] font-medium text-[#52525A]">
                    Negative Prompt (opcional)
                  </label>
                  <input
                    id="item-negative"
                    type="text"
                    value={negativePrompt}
                    onChange={(e) => setNegativePrompt(e.target.value)}
                    placeholder="watermark, blurry, oversaturated..."
                    className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 font-mono text-[12.5px] text-[#08080A] placeholder-[#8C8C96] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
                  />
                </div>
              )}

              {/* Reference Links */}
              <div className="rounded-2xl border border-[#E6E6EC] bg-[#FAFAFC] p-3.5">
                <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[#08080A]">
                  <Link2 className="h-3.5 w-3.5 text-[#000000]" />
                  <span>Enlaces y referencias adjuntas</span>
                </div>

                {links.length > 0 && (
                  <ul className="mt-2.5 space-y-1.5">
                    {links.map((lnk) => (
                      <li
                        key={lnk.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[#E6E6EC] bg-[#FFFFFF] px-2.5 py-1.5 text-[12.5px]"
                      >
                        <a
                          href={lnk.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex min-w-0 items-center gap-1.5 font-medium text-[#08080A] hover:underline"
                        >
                          <ExternalLink className="h-3 w-3 shrink-0 text-[#52525A]" />
                          <span className="truncate">{lnk.label}</span>
                        </a>
                        <button
                          type="button"
                          onClick={() =>
                            setLinks((prev) => prev.filter((item) => item.id !== lnk.id))
                          }
                          aria-label={`Quitar enlace ${lnk.label}`}
                          className="rounded p-1 text-[#52525A] hover:bg-[#E9E9E9] hover:text-[#08080A]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={newLinkLabel}
                    onChange={(e) => setNewLinkLabel(e.target.value)}
                    placeholder="Nombre (ej. Docs API)"
                    aria-label="Nombre del enlace"
                    className="flex-1 rounded-xl border border-[#E6E6EC] bg-[#FFFFFF] px-2.5 py-1.5 text-[12.5px] text-[#08080A] placeholder-[#8C8C96] focus:border-[#000000] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={newLinkUrl}
                    onChange={(e) => setNewLinkUrl(e.target.value)}
                    placeholder="https://..."
                    aria-label="URL del enlace"
                    className="flex-1 rounded-xl border border-[#E6E6EC] bg-[#FFFFFF] px-2.5 py-1.5 text-[12.5px] text-[#08080A] placeholder-[#8C8C96] focus:border-[#000000] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddLink}
                    className="inline-flex shrink-0 items-center justify-center gap-1 rounded-xl border border-[#E6E6EC] bg-[#FFFFFF] px-3 py-1.5 text-[12.5px] font-medium text-[#08080A] whitespace-nowrap hover:bg-[#E9E9E9]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Añadir</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Right: Variable Compiler & Live Copy */}
            <div className="flex flex-col justify-between bg-[#FAFAFC] p-5 lg:col-span-5">
              <div className="space-y-4">
                <div>
                  <h3 className="text-[13.5px] font-semibold text-[#08080A]">
                    Probar variables y copiar
                  </h3>
                  <p className="mt-0.5 text-[12px] text-[#8C8C96]">
                    Rellena los marcadores detectados para copiar el prompt listo para usar.
                  </p>
                </div>

                {detectedVars.length > 0 ? (
                  <div className="space-y-2.5 rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-3.5">
                    {detectedVars.map((varName) => (
                      <div key={varName}>
                        <label
                          htmlFor={`var-input-${varName}`}
                          className="block font-mono text-[11.5px] font-semibold text-[#000000]"
                        >
                          {`{{${varName}}}`}
                        </label>
                        <input
                          id={`var-input-${varName}`}
                          type="text"
                          value={varValues[varName] ?? ''}
                          onChange={(e) =>
                            setVarValues((prev) => ({
                              ...prev,
                              [varName]: e.target.value,
                            }))
                          }
                          placeholder={`Valor para ${varName}...`}
                          className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-2.5 py-1.5 text-[13px] text-[#08080A] placeholder-[#8C8C96] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
                        />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-dashed border-[#D4D4DA] bg-[#FFFFFF] px-3.5 py-3 text-[12.5px] text-[#8C8C96]">
                    No se detectaron variables {'{{...}}'}. Puedes añadirlas en el texto para reutilizar esta plantilla.
                  </div>
                )}

                {selectedVoice && (
                  <label className="flex cursor-pointer items-center justify-between gap-2 rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] px-3.5 py-2.5">
                    <span className="text-[12.5px] font-medium text-[#08080A]">
                      Incluir voz "{selectedVoice.name}" al copiar
                    </span>
                    <input
                      type="checkbox"
                      checked={includeVoiceInCopy}
                      onChange={(e) => setIncludeVoiceInCopy(e.target.checked)}
                      className="h-4 w-4 accent-[#000000]"
                    />
                  </label>
                )}

                <div>
                  <div className="mb-1.5 flex items-center justify-between text-[12px] font-medium text-[#8C8C96]">
                    <span>Vista previa compilada</span>
                    <span className="tabular-nums">{compiledText.length} caracteres</span>
                  </div>
                  <pre className="max-h-[260px] overflow-auto whitespace-pre-wrap rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-3.5 font-mono text-[12px] leading-[1.55] text-[#08080A]">
                    {compiledText || 'El contenido aparecerá aquí...'}
                  </pre>
                </div>
              </div>

              <div className="mt-4 border-t border-[#E6E6EC] pt-3">
                <button
                  type="button"
                  onClick={() => void handleCopyCompiled()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#000000] px-4 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-[#1A1A1E]"
                >
                  {copiedCompiled ? (
                    <>
                      <Check className="h-4 w-4" />
                      <span>Copiado al portapapeles</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" />
                      <span>Copiar prompt listo</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Modal Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E6E6EC] bg-[#FFFFFF] px-5 py-3">
            <div>
              {mode === 'edit' && initialItem && onDelete && (
                confirmDelete ? (
                  <div className="flex items-center gap-2">
                    <span className="text-[12.5px] font-medium text-[#08080A]">
                      ¿Eliminar definitivamente?
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        await onDelete(initialItem.id);
                        onClose();
                      }}
                      className="rounded-xl bg-[#000000] px-3 py-1.5 text-[12.5px] font-medium text-white hover:bg-[#1A1A1E]"
                    >
                      Sí, eliminar
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-2.5 py-1.5 text-[12.5px] text-[#08080A]"
                    >
                      Cancelar
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[13px] font-medium text-[#52525A] hover:bg-[#E9E9E9] hover:text-[#08080A]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Eliminar</span>
                  </button>
                )
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-4 py-2 text-[13px] font-medium text-[#08080A] hover:bg-[#E9E9E9]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#000000] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#1A1A1E] disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{saving ? 'Guardando...' : 'Guardar'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
