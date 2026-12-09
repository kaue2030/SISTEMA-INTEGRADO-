import { Check, Copy, Megaphone, Plus, Save, Trash2 } from 'lucide-react';
import { FormEvent, useState } from 'react';
import type { BrandVoice } from '../../core/promptVaultTypes';

interface VoicesViewProps {
  voices: BrandVoice[];
  onCreateVoice: (payload: {
    name: string;
    summary: string;
    audience: string;
    systemInstruction: string;
    doRules: string[];
    dontRules: string[];
  }) => Promise<BrandVoice>;
  onUpdateVoice: (
    id: string,
    patch: {
      name: string;
      summary: string;
      audience: string;
      systemInstruction: string;
      doRules: string[];
      dontRules: string[];
    }
  ) => Promise<void>;
  onDeleteVoice: (id: string) => Promise<void>;
}

export function VoicesView({
  voices,
  onCreateVoice,
  onUpdateVoice,
  onDeleteVoice,
}: VoicesViewProps) {
  const [selectedId, setSelectedId] = useState<string | 'new'>(voices[0]?.id ?? 'new');
  const activeVoice = selectedId === 'new' ? null : voices.find((v) => v.id === selectedId) ?? null;

  const [name, setName] = useState(activeVoice?.name ?? '');
  const [summary, setSummary] = useState(activeVoice?.summary ?? '');
  const [audience, setAudience] = useState(activeVoice?.audience ?? '');
  const [systemInstruction, setSystemInstruction] = useState(
    activeVoice?.systemInstruction ?? ''
  );
  const [doRulesText, setDoRulesText] = useState(activeVoice?.doRules.join('\n') ?? '');
  const [dontRulesText, setDontRulesText] = useState(activeVoice?.dontRules.join('\n') ?? '');
  const [saving, setSaving] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadVoiceIntoForm = (voice: BrandVoice | null, targetId: string | 'new') => {
    setSelectedId(targetId);
    setError(null);
    setConfirmDeleteId(null);
    setName(voice?.name ?? '');
    setSummary(voice?.summary ?? '');
    setAudience(voice?.audience ?? '');
    setSystemInstruction(voice?.systemInstruction ?? '');
    setDoRulesText(voice?.doRules.join('\n') ?? '');
    setDontRulesText(voice?.dontRules.join('\n') ?? '');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('El nombre de la voz o contexto es obligatorio.');
      return;
    }
    const doRules = doRulesText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    const dontRules = dontRulesText
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    setSaving(true);
    try {
      if (selectedId === 'new') {
        const created = await onCreateVoice({
          name: name.trim(),
          summary: summary.trim(),
          audience: audience.trim(),
          systemInstruction: systemInstruction.trim(),
          doRules,
          dontRules,
        });
        loadVoiceIntoForm(created, created.id);
      } else {
        await onUpdateVoice(selectedId, {
          name: name.trim(),
          summary: summary.trim(),
          audience: audience.trim(),
          systemInstruction: systemInstruction.trim(),
          doRules,
          dontRules,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la voz.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyVoice = async (v: BrandVoice) => {
    const text = [
      `[${v.name}]`,
      v.systemInstruction,
      v.doRules.length ? `Reglas: ${v.doRules.join(' · ')}` : '',
      v.dontRules.length ? `Evitar: ${v.dontRules.join(' · ')}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback ignored
    }
    setCopiedId(v.id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="space-y-3">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] px-5 py-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <h1 className="text-[17px] font-semibold tracking-[-0.02em] text-[#08080A]">
          Voces y Contextos del Sistema
        </h1>

        <button
          type="button"
          onClick={() => loadVoiceIntoForm(null, 'new')}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#000000] px-3.5 py-2 text-[12.5px] font-semibold text-white whitespace-nowrap hover:bg-[#1A1A1E]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Nueva voz</span>
        </button>
      </header>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Voices List */}
        <div className="space-y-3 rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)] lg:col-span-4">
          <p className="text-[12.5px] text-[#52525A]">
            Define estilos, roles o instrucciones de sistema reutilizables para anexar a cualquier prompt.
          </p>
          <div className="space-y-2">
            {voices.map((v) => {
              const active = selectedId === v.id;
              return (
                <div
                  key={v.id}
                  className={`rounded-xl border p-3.5 transition-colors ${
                    active
                      ? 'border-[#08080A] bg-[#000000] text-white'
                      : 'border-[#E6E6EC] bg-[#FAFAFC] text-[#08080A] hover:border-[#000000]/30 hover:bg-[#FFFFFF]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => loadVoiceIntoForm(v, v.id)}
                      className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                    >
                      <Megaphone className={`mt-0.5 h-4 w-4 shrink-0 ${active ? 'text-white' : 'text-[#8C8C96]'}`} />
                      <div className="min-w-0">
                        <div className={`truncate text-[14px] font-semibold ${active ? 'text-white' : 'text-[#08080A]'}`}>
                          {v.name}
                        </div>
                        <p className={`mt-0.5 line-clamp-2 text-[12.5px] ${active ? 'text-[#A1A1AA]' : 'text-[#52525A]'}`}>
                          {v.summary || 'Sin resumen'}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyVoice(v)}
                      aria-label={`Copiar contexto '${v.name}'`}
                      className={`rounded-lg p-1.5 transition-colors ${
                        active
                          ? 'text-[#A1A1AA] hover:bg-white/10 hover:text-white'
                          : 'text-[#52525A] hover:bg-[#E9E9E9] hover:text-[#08080A]'
                      }`}
                    >
                      {copiedId === v.id ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Voice Editor */}
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)] lg:col-span-8"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-semibold text-[#08080A]">
              {selectedId === 'new' ? 'Crear nueva voz o contexto' : `Editar: ${activeVoice?.name}`}
            </h2>

            {selectedId !== 'new' && activeVoice && (
              confirmDeleteId === activeVoice.id ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await onDeleteVoice(activeVoice.id);
                      const remaining = voices.filter((v) => v.id !== activeVoice.id);
                      loadVoiceIntoForm(remaining[0] ?? null, remaining[0]?.id ?? 'new');
                    }}
                    className="rounded-xl bg-[#000000] px-3 py-1.5 text-[12.5px] font-medium text-white hover:bg-[#1A1A1E]"
                  >
                    Confirmar eliminación
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-2.5 py-1.5 text-[12.5px] text-[#08080A] hover:bg-[#E9E9E9]"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(activeVoice.id)}
                  className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-[12.5px] font-medium text-[#52525A] hover:bg-[#E9E9E9] hover:text-[#08080A]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Eliminar</span>
                </button>
              )
            )}
          </div>

          {error && (
            <div className="rounded-xl border border-[#08080A] bg-[#FAFAFC] px-3.5 py-2.5 text-[13px] font-medium text-[#08080A]">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="voice-name" className="block text-[12px] font-medium text-[#52525A]">
                Nombre
              </label>
              <input
                id="voice-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Editor Técnico Senior"
                className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13.5px] font-medium text-[#08080A] placeholder-[#8C8C96] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="voice-audience" className="block text-[12px] font-medium text-[#52525A]">
                Audiencia objetivo
              </label>
              <input
                id="voice-audience"
                type="text"
                value={audience}
                onChange={(e) => setAudience(e.target.value)}
                placeholder="Desarrolladores, clientes B2B..."
                className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13.5px] text-[#08080A] placeholder-[#8C8C96] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="voice-summary" className="block text-[12px] font-medium text-[#52525A]">
              Resumen corto
            </label>
            <input
              id="voice-summary"
              type="text"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Descripción breve del tono y propósito..."
              className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13.5px] text-[#08080A] placeholder-[#8C8C96] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="voice-sys" className="block text-[12px] font-medium text-[#52525A]">
              Instrucción de sistema (System Prompt)
            </label>
            <textarea
              id="voice-sys"
              rows={5}
              value={systemInstruction}
              onChange={(e) => setSystemInstruction(e.target.value)}
              placeholder="Actúa como... Prioriza..."
              className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3.5 py-2.5 font-mono text-[13px] leading-[1.6] text-[#08080A] placeholder-[#8C8C96] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="voice-do" className="block text-[12px] font-medium text-[#52525A]">
                Qué hacer (una regla por línea)
              </label>
              <textarea
                id="voice-do"
                rows={4}
                value={doRulesText}
                onChange={(e) => setDoRulesText(e.target.value)}
                placeholder="Usar ejemplos concretos&#10;Ir directo al punto"
                className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13px] text-[#08080A] placeholder-[#8C8C96] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="voice-dont" className="block text-[12px] font-medium text-[#52525A]">
                Qué evitar (una regla por línea)
              </label>
              <textarea
                id="voice-dont"
                rows={4}
                value={dontRulesText}
                onChange={(e) => setDontRulesText(e.target.value)}
                placeholder="Evitar relleno introductorio&#10;No usar jerga vacía"
                className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13px] text-[#08080A] placeholder-[#8C8C96] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
              />
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#000000] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#1A1A1E] disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              <span>{saving ? 'Guardando...' : 'Guardar voz'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
