import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  Bell,
  Briefcase,
  FileText,
  Film,
  FolderOpen,
  Layers,
  Menu,
  RefreshCw,
  Settings,
  User,
} from 'lucide-react';
import { api, AppStatePayload, GroupKaiaStatePayload } from '../api/client';
import { vaultApi } from '../api/vaultClient';
import {
  CentralLens,
  computeCentralMetrics,
  formatCompactEur,
  getCalloutsForLens,
} from '../core/centralMetrics';
import { KAIA_DIVISIONS, KAIA_PLAN_IDENTITY } from '../core/kaiaBusinessPlan';
import type { VaultSnapshot } from '../core/promptVaultTypes';
import type { KaiaSubTab } from './groupkaia/kaiaHelpers';
import type { NavSection } from './Sidebar';

interface CentralDashboardViewProps {
  appState: AppStatePayload;
  onOpenExplorer?: (initialPath?: string) => void;
  onNavigateSection: (
    section: NavSection,
    opts?: { kaiaTab?: KaiaSubTab; contabilidadTab?: 'ventas' | 'domains' | 'clients' }
  ) => void;
}

const HERO_STUDIO_SRC = '/src/assets/images/kaia_central_hero_1796758700660.jpg';
const STUDIO_WORKSPACE_SRC = '/src/assets/images/kaia_studio_card_1796758700634.jpg';

