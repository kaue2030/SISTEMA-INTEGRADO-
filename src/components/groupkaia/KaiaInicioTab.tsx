import { useMemo } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Calculator,
  Cloud,
  FolderOpen,
  HardDrive,
  Info,
  RefreshCw,
} from 'lucide-react';
import { GroupKaiaStatePayload } from '../../api/client';
import {
  daysUntilIsoDate,
  formatDateEs,
  formatEur,
  KAIA_STATUS_LABELS,
  KaiaProspectStatus,
} from '../../core/groupKaiaEngine';
import { getSpanishGreeting, KaiaSubTab, STATUS_ACCENT } from './kaiaHelpers';

interface KaiaInicioTabProps {
  state: GroupKaiaStatePayload;
  syncingDrive: boolean;
  onNavigateTab: (tab: KaiaSubTab) => void;
  onSyncDrive: () => Promise<void>;
  onOpenExplorer: (virtualPath: string) => void;
  onOpenContabilidad?: (target: {
    tab: 'ventas' | 'domains' | 'clients';
    clientName?: string;
    projectId?: string;
  }) => void;
}

export function KaiaInicioTab({
  state,
  syncingDrive,
  onNavigateTab,
  onSyncDrive,
  onOpenExplorer,
  onOpenContabilidad,
}: KaiaInicioTabProps) {
  const { greeting, dateLabel } = getSpanishGreeting();

  const totalLeads = state.leads.length;
  const priorityACount = state.leads.filter((l) => l.prioridad === 'A').length;
  const pendingCollection = state.finances.reduce((acc, f) => {
    const unpaid = f.pagos
      .filter((p) => p.estado !== 'pagado')
      .reduce((sum, p) => sum + (Number(p.importe) || 0), 0);
    return acc + unpaid;
  }, 0);

  const renewalAlerts: Array<{
    clienteId: string;
    nombre: string;
    tipo: 'Dominio' | 'Hosting';
    detalle: string;
    fecha: string;
    daysLeft: number;
  }> = [];

  for (const fin of state.finances) {
    if (fin.dominio?.renovacion) {
      const days = daysUntilIsoDate(fin.dominio.renovacion);
      if (days <= 30) {
        renewalAlerts.push({
          clienteId: fin.cliente_id,
          nombre: fin.nombre,
          tipo: 'Dominio',
          detalle: fin.dominio_nombre,
          fecha: fin.dominio.renovacion,
          daysLeft: days,
        });
      }
    }
    if (fin.hosting?.renovacion) {
      const days = daysUntilIsoDate(fin.hosting.renovacion);
      if (days <= 30) {
        renewalAlerts.push({
          clienteId: fin.cliente_id,
          nombre: fin.nombre,
          tipo: 'Hosting',
          detalle: `${fin.hosting.proveedor} · ${fin.hosting.plan}`,
          fecha: fin.hosting.renovacion,
          daysLeft: days,
        });
      }
    }
  }

  const pendingPaymentsList = state.finances.flatMap((fin) =>
    fin.pagos
      .filter((p) => p.estado !== 'pagado')
      .map((p) => ({
        clienteId: fin.cliente_id,
        nombre: fin.nombre,
        concepto: p.concepto,
        importe: p.importe,
        isTest: Boolean(fin._test),
      }))
  );

  const monthlyQuoteBars = useMemo(() => {
    const map = new Map<string, { label: string; count: number; total: number }>();
    for (const q of state.quotes) {
      const ym = (q.fecha || '').slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(ym)) continue;
      const cur = map.get(ym) ?? { label: ym, count: 0, total: 0 };
      cur.count += 1;
      cur.total += Number(q.total) || 0;
      map.set(ym, cur);
    }
    const entries = Array.from(map.values())
      .sort((a, b) => a.label.localeCompare(b.label))
      .slice(-6);
    const maxCount = Math.max(1, ...entries.map((e) => e.count));
    return { entries, maxCount };
  }, [state.quotes]);

  const leadStatusSegments = useMemo(() => {
    const counts = new Map<KaiaProspectStatus, number>();
    for (const l of state.leads) {
      counts.set(l.estado, (counts.get(l.estado) ?? 0) + 1);
    }
    const total = Math.max(1, state.leads.length);
    const statuses: KaiaProspectStatus[] = [
      'sin_contactar',
      'contactado',
      'interesado',
      'presupuesto_enviado',
      'cliente',
      'descartado',
    ];
    let offset = 0;
    const radius = 38;
    const circumference = 2 * Math.PI * radius;
    return statuses
      .map((st) => {
        const count = counts.get(st) ?? 0;
        const pct = count / total;
        const length = pct * circumference;
        const seg = {
          status: st,
          label: KAIA_STATUS_LABELS[st],
          count,
          color: STATUS_ACCENT[st].dot,
          dashArray: `${length} ${circumference}`,
          dashOffset: -offset,
        };
        offset += length;
        return seg;
      })
      .filter((s) => s.count > 0);
  }, [state.leads]);

  const { connection } = state;

  return (
    <div className="space-y-3 text-[#08080A]">
      {/* Top 12-Col Bento Split matching Central */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* Left BLANC (#FFFFFF) Greeting & Actions Stage */}
        <section
          aria-label="Resumen operativo GroupKaia"
          className="flex flex-col justify-between rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5 sm:p-6 lg:col-span-6"
        >
          <div>
            <p className="text-[11.5px] font-medium tracking-[0.04em] text-[#8C8C96]">
              {dateLabel}
            </p>
            <h1 className="mt-2 text-[30px] leading-[1.08] font-semibold tracking-[-0.03em] text-[#000000] text-balance sm:text-[36px]">
              {greeting}, {state.profile.estudio}
            </h1>
            <p className="mt-2 max-w-[480px] text-[13px] leading-snug text-[#52525A]">
              Prospección comercial en Madrid, presupuestos interactivos y carpetas de clientes conectadas a Central Nube y Contabilidad.
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3.5 py-2.5 text-[12px] text-[#52525A]">
              <span className="inline-flex items-center gap-2 font-medium text-[#08080A]">
                {connection.telegramSynced ? (
                  <Cloud className="h-3.5 w-3.5 text-[#08080A]" />
                ) : (
                  <HardDrive className="h-3.5 w-3.5 text-[#08080A]" />
                )}
                <span>
                  {connection.telegramSynced
                    ? `Conectado a Telegram (${connection.accountName || 'Cuenta'})`
                    : 'Modo Local Central Nube'}
                </span>
              </span>
              <span aria-hidden="true" className="text-[#8C8C96]">
                ·
              </span>
              <span className="font-mono text-[11.5px] text-[#52525A]">
                {connection.driveLetter}:\GroupKaia\Clientes ({state.projects.length})
              </span>
              <span aria-hidden="true" className="text-[#8C8C96]">
                ·
              </span>
              <span className="font-mono text-[11.5px] tabular-nums text-[#8C8C96]">
                Rev. {state.revision}
              </span>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-[#E6E6EC] pt-4">
            <button
              type="button"
              onClick={() => onOpenExplorer('/GroupKaia')}
              className="inline-flex items-center gap-2 rounded-xl bg-[#000000] px-4 py-2 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#1C1C20] whitespace-nowrap shrink-0"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>Abrir /GroupKaia</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('documentacion')}
              className="inline-flex items-center gap-2 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3.5 py-2 text-[12.5px] font-medium text-[#08080A] transition-colors hover:bg-[#E9E9E9] whitespace-nowrap shrink-0"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>Documentación</span>
            </button>
            <button
              type="button"
              disabled={syncingDrive}
              onClick={() => void onSyncDrive()}
              className="inline-flex items-center gap-2 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3.5 py-2 text-[12.5px] font-medium text-[#08080A] transition-colors hover:bg-[#E9E9E9] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingDrive ? 'animate-spin' : ''}`} />
              <span>Sincronizar Disco</span>
            </button>
          </div>
        </section>

        {/* Right 6-Col Bento KPI Matrix (NOIR + BLANC + GRIS) */}
        <section
          aria-label="Indicadores comerciales"
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-6"
        >
          {/* Tall NOIR Card */}
          <button
            type="button"
            onClick={() => onNavigateTab('mapa')}
            className="group flex flex-col justify-between rounded-2xl border border-[#08080A] bg-[#000000] p-5 text-left text-white transition-transform duration-200 hover:-translate-y-0.5"
          >
            <div className="flex items-center justify-between text-[12px] text-[#8C8C96]">
              <span className="font-medium text-[#FAFAFC]">Clientes potenciales</span>
              <ArrowUpRight className="h-4 w-4 text-white" />
            </div>

            <div className="mt-3 flex items-baseline justify-between gap-2">
              <div>
                <div className="text-[46px] leading-none font-normal tracking-[-0.035em] tabular-nums">
                  {totalLeads.toLocaleString('es-ES')}
                </div>
                <div className="mt-1.5 text-[12.5px] text-[#E9E9E9]/80">
                  Negocios en Madrid
                </div>
              </div>
              <div className="text-right text-[13px] text-[#FAFAFC] tabular-nums">
                +{priorityACount} <span className="text-[#8C8C96]">prio A</span>
              </div>
            </div>

            <div className="my-2 flex items-center justify-center" aria-hidden="true">
              <svg width="145" height="145" viewBox="0 0 210 210" fill="none">
                {[0, 1, 2, 3, 4].map((i) => (
                  <ellipse
                    key={i}
                    cx="105"
                    cy="105"
                    rx={26 + i * 12}
                    ry={38 + i * 9}
                    stroke="white"
                    strokeOpacity={0.14 + i * 0.09}
                    strokeWidth="0.9"
                  />
                ))}
                <circle cx="105" cy="105" r="3.5" fill="#FFFFFF" />
              </svg>
            </div>

            <div className="flex items-center justify-between text-[11.5px] text-[#8C8C96]">
              <span>Prioridad A · sin web</span>
              <span className="text-[#FAFAFC]">Ver mapa →</span>
            </div>
          </button>

          {/* Right Stack: BLANC + GRIS */}
          <div className="flex flex-col gap-3">
            <button
              type="button"
              onClick={() =>
                onOpenContabilidad ? onOpenContabilidad({ tab: 'ventas' }) : onNavigateTab('clientes')
              }
              className="group flex flex-1 flex-col justify-between rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5 text-left text-[#08080A] transition-transform duration-200 hover:-translate-y-0.5"
            >
              <div className="flex items-center justify-between text-[12px] text-[#8C8C96]">
                <span className="font-medium text-[#08080A]">Pendiente de cobro</span>
                <ArrowUpRight className="h-4 w-4 text-[#08080A]" />
              </div>
              <div className="mt-2 text-[34px] leading-none font-normal tracking-[-0.03em] text-[#000000] tabular-nums">
                {formatEur(pendingCollection, 2)}
              </div>
              <div className="mt-2 flex items-center justify-between text-[11.5px] text-[#52525A]">
                <span>{pendingPaymentsList.length} plazos en Contabilidad</span>
                <span className="font-medium text-[#08080A]">Cobros →</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                onOpenContabilidad ? onOpenContabilidad({ tab: 'domains' }) : onNavigateTab('clientes')
              }
              className="group flex flex-1 flex-col justify-between rounded-2xl border border-[#D4D4DA] bg-[#DCDCE0] p-5 text-left text-[#08080A] transition-transform duration-200 hover:-translate-y-0.5"
            >
              <div className="flex items-center justify-between text-[12px] text-[#52525A]">
                <span className="font-medium text-[#08080A]">Renovaciones 30 días</span>
                <ArrowUpRight className="h-4 w-4 text-[#08080A]" />
              </div>
              <div className="mt-2 text-[36px] leading-none font-normal tracking-[-0.03em] text-[#000000] tabular-nums">
                {renewalAlerts.length}
              </div>
              <div className="mt-2 flex items-center justify-between text-[11.5px] text-[#52525A]">
                <span>Dominios y hosting</span>
                <span className="font-medium text-[#08080A]">Dominios →</span>
              </div>
            </button>
          </div>
        </section>
      </div>

      {/* 3 Workflow Bento Cards */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <div className="flex flex-col justify-between rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5">
          <div>
            <div className="text-[11px] font-semibold tracking-[0.06em] text-[#8C8C96] uppercase">
              01 · Captar
            </div>
            <h2 className="mt-1.5 text-[17px] font-semibold text-[#000000]">
              Mapa comercial de Madrid
            </h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[#52525A]">
              Explora {totalLeads.toLocaleString('es-ES')} negocios por zona, sector y prioridad, actualiza el estado comercial y genera un presupuesto en un clic.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('mapa')}
            className="mt-4 inline-flex items-center gap-2 text-[13px] font-semibold text-[#08080A] hover:underline"
          >
            <span>Abrir mapa de prospección</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-[#E6E6EC] bg-[#FAFAFC] p-5">
          <div>
            <div className="text-[11px] font-semibold tracking-[0.06em] text-[#8C8C96] uppercase">
              02 · Vender
            </div>
            <h2 className="mt-1.5 text-[17px] font-semibold text-[#000000]">
              Presupuestos y archivado directo
            </h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[#52525A]">
              Calcula tarifas, descuentos e IVA con vista previa de Ficha KAIA y crea automáticamente la carpeta en{' '}
              <code className="rounded bg-[#E9E9E9] px-1 font-mono text-[11.5px] text-[#08080A]">
                /GroupKaia/Clientes
              </code>
              .
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('presupuestos')}
            className="mt-4 inline-flex items-center gap-2 text-[13px] font-semibold text-[#08080A] hover:underline"
          >
            <Calculator className="h-3.5 w-3.5" />
            <span>Crear nuevo presupuesto</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-[#08080A] bg-[#000000] p-5 text-white">
          <div>
            <div className="text-[11px] font-semibold tracking-[0.06em] text-[#8C8C96] uppercase">
              03 · Entregar y Facturar
            </div>
            <h2 className="mt-1.5 text-[17px] font-semibold text-white">
              Entregables, bóveda y cobros
            </h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[#E9E9E9]/75">
              Sube entregables y guarda contraseñas cifradas (AES-256-GCM) en la ficha del cliente; factura y controla cobros desde Contabilidad.
            </p>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => onNavigateTab('clientes')}
              className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-white hover:underline"
            >
              <span>Clientes y Bóveda</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            {onOpenContabilidad && (
              <button
                type="button"
                onClick={() => onOpenContabilidad({ tab: 'clients' })}
                className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#E9E9E9] hover:text-white hover:underline"
              >
                <span>Contabilidad 360°</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Monochrome SVG Analytics Row */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5">
          <h3 className="text-[14px] font-semibold text-[#000000]">
            Presupuestos generados por mes
          </h3>
          {monthlyQuoteBars.entries.length === 0 ? (
            <p className="mt-3 text-[12.5px] text-[#8C8C96]">
              Los gráficos aparecerán automáticamente cuando guardes el primer presupuesto.
            </p>
          ) : (
            <div className="mt-4 space-y-2.5">
              {monthlyQuoteBars.entries.map((bar) => (
                <div
                  key={bar.label}
                  className="grid grid-cols-[72px_1fr_92px] items-center gap-3 text-[12px]"
                >
                  <span className="font-mono text-[#52525A] tabular-nums">{bar.label}</span>
                  <div className="h-2.5 overflow-hidden rounded-full bg-[#E9E9E9]">
                    <div
                      className="h-full rounded-full bg-[#000000]"
                      style={{
                        width: `${Math.round((bar.count / monthlyQuoteBars.maxCount) * 100)}%`,
                      }}
                    />
                  </div>
                  <span className="text-right font-medium text-[#08080A] tabular-nums">
                    {bar.count} · {formatEur(bar.total, 0)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5">
          <h3 className="text-[14px] font-semibold text-[#000000]">
            Embudo de prospección ({state.leads.length} negocios)
          </h3>
          <div className="mt-4 flex flex-wrap items-center gap-6">
            <svg width="104" height="104" viewBox="0 0 100 100" className="shrink-0 -rotate-90">
              <circle cx="50" cy="50" r="38" fill="none" stroke="#E9E9E9" strokeWidth="14" />
              {leadStatusSegments.map((seg) => (
                <circle
                  key={seg.status}
                  cx="50"
                  cy="50"
                  r="38"
                  fill="none"
                  stroke={seg.color}
                  strokeWidth="14"
                  strokeDasharray={seg.dashArray}
                  strokeDashoffset={seg.dashOffset}
                />
              ))}
            </svg>
            <div className="grid flex-1 grid-cols-1 gap-1.5 text-[12px] sm:grid-cols-2">
              {leadStatusSegments.map((seg) => (
                <div key={seg.status} className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-[#52525A]">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-xs"
                      style={{ backgroundColor: seg.color }}
                    />
                    <span className="truncate">{seg.label}</span>
                  </span>
                  <span className="font-semibold text-[#000000] tabular-nums">{seg.count}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Real Dynamic Alerts & Source Notice */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <div className="rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[14px] font-semibold text-[#000000]">
              Avisos de cobros y renovaciones
            </h3>
            <span className="text-[11.5px] text-[#8C8C96] tabular-nums">
              {renewalAlerts.length + pendingPaymentsList.length} activos
            </span>
          </div>

          {renewalAlerts.length === 0 && pendingPaymentsList.length === 0 ? (
            <p className="mt-3 text-[13px] text-[#8C8C96]">
              No hay cobros pendientes ni renovaciones vencidas o próximas en los próximos 30 días.
            </p>
          ) : (
            <ul className="mt-3 space-y-2 text-[12.5px]">
              {renewalAlerts.map((r) => (
                <li
                  key={`${r.clienteId}-${r.tipo}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50/70 px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-[#08080A]">
                      {r.nombre} · {r.tipo} ({r.detalle})
                    </div>
                    <div className="text-[11.5px] text-red-700 tabular-nums">
                      {r.daysLeft < 0
                        ? `Vencido hace ${Math.abs(r.daysLeft)} días (${formatDateEs(r.fecha)})`
                        : `Renueva en ${r.daysLeft} días (${formatDateEs(r.fecha)})`}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenContabilidad
                        ? onOpenContabilidad({ tab: 'domains' })
                        : onNavigateTab('clientes')
                    }
                    className="text-[12px] font-semibold text-[#000000] hover:underline shrink-0"
                  >
                    Ver en Dominios
                  </button>
                </li>
              ))}

              {pendingPaymentsList.slice(0, 5).map((p, idx) => (
                <li
                  key={`${p.clienteId}-p-${idx}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium text-[#08080A]">
                      {p.nombre} · {p.concepto}
                    </div>
                    <div className="text-[11.5px] text-[#8C8C96]">Plazo pendiente de cobro</div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenContabilidad
                        ? onOpenContabilidad({
                            tab: 'clients',
                            clientName: p.nombre,
                            projectId: p.clienteId,
                          })
                        : onNavigateTab('clientes')
                    }
                    className="font-semibold text-[#000000] hover:underline tabular-nums shrink-0"
                  >
                    {formatEur(p.importe)}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-2xl border border-[#D4D4DA] bg-[#DCDCE0] p-5 text-[#08080A]">
          <div className="flex items-center gap-2 text-[14px] font-semibold text-[#000000]">
            <Info className="h-4 w-4 text-[#08080A]" />
            <span>Nota sobre fuentes y almacenamiento</span>
          </div>
          <p className="mt-2.5 text-[12.5px] leading-relaxed text-[#52525A]">
            Las comprobaciones web de los 583 locales de Madrid se basan en la ficha pública de Google Maps en la fecha de captura; algunos negocios pueden haber estrenado web o cambiado su enlace en redes recientemente.
          </p>
          <p className="mt-2 text-[12.5px] leading-relaxed text-[#52525A]">
            Toda modificación de estado, presupuesto, entregas y credenciales se guarda cifrada con AES-256-GCM en Central Nube y se sincroniza con Contabilidad.
          </p>
        </div>
      </div>
    </div>
  );
}
