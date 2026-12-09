import { useMemo, useState } from 'react';
import { ArrowRight, BookText, Download, Printer, Search } from 'lucide-react';
import {
  MANUAL_CHAPTERS,
  SYSTEM_OVERVIEW,
  type ManualTargetSection,
} from '../../data/systemManualData';
import { downloadSystemManualPdf } from '../../utils/systemManualPdf';
import { ManualChapterVisualPreview, VisualButtonReplica } from './ManualVisualMockups';

export default function SystemManualView({
  companyName,
  onNavigate,
}: {
  companyName: string;
  onNavigate: (section: ManualTargetSection) => void;
}) {
  const [selectedChapterId, setSelectedChapterId] = useState<string>('all');
  const [query, setQuery] = useState('');

  const filteredChapters = useMemo(() => {
    const q = query.trim().toLowerCase();
    return MANUAL_CHAPTERS.filter((ch) => {
      if (selectedChapterId !== 'all' && ch.id !== selectedChapterId) return false;
      if (!q) return true;
      const haystack = [
        ch.code,
        ch.title,
        ch.subtitle,
        ch.purpose,
        ...ch.keyRules,
        ...ch.steps.flatMap((s) => [s.title, s.action, s.result, ...s.uiButtons.map((b) => b.label)]),
        ...ch.technicalNotes.endpoints,
        ...ch.technicalNotes.tables,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [selectedChapterId, query]);

  const handleDownloadPdf = () => {
    downloadSystemManualPdf(companyName);
  };

  return (
    <div className="space-y-4">
      {/* Cabecera */}
      <header className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs text-[#8C8C96] font-mono">
            Documentación visual y operativa · {companyName}
          </div>
          <h1 className="text-xl font-semibold text-[#08080A] mt-0.5 tracking-tight flex items-center gap-2">
            <BookText className="w-5 h-5 text-[#08080A] shrink-0" />
            Manual visual del sistema y guía paso a paso
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64">
            <Search className="w-4 h-4 text-[#8C8C96] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <label htmlFor="manual-search-input" className="sr-only">
              Buscar en el manual
            </label>
            <input
              id="manual-search-input"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar módulo, botón, paso o API..."
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl text-[#08080A] placeholder:text-[#8C8C96] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
            />
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#08080A] bg-[#FAFAFC] border border-[#E6E6EC] hover:bg-[#E9E9E9] rounded-xl whitespace-nowrap shrink-0 transition-colors"
          >
            <Printer className="w-3.5 h-3.5" />
            Imprimir vista
          </button>

          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl whitespace-nowrap shrink-0 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Descargar manual (.pdf)
          </button>
        </div>
      </header>

      {/* Visión general del sistema + Mapa visual de flujo */}
      <section className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
        <div className="px-6 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC] flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#08080A]">
            1. Visión general: ¿Para qué sirve y mapa visual de módulos?
          </h2>
          <span className="text-xs font-mono text-[#8C8C96]">{SYSTEM_OVERVIEW.version}</span>
        </div>

        <div className="p-6 space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 space-y-3">
              <h3 className="text-xs font-mono uppercase tracking-wider text-[#8C8C96]">
                Propósito del sistema
              </h3>
              <p className="text-sm text-[#08080A] leading-relaxed">{SYSTEM_OVERVIEW.purpose}</p>
            </div>

            <div className="lg:col-span-6 space-y-2.5">
              <h3 className="text-xs font-mono uppercase tracking-wider text-[#8C8C96]">
                Pilares técnicos y operativos
              </h3>
              <ul className="space-y-1.5 text-xs text-[#52525A]">
                {SYSTEM_OVERVIEW.architectureSummary.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2 leading-relaxed">
                    <span className="font-mono font-bold text-[#08080A] shrink-0">0{idx + 1}.</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Mapa visual interactivo del circuito completo del ERP */}
          <div className="pt-4 border-t border-[#E6E6EC] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-mono uppercase tracking-wider text-[#8C8C96]">
                Mapa visual del flujo operativo completo (pulsa un bloque para filtrar su guía)
              </h3>
              <span className="text-[11px] font-mono text-[#8C8C96]">
                Leyenda visual: botón negro = acción principal · botón blanco = acción secundaria · pestaña gris = navegación interna
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {MANUAL_CHAPTERS.map((ch) => {
                const isSelected = selectedChapterId === ch.id;
                const leadButton = ch.steps[0]?.uiButtons[0];
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => setSelectedChapterId(isSelected ? 'all' : ch.id)}
                    className={`text-left p-3.5 rounded-xl border transition-colors space-y-2 ${
                      isSelected
                        ? 'bg-[#DCDCE0] border-[#000000]'
                        : 'bg-[#FAFAFC] border-[#E6E6EC] hover:bg-[#E9E9E9]/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#08080A]">
                        <span className="px-1.5 py-0.5 font-mono text-[10px] bg-[#000000] text-white rounded-md">
                          {ch.code}
                        </span>
                        <span className="truncate">{ch.title.split(':')[0].split(',')[0]}</span>
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#8C8C96] shrink-0" />
                    </div>
                    <p className="text-[11px] text-[#52525A] line-clamp-1">{ch.subtitle}</p>
                    {leadButton && (
                      <div className="pt-1 flex items-center gap-1.5">
                        <span className="text-[10px] font-mono text-[#8C8C96]">Botón clave:</span>
                        <VisualButtonReplica btn={leadButton} />
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Índice rápido de capítulos */}
      <section className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-mono uppercase tracking-wider text-[#8C8C96]">
            Índice interactivo por módulos ({MANUAL_CHAPTERS.length} capítulos)
          </h2>
          {selectedChapterId !== 'all' && (
            <button
              type="button"
              onClick={() => setSelectedChapterId('all')}
              className="text-xs font-semibold text-[#08080A] hover:underline"
            >
              Mostrar todos los capítulos
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedChapterId('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-xl whitespace-nowrap shrink-0 transition-colors ${
              selectedChapterId === 'all'
                ? 'bg-[#000000] text-white'
                : 'bg-[#FAFAFC] border border-[#E6E6EC] text-[#52525A] hover:text-[#08080A] hover:bg-[#E9E9E9]'
            }`}
          >
            Todos (01–09)
          </button>
          {MANUAL_CHAPTERS.map((ch) => (
            <button
              key={ch.id}
              type="button"
              onClick={() => setSelectedChapterId(ch.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-xl whitespace-nowrap shrink-0 transition-colors ${
                selectedChapterId === ch.id
                  ? 'bg-[#000000] text-white'
                  : 'bg-[#FAFAFC] border border-[#E6E6EC] text-[#52525A] hover:text-[#08080A] hover:bg-[#E9E9E9]'
              }`}
            >
              <span className="font-mono mr-1">{ch.code}.</span>
              {ch.title.split(':')[0].split(',')[0]}
            </button>
          ))}
        </div>
      </section>

      {/* Capítulos detallados paso a paso con esquema visual y botones reales */}
      {filteredChapters.length === 0 ? (
        <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl p-8 text-center text-sm text-[#8C8C96]">
          No hay secciones del manual que coincidan con «{query}».
        </div>
      ) : (
        <div className="space-y-4">
          {filteredChapters.map((ch) => (
            <article
              key={ch.id}
              className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden"
            >
              <div className="px-6 py-4 bg-[#FAFAFC] border-b border-[#E6E6EC] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[11px] font-mono font-semibold text-[#8C8C96]">
                    MÓDULO {ch.code} · {ch.subtitle}
                  </div>
                  <h2 className="text-base sm:text-lg font-semibold text-[#08080A] mt-0.5">{ch.title}</h2>
                </div>

                {ch.targetSection && ch.targetLabel && (
                  <button
                    type="button"
                    onClick={() => onNavigate(ch.targetSection!)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl whitespace-nowrap shrink-0 transition-colors"
                  >
                    <span>{ch.targetLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="p-6 space-y-6">
                {/* Esquema visual interactivo de pantalla y botones reales */}
                <div className="space-y-2" aria-label={`Esquema visual del módulo ${ch.code}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-mono uppercase tracking-wider text-[#8C8C96]">
                      Esquema visual de pantalla y ubicación de botones
                    </h3>
                    <span className="text-[11px] font-mono text-[#8C8C96]">
                      Los círculos numerados corresponden a los pasos inferiores
                    </span>
                  </div>
                  <ManualChapterVisualPreview chapterId={ch.id} />
                </div>

                {/* Propósito + Reglas clave */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <div className="lg:col-span-5 bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl p-4 space-y-2">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-[#8C8C96]">
                      ¿Para qué sirve?
                    </div>
                    <p className="text-xs sm:text-sm text-[#08080A] leading-relaxed">{ch.purpose}</p>
                  </div>

                  <div className="lg:col-span-7 bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl p-4 space-y-2">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-[#8C8C96]">
                      Reglas clave de funcionamiento
                    </div>
                    <ul className="space-y-1.5 text-xs text-[#52525A]">
                      {ch.keyRules.map((rule, rIdx) => (
                        <li key={rIdx} className="flex items-start gap-2 leading-relaxed">
                          <span className="font-mono font-bold text-[#08080A] shrink-0">•</span>
                          <span>{rule}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Guía paso a paso con réplica visual de los botones a pulsar */}
                <div className="space-y-3">
                  <h3 className="text-xs font-mono uppercase tracking-wider text-[#8C8C96]">
                    Guía práctica paso a paso (con botones visuales)
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {ch.steps.map((st) => (
                      <div
                        key={st.stepNumber}
                        className="bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl p-4 space-y-2.5 flex flex-col justify-between"
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center justify-center w-6 h-6 text-xs font-mono font-bold bg-[#000000] text-white rounded-lg shrink-0">
                              {st.stepNumber}
                            </span>
                            <h4 className="text-xs sm:text-sm font-semibold text-[#08080A]">{st.title}</h4>
                          </div>

                          {st.uiButtons.length > 0 && (
                            <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl p-2 flex flex-wrap items-center gap-1.5">
                              <span className="text-[10px] font-mono uppercase text-[#8C8C96] mr-0.5">
                                Botones:
                              </span>
                              {st.uiButtons.map((btn, bIdx) => (
                                <VisualButtonReplica key={`${btn.label}-${bIdx}`} btn={btn} />
                              ))}
                            </div>
                          )}

                          <p className="text-xs text-[#52525A] leading-relaxed">
                            <strong className="text-[#08080A]">Qué hacer:</strong> {st.action}
                          </p>
                        </div>

                        <p className="text-xs text-[#8C8C96] leading-relaxed pt-2 border-t border-[#E6E6EC]">
                          <strong className="text-[#08080A]">Resultado:</strong> {st.result}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Informe técnico interno */}
                <div className="bg-[#DCDCE0] border border-[#D4D4DA] rounded-xl p-4 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  <div>
                    <div className="text-[11px] font-mono uppercase text-[#52525A] mb-1">
                      Rutas API del módulo
                    </div>
                    <div className="font-mono text-[11px] text-[#08080A] space-y-0.5 break-all">
                      {ch.technicalNotes.endpoints.map((ep) => (
                        <div key={ep}>{ep}</div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-mono uppercase text-[#52525A] mb-1">
                      Tablas SQLite implicadas
                    </div>
                    <div className="font-mono text-[11px] text-[#08080A]">
                      {ch.technicalNotes.tables.join(' · ')}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-mono uppercase text-[#52525A] mb-1">
                      Salidas y efectos
                    </div>
                    <div className="text-[#08080A] leading-relaxed">{ch.technicalNotes.outputs}</div>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