export function CentralDashboardView({
  appState,
  onOpenExplorer,
  onNavigateSection,
}: CentralDashboardViewProps) {
  const [kaiaState, setKaiaState] = useState<GroupKaiaStatePayload | null>(null);
  const [vaultSnapshot, setVaultSnapshot] = useState<VaultSnapshot | null>(null);
  const [lens, setLens] = useState<CentralLens>('general');
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [cardImgFailed, setCardImgFailed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && menuContainerRef.current?.contains(target)) return;
      setMenuOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const loadExecutiveData = useCallback(async () => {
    const [kaiaRes, vaultRes] = await Promise.allSettled([
      api.groupKaia.getState(),
      vaultApi.getSnapshot(),
    ]);
    if (kaiaRes.status === 'fulfilled') setKaiaState(kaiaRes.value);
    if (vaultRes.status === 'fulfilled') setVaultSnapshot(vaultRes.value);
  }, []);

  useEffect(() => {
    void loadExecutiveData();
  }, [loadExecutiveData]);

  const metrics = useMemo(
    () => computeCentralMetrics(appState, kaiaState, vaultSnapshot),
    [appState, kaiaState, vaultSnapshot]
  );

  const callouts = useMemo(() => getCalloutsForLens(lens, metrics), [lens, metrics]);

  const calloutPositions: Record<string, string> = {
    'top-right-upper': 'top-4 right-3 sm:right-6 text-center',
    'top-right-lower': 'top-28 right-3 sm:right-6 text-center',
    'mid-right': 'bottom-24 right-3 sm:right-6 text-right',
    'bottom-left': 'bottom-6 left-14 sm:bottom-8 sm:left-16 text-left',
  };

  return (
    <div
      data-testid="central-groupkaia-dashboard"
      className="min-h-screen w-full bg-[#E9E9E9] p-2.5 text-[#08080A] sm:p-4"
      style={{ fontFamily: '"Plus Jakarta Sans", sans-serif' }}
    >
      <div className="mx-auto grid min-h-[calc(100vh-2rem)] max-w-[1600px] grid-cols-1 gap-3 lg:grid-cols-12">
        {/* LEFT HERO VISUAL STAGE — BLANC (#FFFFFF) */}
        <section
          aria-label="Panel central Grupo KAIA"
          className="relative flex min-h-[600px] flex-col justify-between overflow-hidden rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5 sm:p-6 lg:col-span-6"
        >
          {/* Top Brand + Utility Action Controls */}
          <header className="relative z-30 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setLens('general');
                setMenuOpen(false);
              }}
              className="group inline-flex min-w-0 items-center gap-2.5 rounded-xl px-1 py-1 text-left transition-colors hover:bg-[#E9E9E9]/70 whitespace-nowrap"
              aria-label="Restablecer vista general Grupo KAIA"
            >
              {/* Authentic Grupo KAIA 3-Polygon K Isotipo + Precision Line */}
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#000000] text-white">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <polygon points="4,4 8.5,4 8.5,10 4,14.5" fill="currentColor" />
                  <polygon points="4,16.5 14.5,6 20,6 4,21" fill="currentColor" />
                  <polygon points="11.5,14.5 14.5,11.5 20,19 15.5,19" fill="currentColor" />
                </svg>
              </span>
              <span className="h-4 w-px bg-[#08080A]/25 shrink-0" aria-hidden="true" />
              <span className="truncate text-[14px] font-semibold tracking-[0.06em] text-[#08080A] sm:text-[14.5px]">
                K Λ I Λ
              </span>
            </button>

            <div ref={menuContainerRef} className="relative flex items-center gap-1 sm:gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-label="Abrir menú de módulos"
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                title="Más módulos"
                className={`flex h-9 w-9 items-center justify-center gap-1.5 rounded-xl border text-[12px] font-medium transition-colors sm:w-auto sm:px-3 whitespace-nowrap shrink-0 ${
                  menuOpen
                    ? 'border-[#08080A] bg-[#08080A] text-white'
                    : 'border-[#E6E6EC] bg-[#FAFAFC] text-[#08080A] hover:bg-[#E9E9E9]'
                }`}
              >
                <Menu className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Menú</span>
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  aria-label="Módulos adicionales y accesos directos"
                  className="absolute top-full right-0 z-50 mt-2 w-56 rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-1.5 text-[#08080A] shadow-xl"
                >
                  <div className="px-2.5 pt-1 pb-1.5 text-[10.5px] font-medium tracking-[0.04em] text-[#8C8C96] uppercase">
                    Otros módulos
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onNavigateSection('Streaming');
                    }}
                    className="flex w-full items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] font-medium text-[#08080A] transition-colors hover:bg-[#E9E9E9] whitespace-nowrap"
                  >
                    <span className="flex items-center gap-2.5">
                      <Film className="h-4 w-4 text-[#08080A]" />
                      <span>Streaming</span>
                    </span>
                    <span className="text-[11px] font-normal text-[#8C8C96]">Catálogo</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onNavigateSection('Sincronizar');
                    }}
                    className="flex w-full items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] font-medium text-[#08080A] transition-colors hover:bg-[#E9E9E9] whitespace-nowrap"
                  >
                    <span className="flex items-center gap-2.5">
                      <RefreshCw className="h-4 w-4 text-[#08080A]" />
                      <span>Sincronizar</span>
                    </span>
                    <span className="text-[11px] font-normal text-[#8C8C96]">Nube</span>
                  </button>

                  <div className="my-1.5 h-px bg-[#E6E6EC]" />

                  <div className="px-2.5 pt-0.5 pb-1 text-[10.5px] font-medium tracking-[0.04em] text-[#8C8C96] uppercase">
                    Accesos directos
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onNavigateSection('GroupKaia', { kaiaTab: 'presupuestos' });
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12.5px] text-[#52525A] transition-colors hover:bg-[#E9E9E9] hover:text-[#08080A] whitespace-nowrap"
                  >
                    <FileText className="h-3.5 w-3.5 text-[#8C8C96]" />
                    <span>Presupuestos KAIA</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onNavigateSection('Contabilidad', { contabilidadTab: 'clients' });
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12.5px] text-[#52525A] transition-colors hover:bg-[#E9E9E9] hover:text-[#08080A] whitespace-nowrap"
                  >
                    <Briefcase className="h-3.5 w-3.5 text-[#8C8C96]" />
                    <span>Clientes 360°</span>
                  </button>
                  {onOpenExplorer && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenuOpen(false);
                        onOpenExplorer('/');
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12.5px] text-[#52525A] transition-colors hover:bg-[#E9E9E9] hover:text-[#08080A] whitespace-nowrap"
                    >
                      <FolderOpen className="h-3.5 w-3.5 text-[#8C8C96]" />
                      <span>Explorador Nube</span>
                    </button>
                  )}
                </div>
              )}
              <button
                type="button"
                onClick={() => onNavigateSection('Registro')}
                aria-label="Ver registro de actividad"
                title="Registro"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] text-[#08080A] transition-colors hover:bg-[#E9E9E9] shrink-0"
              >
                <Bell className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigateSection('GroupKaia', { kaiaTab: 'clientes' })}
                aria-label="Clientes Grupo KAIA"
                title="Clientes Grupo KAIA"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] text-[#08080A] transition-colors hover:bg-[#E9E9E9] shrink-0"
              >
                <User className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigateSection('Opcoes')}
                aria-label="Configuración del sistema"
                title="Opciones"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] text-[#08080A] transition-colors hover:bg-[#E9E9E9] shrink-0"
              >
                <Settings className="h-4 w-4" />
              </button>
            </div>
          </header>

          {/* Editorial Headline & Authentic Business Plan Positioning */}
          <div className="relative z-20 mt-4">
            <h1 className="max-w-[380px] text-[32px] leading-[1.04] font-semibold tracking-[-0.035em] text-[#000000] text-balance sm:text-[42px]">
              Grupo KAIA
            </h1>
            <p className="mt-2 max-w-[360px] text-[13px] leading-snug text-[#52525A]">
              {KAIA_PLAN_IDENTITY.tagline}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] font-medium text-[#8C8C96] tabular-nums">
              {KAIA_DIVISIONS.map((div, idx) => (
                <span key={div.id} className="inline-flex items-center gap-2">
                  {idx > 0 && <span aria-hidden="true">·</span>}
                  <span>
                    {div.name} {div.weightPct}%
                  </span>
                </span>
              ))}
            </div>
          </div>

          {/* Centerpiece Stage + Left Vertical Mode Rail + Interactive Telemetry Callouts */}
          <div className="relative my-2 flex flex-1 flex-col items-center justify-center sm:flex-row">
            {/* Left Vertical 3-Mode Lens Rail */}
            <div
              role="group"
              aria-label="Cambiar enfoque de telemetría"
              className="absolute top-28 left-0 z-20 flex flex-col gap-1.5 rounded-2xl border border-[#E6E6EC] bg-[#FAFAFC]/95 p-1.5 backdrop-blur-sm sm:top-1/2 sm:-translate-y-1/2"
            >
              <button
                type="button"
                onClick={() => setLens('general')}
                aria-label="Enfoque operaciones generales"
                aria-pressed={lens === 'general'}
                title="Operaciones generales"
                className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
                  lens === 'general'
                    ? 'bg-[#000000] text-white'
                    : 'text-[#8C8C96] hover:bg-[#E9E9E9] hover:text-[#08080A]'
                }`}
              >
                <Activity className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setLens('finanzas')}
                aria-label="Enfoque finanzas y cobros"
                aria-pressed={lens === 'finanzas'}
                title="Finanzas y cobros"
                className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
                  lens === 'finanzas'
                    ? 'bg-[#000000] text-white'
                    : 'text-[#8C8C96] hover:bg-[#E9E9E9] hover:text-[#08080A]'
                }`}
              >
                <BarChart3 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setLens('nube')}
                aria-label="Enfoque prompts y nube"
                aria-pressed={lens === 'nube'}
                title="Prompts y nube"
                className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
                  lens === 'nube'
                    ? 'bg-[#000000] text-white'
                    : 'text-[#8C8C96] hover:bg-[#E9E9E9] hover:text-[#08080A]'
                }`}
              >
                <Layers className="h-4 w-4" />
              </button>
            </div>

            {/* Centerpiece Monochrome Studio Product & Geometry Visual */}
            <div className="relative flex h-[290px] w-full max-w-[460px] items-center justify-center sm:h-[430px]">
              {!heroImgFailed ? (
                <img
                  src={HERO_STUDIO_SRC}
                  alt="Estudio de diseño web, comercio electrónico y sistemas digitales Grupo KAIA"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="h-full w-auto max-w-full object-contain mix-blend-multiply select-none"
                  style={{
                    filter: 'grayscale(100%) brightness(1.09) contrast(1.09)',
                    maskImage:
                      'radial-gradient(ellipse 68% 66% at 50% 54%, black 42%, transparent 82%)',
                    WebkitMaskImage:
                      'radial-gradient(ellipse 68% 66% at 50% 54%, black 42%, transparent 82%)',
                  }}
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="flex h-60 w-60 items-center justify-center rounded-2xl border border-[#E6E6EC] bg-[#FAFAFC]"
                >
                  <svg width="110" height="110" viewBox="0 0 24 24" fill="none">
                    <polygon points="4,4 8.5,4 8.5,10 4,14.5" fill="#08080A" />
                    <polygon points="4,16.5 14.5,6 20,6 4,21" fill="#08080A" />
                    <polygon points="11.5,14.5 14.5,11.5 20,19 15.5,19" fill="#08080A" />
                  </svg>
                </div>
              )}
            </div>

            {/* 4 Interactive Studio Telemetry Callout Nodes */}
            <div className="mt-2 grid w-full grid-cols-2 gap-2 sm:mt-0 sm:contents">
              {callouts.map((node) => (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => onNavigateSection(node.targetSection)}
                  className={`group z-20 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC]/90 px-3 py-2 text-left transition-colors hover:bg-[#E9E9E9]/85 sm:border-transparent sm:bg-white/80 sm:px-2.5 sm:py-1.5 sm:backdrop-blur-xs sm:absolute ${calloutPositions[node.position]}`}
                >
                  {node.highlight ? (
                    <div className="flex items-center justify-between gap-2 sm:justify-start sm:gap-2.5">
                      {node.position === 'bottom-left' ? (
                        <>
                          <div>
                            <div className="text-[22px] leading-none font-semibold tracking-[-0.03em] text-[#000000] tabular-nums sm:text-[26px]">
                              {node.value}
                            </div>
                            <div className="mt-1 text-[11.5px] font-medium text-[#08080A] sm:text-[12px]">
                              {node.label}
                            </div>
                            <div className="text-[10.5px] text-[#8C8C96] sm:text-[11px]">
                              {node.status}
                            </div>
                          </div>
                          <span
                            aria-hidden="true"
                            className="flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border border-[#08080A]/25 bg-[#E9E9E9]"
                          >
                            <span className="h-1.5 w-1.5 rounded-xs bg-[#000000]" />
                          </span>
                        </>
                      ) : (
                        <>
                          <span
                            aria-hidden="true"
                            className="hidden h-4 w-4 shrink-0 items-center justify-center rounded-sm border border-[#08080A]/25 bg-[#E9E9E9] sm:flex"
                          >
                            <span className="h-1.5 w-1.5 rounded-xs bg-[#000000]" />
                          </span>
                          <div>
                            <div className="text-[22px] leading-none font-semibold tracking-[-0.03em] text-[#000000] tabular-nums sm:text-[26px]">
                              {node.value}
                            </div>
                            <div className="mt-1 text-[11.5px] font-medium text-[#08080A] sm:text-[12px]">
                              {node.label}
                            </div>
                            <div className="text-[10.5px] text-[#8C8C96] sm:text-[11px]">
                              {node.status}
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-col items-start sm:items-center">
                      <span
                        aria-hidden="true"
                        className="mb-1 flex h-6 w-6 items-center justify-center rounded-lg border border-[#08080A]/15 bg-[#FAFAFC] text-[11px] font-semibold text-[#000000] tabular-nums sm:h-7 sm:w-7"
                      >
                        {node.value}
                      </span>
                      <div className="text-[11.5px] font-medium text-[#08080A] sm:text-[12px]">
                        {node.label}
                      </div>
                      <div className="text-[10.5px] text-[#8C8C96] sm:text-[11px]">
                        {node.status}
                      </div>
                    </div>
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* Bottom Timeline Strip ("Pulso de Hoy") — Monochrome Noir/Gris Scale */}
          <div className="relative z-20 flex flex-wrap items-center gap-2 rounded-2xl border border-[#E6E6EC] bg-[#FAFAFC] px-3.5 py-2.5 sm:flex-nowrap sm:gap-3 sm:px-4">
            <span className="text-[12px] font-medium text-[#08080A] whitespace-nowrap shrink-0 sm:text-[12.5px]">
              Pulso de Hoy
            </span>

            <div className="grid min-w-0 flex-1 grid-cols-5 gap-1">
              {metrics.pulseSlots.map((slot) => {
                const isDark = slot.intensity >= 0.72;
                return (
                  <button
                    key={slot.time}
                    type="button"
                    onClick={() => onNavigateSection('Registro')}
                    title={`${slot.time} · ${slot.label}`}
                    className={`group relative flex h-8 items-end justify-center overflow-hidden rounded-lg border border-black/[0.06] px-0.5 pb-1 transition-opacity hover:opacity-85 sm:px-1 ${
                      isDark ? 'text-white' : 'text-[#08080A]'
                    }`}
                    style={{
                      backgroundColor: isDark
                        ? `rgba(8, 8, 10, ${0.72 + slot.intensity * 0.28})`
                        : `rgba(233, 233, 233, ${0.65 + slot.intensity * 0.35})`,
                    }}
                  >
                    <span className="font-mono text-[9.5px] font-medium tabular-nums sm:text-[10.5px]">
                      {slot.time}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => onNavigateSection('Registro')}
              aria-label="Abrir registro completo"
              title="Abrir registro"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#08080A] transition-colors hover:bg-[#E9E9E9] shrink-0"
            >
              <ArrowUpRight className="h-4 w-4" />
            </button>
          </div>
        </section>

        {/* RIGHT BENTO MONOCHROME GRID (NOIR #000000 / BLANC #FFFFFF / GRIS #E9E9E9) */}
        <section
          aria-label="Métricas ejecutivas y accesos rápidos"
          className="flex flex-col gap-3 lg:col-span-6"
        >
          {/* Upper 2-Column Bento Split */}
          <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
            {/* Tall Left NOIR Card: Índice Grupo KAIA · Plan 2026 */}
            <button
              type="button"
              onClick={() => onNavigateSection('GroupKaia', { kaiaTab: 'inicio' })}
              className="group relative flex min-h-[340px] flex-col justify-between overflow-hidden rounded-2xl border border-[#08080A] bg-[#000000] p-5 text-left text-[#FFFFFF] transition-transform duration-200 hover:-translate-y-0.5"
            >
              <div>
                <div className="flex items-center justify-between text-[12px] text-[#8C8C96]">
                  <span className="font-medium text-[#FAFAFC]">Índice Grupo KAIA</span>
                  <span className="tabular-nums">Plan {KAIA_PLAN_IDENTITY.year}</span>
                </div>

                <div className="mt-4 flex items-baseline justify-between gap-2">
                  <div>
                    <div className="text-[48px] leading-none font-normal tracking-[-0.035em] tabular-nums">
                      {metrics.activeProjectsCount}
                    </div>
                    <div className="mt-1.5 text-[13px] text-[#E9E9E9]/80">
                      proyectos · meta {metrics.planProjectsTargetYear1}/año
                    </div>
                  </div>
                  <div className="text-right text-[13px] text-[#FAFAFC] tabular-nums">
                    +{metrics.priorityACount} <span className="text-[#8C8C96]">prio A</span>
                  </div>
                </div>
              </div>

              {/* Concentric Orbital Monochrome SVG Art */}
              <div className="my-2 flex items-center justify-center" aria-hidden="true">
                <svg width="210" height="210" viewBox="0 0 210 210" fill="none">
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <ellipse
                      key={`top-${i}`}
                      cx="105"
                      cy={82 + i * 2}
                      rx={30 + i * 8}
                      ry={36 + i * 6}
                      stroke="white"
                      strokeOpacity={0.14 + i * 0.08}
                      strokeWidth="0.9"
                    />
                  ))}
                  {[0, 1, 2, 3, 4, 5].map((i) => (
                    <ellipse
                      key={`bot-${i}`}
                      cx="105"
                      cy={128 - i * 2}
                      rx={30 + i * 8}
                      ry={36 + i * 6}
                      stroke="white"
                      strokeOpacity={0.14 + i * 0.08}
                      strokeWidth="0.9"
                    />
                  ))}
                  <circle cx="105" cy="105" r="9" stroke="white" strokeOpacity="0.45" strokeWidth="1" />
                  <circle cx="105" cy="105" r="3" fill="#FFFFFF" />
                </svg>
              </div>

              <div className="flex flex-col items-center gap-1.5 text-[11.5px] text-[#8C8C96] tabular-nums">
                <div className="flex items-center gap-3 text-[#FAFAFC]">
                  <span className="font-medium">
                    {metrics.planRevenueTargetEur.toLocaleString('es-ES')} € obj.
                  </span>
                  <span aria-hidden="true" className="text-[#8C8C96]">
                    ·
                  </span>
                  <span>{metrics.planGrossMarginPct.toFixed(1).replace('.', ',')}% margen</span>
                </div>
                <div className="text-[11px] text-[#8C8C96]">
                  Estructura {metrics.planFixedCostMonthlyEur.toFixed(2).replace('.', ',')} €/mes · {metrics.planBreakEvenProjectsPerMonth.toFixed(2).replace('.', ',')} p. muerto
                </div>
              </div>
            </button>

            {/* Right Stack: BLANC Card (Cobros) + GRIS Card (Pendiente & Dominios) */}
            <div className="flex flex-col gap-3">
              {/* Top-Right BLANC Card: Cobros al Día */}
              <button
                type="button"
                onClick={() => onNavigateSection('Contabilidad', { contabilidadTab: 'ventas' })}
                className="group flex flex-1 flex-col justify-between overflow-hidden rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5 text-left text-[#08080A] transition-transform duration-200 hover:-translate-y-0.5"
              >
                <div className="flex items-center justify-between text-[12px] text-[#8C8C96]">
                  <span className="font-medium text-[#08080A]">Cobros al Día</span>
                  <ArrowUpRight className="h-4 w-4 text-[#08080A] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </div>

                <div className="mt-2 flex items-baseline justify-between gap-2">
                  <div className="text-[42px] leading-none font-normal tracking-[-0.03em] text-[#000000] tabular-nums">
                    {metrics.collectionRatePct}%
                  </div>
                  <div className="text-[13px] font-medium text-[#08080A]">
                    {metrics.collectionStatus}
                  </div>
                </div>

                <div className="mt-3" aria-hidden="true">
                  <svg viewBox="0 0 260 72" className="h-16 w-full" fill="none">
                    {[0, 1, 2, 3, 4].map((idx) => (
                      <path
                        key={idx}
                        d={`M 8 36 C 55 ${10 + idx * 9}, 95 ${64 - idx * 8}, 135 36 C 175 ${10 + idx * 8}, 215 ${62 - idx * 9}, 252 36`}
                        stroke="#08080A"
                        strokeOpacity={0.14 + idx * 0.14}
                        strokeWidth="1.05"
                      />
                    ))}
                    <circle cx="8" cy="36" r="2.8" fill="#000000" />
                    <circle cx="252" cy="36" r="2.8" fill="#000000" />
                  </svg>
                  <div className="flex justify-between text-[10.5px] text-[#8C8C96] tabular-nums">
                    <span>Anticipo 50%</span>
                    <span>MRR meta {metrics.planMrrCloseTargetEur} €</span>
                  </div>
                </div>
              </button>

              {/* Middle-Right GRIS Card: Pendiente & Dominios */}
              <button
                type="button"
                onClick={() => onNavigateSection('Contabilidad', { contabilidadTab: 'domains' })}
                className="group flex flex-1 flex-col justify-between overflow-hidden rounded-2xl border border-[#D4D4DA] bg-[#DCDCE0] p-5 text-left text-[#08080A] transition-transform duration-200 hover:-translate-y-0.5"
              >
                <div className="flex items-center justify-between text-[12px] text-[#52525A]">
                  <span className="font-medium text-[#08080A]">Pendiente & Dominios</span>
                  <ArrowUpRight className="h-4 w-4 text-[#08080A] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </div>

                <div className="mt-2 flex items-baseline justify-between gap-2">
                  <div className="text-[40px] leading-none font-normal tracking-[-0.03em] text-[#000000] tabular-nums">
                    {metrics.totalPendingEur > 0
                      ? formatCompactEur(metrics.totalPendingEur)
                      : `${metrics.renewalAlertsCount}`}
                  </div>
                  <div className="text-[12.5px] text-[#52525A] tabular-nums">
                    {metrics.renewalAlertsCount}{' '}
                    {metrics.renewalAlertsCount === 1 ? 'renovación' : 'renovaciones'}
                  </div>
                </div>

                <div className="mt-2" aria-hidden="true">
                  <svg viewBox="0 0 260 88" className="h-20 w-full" fill="none">
                    {[1, 2, 3].map((arc) => (
                      <path
                        key={arc}
                        d={`M ${20 + (arc - 1) * 32} 72 A ${78 - (arc - 1) * 18} ${56 - (arc - 1) * 12} 0 0 1 ${240 - (arc - 1) * 14} 72`}
                        stroke="#08080A"
                        strokeOpacity={0.28}
                        strokeWidth="1"
                      />
                    ))}
                    {[20, 64, 108, 152, 196, 240].map((cx, i) => (
                      <circle
                        key={cx}
                        cx={cx}
                        cy="72"
                        r={i === metrics.renewalRiskLevel ? 3.5 : 2}
                        fill="#000000"
                        fillOpacity={i === metrics.renewalRiskLevel ? 1 : 0.35}
                      />
                    ))}
                  </svg>
                  <div className="flex items-center justify-between text-[10.5px] text-[#52525A]">
                    <span className="font-semibold text-[#000000]">Óptimo</span>
                    <span>Medio</span>
                    <span>Moderado</span>
                    <span>Alto</span>
                  </div>
                </div>
              </button>
            </div>
          </div>

          {/* Bottom 3-Card Bento Strip */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {/* Bottom Card 1 (BLANC): Prospectos CRM */}
            <button
              type="button"
              onClick={() => onNavigateSection('GroupKaia', { kaiaTab: 'mapa' })}
              className="group flex min-h-[195px] flex-col justify-between overflow-hidden rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-4 text-left text-[#08080A] transition-transform duration-200 hover:-translate-y-0.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[28px] leading-none font-normal tracking-[-0.025em] text-[#000000] tabular-nums">
                    +{metrics.leadsTotal}
                  </div>
                  <div className="mt-1 text-[11.5px] text-[#8C8C96]">Prospectos Madrid</div>
                </div>
                <ArrowUpRight className="h-4 w-4 shrink-0 text-[#08080A] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </div>

              <div className="flex items-center justify-center py-1" aria-hidden="true">
                <svg width="96" height="82" viewBox="0 0 96 82" fill="none">
                  {[0, 1, 2, 3, 4].map((i) => (
                    <ellipse
                      key={i}
                      cx="48"
                      cy={44 + i * 1.5}
                      rx={14 + i * 5.5}
                      ry={28 - i * 2}
                      stroke="#08080A"
                      strokeOpacity={0.22 + i * 0.08}
                      strokeWidth="0.9"
                    />
                  ))}
                  <circle cx="48" cy="46" r="2.8" fill="#000000" />
                </svg>
              </div>
            </button>

            {/* Bottom Card 2 (GRIS): Prompts y Voces */}
            <button
              type="button"
              onClick={() => onNavigateSection('Prompts')}
              className="group flex min-h-[195px] flex-col justify-between overflow-hidden rounded-2xl border border-[#E6E6EC] bg-[#FAFAFC] p-4 text-left text-[#08080A] transition-transform duration-200 hover:-translate-y-0.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[28px] leading-none font-normal tracking-[-0.025em] text-[#000000] tabular-nums">
                    {metrics.vaultItemsCount}
                  </div>
                  <div className="mt-1 text-[11.5px] text-[#8C8C96]">Prompts y Voces</div>
                </div>
                <ArrowUpRight className="h-4 w-4 shrink-0 text-[#08080A] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
              </div>

              <div className="flex items-center justify-center py-1" aria-hidden="true">
                <svg width="96" height="82" viewBox="0 0 96 82" fill="none">
                  {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                    <ellipse
                      key={i}
                      cx="48"
                      cy={16 + i * 8}
                      rx={30 - i * 3.8}
                      ry={9 - i * 0.8}
                      stroke="#08080A"
                      strokeOpacity={0.22 + i * 0.08}
                      strokeWidth="0.9"
                    />
                  ))}
                  <circle cx="48" cy="68" r="2.8" fill="#000000" />
                </svg>
              </div>
            </button>

            {/* Bottom Card 3 (NOIR STUDIO): Estudio & Nube */}
            <button
              type="button"
              onClick={() => onNavigateSection('Unidade')}
              className="group relative flex min-h-[195px] flex-col justify-between overflow-hidden rounded-2xl border border-[#08080A] bg-[#08080A] p-4 text-left text-white transition-transform duration-200 hover:-translate-y-0.5"
            >
              {!cardImgFailed ? (
                <img
                  src={STUDIO_WORKSPACE_SRC}
                  alt="Estudio de diseño web y archivo en nube Grupo KAIA"
                  referrerPolicy="no-referrer"
                  onError={() => setCardImgFailed(true)}
                  className="absolute inset-0 h-full w-full object-cover grayscale transition-transform duration-300 group-hover:scale-105"
                />
              ) : null}

              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/55"
              />

              <div className="relative z-10 flex items-center justify-start gap-1.5 text-[11.5px] font-medium text-[#FAFAFC] tabular-nums">
                <span>{metrics.storageFilesCount} archivos</span>
                <span aria-hidden="true">·</span>
                <span>{metrics.storageUsedLabel}</span>
              </div>

              <div className="relative z-10 mt-auto text-[14px] leading-snug font-medium text-white">
                Digital, Studio,
                <br />
                Labs y Nube
              </div>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
