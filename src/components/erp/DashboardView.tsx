import { useEffect, useState } from 'react';
import { apiRequest } from '../../api/client';

interface DashboardData {
  company: {
    nombre: string;
    cifnif: string;
    regimeniva: string;
    codpais: string;
  };
  kpis: {
    salesTotal: number;
    salesCount: number;
    purchaseTotal: number;
    purchaseCount: number;
    pendingReceivables: number;
    pendingReceivablesCount: number;
    estimatedProfit: number;
    salesVsPurchasesPct: number;
  };
  recentDocs: {
    iddoc: number;
    modulo: string;
    tipodoc: string;
    codigo: string;
    fecha: string;
    nombre_sujeto: string;
    total: number;
    pagada: number;
    editable: number;
  }[];
  lowStock: {
    referencia: string;
    descripcion: string;
    stockfis: number;
    reservada: number;
    disponible: number;
  }[];
  overdueReceipts: {
    idrecibo: number;
    codigo_doc: string;
    nombre_sujeto: string;
    importe: number;
    vencimiento: string;
  }[];
  expiringDomains?: {
    id: number;
    dominio: string;
    nombre_cliente: string;
    codcliente: string;
    tipo: 'Dominio' | 'Hosting' | 'Pack';
    proveedor: string;
    fecha_renovacion: string;
    precio_cliente: number;
    daysUntilRenewal: number;
    severity: 'vencido' | 'critico' | 'aviso';
    message: string;
  }[];
  domainSummary?: {
    total: number;
    activeHealthyCount: number;
    expiringSoonCount: number;
    overdueCount: number;
  };
  maintenanceSummary?: {
    month: string;
    totalIncidents: number;
    totalHours: number;
    totalBillableHours: number;
    clientsExceededCount: number;
    totalExcessHours: number;
    totalExcessAmount: number;
    reportsSentCount: number;
    exceededClients: {
      codcliente: string;
      nombre: string;
      horasIncluidas: number;
      horasComputables: number;
      horasExcedidas: number;
      importeExceso: number;
      codigo_factura_exceso: string;
    }[];
  };
}

interface DashboardViewProps {
  onNavigate: (tab: 'sales' | 'purchases' | 'domains' | 'maintenance' | 'warehouse' | 'accounting') => void;
}

export default function DashboardView({ onNavigate }: DashboardViewProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    apiRequest<DashboardData>('/api/erp/dashboard')
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Error cargando dashboard.'));
  }, []);

  if (error) {
    return (
      <div role="alert" className="rounded-2xl border border-[#08080A] bg-[#000000] p-4 text-sm text-white">
        {error}
      </div>
    );
  }

  if (!data) {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-32 animate-pulse rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF]" />
        ))}
      </div>
    );
  }

  const maxBar = Math.max(data.kpis.salesTotal, data.kpis.purchaseTotal, data.kpis.pendingReceivables, 100);

  return (
    <div className="space-y-3 text-[#08080A]">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] px-6 py-4">
        <div>
          <div className="font-mono text-xs text-[#8C8C96]">
            {data.company.nombre} · {data.company.cifnif} · Régimen {data.company.regimeniva}
          </div>
          <h2 className="mt-0.5 text-[22px] font-semibold tracking-[-0.025em] text-[#000000]">
            Panel de control ejecutivo
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('accounting')}
            className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3.5 py-2 text-xs font-medium text-[#08080A] transition-colors hover:bg-[#E9E9E9] whitespace-nowrap shrink-0"
          >
            Libro Diario y PGC
          </button>
          <button
            type="button"
            onClick={() => onNavigate('purchases')}
            className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3.5 py-2 text-xs font-medium text-[#08080A] transition-colors hover:bg-[#E9E9E9] whitespace-nowrap shrink-0"
          >
            Compras
          </button>
          <button
            type="button"
            onClick={() => onNavigate('sales')}
            className="rounded-xl bg-[#000000] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1C1C20] whitespace-nowrap shrink-0"
          >
            + Nueva factura de venta
          </button>
        </div>
      </div>

      {/* 4 Bento KPI Cards: Noir + Blanc + Gris + Blanc */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-col justify-between rounded-2xl border border-[#08080A] bg-[#000000] p-5 text-white">
          <div className="text-xs font-medium text-[#8C8C96]">
            Ventas facturadas ({data.kpis.salesCount})
          </div>
          <div className="mt-3 text-[32px] leading-none font-normal tracking-[-0.03em] tabular-nums">
            {data.kpis.salesTotal.toFixed(2)} €
          </div>
          <div className="mt-2 font-mono text-xs tabular-nums text-[#E9E9E9]/80">
            {data.kpis.salesVsPurchasesPct >= 0 ? '+' : ''}
            {data.kpis.salesVsPurchasesPct}% frente a compras
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5">
          <div className="text-xs font-medium text-[#8C8C96]">
            Compras facturadas ({data.kpis.purchaseCount})
          </div>
          <div className="mt-3 text-[32px] leading-none font-normal tracking-[-0.03em] tabular-nums text-[#000000]">
            {data.kpis.purchaseTotal.toFixed(2)} €
          </div>
          <div className="mt-2 text-xs text-[#52525A]">Facturas de proveedor registradas</div>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-[#D4D4DA] bg-[#DCDCE0] p-5">
          <div className="text-xs font-medium text-[#52525A]">
            Cobros pendientes ({data.kpis.pendingReceivablesCount})
          </div>
          <div className="mt-3 text-[32px] leading-none font-normal tracking-[-0.03em] tabular-nums text-[#000000]">
            {data.kpis.pendingReceivables.toFixed(2)} €
          </div>
          <div className="mt-2 text-xs text-[#52525A]">Recibos de cliente sin liquidar</div>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5">
          <div className="text-xs font-medium text-[#8C8C96]">
            Margen bruto acumulado
          </div>
          <div className="mt-3 text-[32px] leading-none font-normal tracking-[-0.03em] tabular-nums text-[#000000]">
            {data.kpis.estimatedProfit.toFixed(2)} €
          </div>
          <div className="mt-2 text-xs text-[#52525A]">Neto facturado menos coste</div>
        </div>
      </section>

      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-12">
        <section className="overflow-hidden rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] lg:col-span-7">
          <div className="flex items-center justify-between border-b border-[#E6E6EC] px-5 py-3.5">
            <h2 className="text-sm font-semibold text-[#000000]">Últimos documentos comerciales</h2>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="text-xs font-semibold text-[#08080A] hover:underline whitespace-nowrap shrink-0"
            >
              Ver todos
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E6E6EC] bg-[#FAFAFC] font-semibold text-[#8C8C96]">
                  <th className="py-2.5 px-4">Código</th>
                  <th className="py-2.5 px-3">Tipo</th>
                  <th className="py-2.5 px-3">Tercero</th>
                  <th className="py-2.5 px-3">Estado</th>
                  <th className="py-2.5 px-4 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E6EC]">
                {data.recentDocs.map((doc) => (
                  <tr key={doc.iddoc} className="transition-colors hover:bg-[#FAFAFC]">
                    <td className="py-2.5 px-4 font-mono font-semibold text-[#08080A]">{doc.codigo}</td>
                    <td className="py-2.5 px-3 text-[#52525A]">{doc.tipodoc}</td>
                    <td className="py-2.5 px-3 text-[#08080A]">{doc.nombre_sujeto}</td>
                    <td className="py-2.5 px-3">
                      {doc.tipodoc === 'Factura' ? (
                        <span className={doc.pagada ? 'font-semibold text-[#000000]' : 'font-semibold text-[#8C8C96]'}>
                          {doc.pagada ? 'Pagada' : 'Pendiente'}
                        </span>
                      ) : (
                        <span className="text-[#8C8C96]">{doc.editable ? 'Editable' : 'Emitido'}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-[#000000]">
                      {doc.total.toFixed(2)} €
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="space-y-3 lg:col-span-5">
          <div className="overflow-hidden rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF]">
            <div className="border-b border-[#E6E6EC] px-5 py-3.5">
              <h2 className="text-sm font-semibold text-[#000000]">Comparativa de volumen (€)</h2>
            </div>
            <div className="space-y-3.5 p-5 text-xs">
              {[
                { label: 'Ventas', val: data.kpis.salesTotal, color: 'bg-[#000000]' },
                { label: 'Compras', val: data.kpis.purchaseTotal, color: 'bg-[#52525A]' },
                { label: 'Cobro pendiente', val: data.kpis.pendingReceivables, color: 'bg-[#8C8C96]' },
              ].map((bar) => (
                <div key={bar.label} className="space-y-1">
                  <div className="flex justify-between">
                    <span className="font-medium text-[#52525A]">{bar.label}</span>
                    <span className="font-mono font-semibold tabular-nums text-[#000000]">{bar.val.toFixed(2)} €</span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-[#E9E9E9]">
                    <div
                      className={`h-full rounded-full ${bar.color}`}
                      style={{ width: `${Math.min(100, Math.round((bar.val / maxBar) * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            <div className="flex items-center justify-between border-b border-[#E6E6EC] bg-[#FAFAFC] px-5 py-3.5">
              <h2 className="text-[13.5px] font-semibold tracking-[-0.01em] text-[#08080A]">Stock bajo (&le; 5 uds.)</h2>
              <button
                type="button"
                onClick={() => onNavigate('warehouse')}
                className="text-[12px] font-medium text-[#52525A] hover:text-[#000000] hover:underline whitespace-nowrap shrink-0"
              >
                Almacén
              </button>
            </div>
            <div className="p-5">
              {data.lowStock.length === 0 ? (
                <p className="text-[12.5px] text-[#8C8C96]">Todos los artículos con stock disponible suficiente.</p>
              ) : (
                <ul className="divide-y divide-[#E6E6EC] text-[12.5px]">
                  {data.lowStock.map((item) => (
                    <li key={item.referencia} className="flex items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                      <div className="min-w-0">
                        <div className="font-mono font-semibold text-[#08080A]">{item.referencia}</div>
                        <div className="truncate text-[#8C8C96]">{item.descripcion}</div>
                      </div>
                      <span className="shrink-0 font-mono font-semibold tabular-nums text-[#000000]">
                        {item.disponible} disp.
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            <div className="flex items-center justify-between gap-2 border-b border-[#E6E6EC] bg-[#FAFAFC] px-5 py-3.5">
              <h2 className="text-[13.5px] font-semibold tracking-[-0.01em] text-[#08080A]">
                Avisos de caducidad Dominios / Hosting (30d)
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('domains')}
                className="text-[12px] font-medium text-[#52525A] hover:text-[#000000] hover:underline whitespace-nowrap shrink-0"
              >
                Dominios y Hosting
              </button>
            </div>
            <div className="p-5">
              {!data.expiringDomains || data.expiringDomains.length === 0 ? (
                <p className="text-[12.5px] text-[#8C8C96]">
                  Sin dominios ni hostings próximos a caducar en los próximos 30 días.
                </p>
              ) : (
                <ul className="divide-y divide-[#E6E6EC] text-[12.5px]">
                  {data.expiringDomains.slice(0, 5).map((alert) => (
                    <li
                      key={alert.id}
                      className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-mono font-semibold text-[#08080A]">
                          {alert.dominio} · {alert.tipo}
                        </div>
                        <div className="truncate text-[#8C8C96]">
                          {alert.nombre_cliente} · {alert.proveedor}
                        </div>
                      </div>
                      <span
                        className={`shrink-0 font-mono tabular-nums ${
                          alert.severity === 'vencido'
                            ? 'font-bold text-[#000000]'
                            : alert.severity === 'critico'
                              ? 'font-semibold text-[#08080A]'
                              : 'font-medium text-[#52525A]'
                        }`}
                      >
                        {alert.daysUntilRenewal < 0
                          ? `Vencido (${Math.abs(alert.daysUntilRenewal)}d)`
                          : alert.daysUntilRenewal === 0
                            ? 'Caduca hoy'
                            : `En ${alert.daysUntilRenewal}d`}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            <div className="flex items-center justify-between gap-2 border-b border-[#E6E6EC] bg-[#FAFAFC] px-5 py-3.5">
              <h2 className="text-[13.5px] font-semibold tracking-[-0.01em] text-[#08080A]">
                Horas de mantenimiento ({data.maintenanceSummary?.month || 'Mes actual'})
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('maintenance')}
                className="text-[12px] font-medium text-[#52525A] hover:text-[#000000] hover:underline whitespace-nowrap shrink-0"
              >
                Incidencias y Horas
              </button>
            </div>
            <div className="space-y-3 p-5 text-[12.5px]">
              {data.maintenanceSummary ? (
                <>
                  <div className="flex items-center justify-between font-mono tabular-nums text-[#08080A]">
                    <span>
                      {data.maintenanceSummary.totalIncidents} incidencias ·{' '}
                      <strong>{data.maintenanceSummary.totalBillableHours.toFixed(2)} h</strong> computables
                    </span>
                    <span className="font-bold text-[#000000]">
                      +{data.maintenanceSummary.totalExcessAmount.toFixed(2)} € exceso
                    </span>
                  </div>
                  {data.maintenanceSummary.exceededClients.length === 0 ? (
                    <p className="text-[#8C8C96]">
                      Todos los clientes están dentro de su bolsa mensual de horas contratada.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[#E6E6EC]">
                      {data.maintenanceSummary.exceededClients.map((ex) => (
                        <li key={ex.codcliente} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                          <div className="min-w-0">
                            <div className="truncate font-semibold text-[#08080A]">{ex.nombre}</div>
                            <div className="font-mono tabular-nums text-[#8C8C96]">
                              {ex.horasComputables.toFixed(2)} h / {ex.horasIncluidas.toFixed(2)} h incl.
                            </div>
                          </div>
                          <span className="shrink-0 font-mono font-bold tabular-nums text-[#000000]">
                            +{ex.horasExcedidas.toFixed(2)} h ({ex.importeExceso.toFixed(2)} €)
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              ) : (
                <p className="text-[#8C8C96]">Sin datos de mantenimiento registrados.</p>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
