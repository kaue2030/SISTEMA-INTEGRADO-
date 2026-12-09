import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  Download,
  FileText,
  Plus,
  Receipt,
  Search,
  Send,
  Settings,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { api, apiRequest } from '../../api/client';
import {
  MAINTENANCE_ALERT_THRESHOLD_PCT,
  buildClientMaintenanceShareText,
  formatHoursToHm,
  formatMonthLabelEs,
  getMaintenanceProgressState,
  hmToDecimalHours,
  projectMaintenanceHoursPreview,
  type IncidentCategory,
  type IncidentChannel,
  type IncidentStatus,
  type MaintenanceIncidentRecord,
  type MaintenancePlanConfig,
  type MonthlyMaintenanceSummary,
} from '../../utils/maintenanceHours';
import { downloadMaintenanceReportPdf } from '../../utils/maintenanceReportPdf';
import InvoiceTemplateModal, {
  type EnrichedInvoiceDocument,
  type ErpCompanyContext,
  type ErpInvoiceProfileContext,
} from './InvoiceTemplateModal';

export interface MaintenanceClientSummaryRow {
  codcliente: string;
  nombre: string;
  cifnif: string;
  email: string;
  telefono: string;
  ciudad: string;
  plan: MaintenancePlanConfig;
  summary: MonthlyMaintenanceSummary;
  report: {
    estado_envio: string;
    fecha_envio: string;
    codigo_factura_exceso: string;
    observaciones_cierre: string;
  };
}

interface MaintenanceOverviewResponse {
  month: string;
  clientsSummary: MaintenanceClientSummaryRow[];
  incidents: MaintenanceIncidentRecord[];
  totals: {
    totalIncidents: number;
    totalHours: number;
    totalBillableHours: number;
    clientsExceededCount: number;
    totalExcessHours: number;
    totalExcessAmount: number;
    reportsSentCount: number;
  };
}

type MaintSubTab = 'summary' | 'log' | 'report';

const CHANNELS: IncidentChannel[] = ['Teléfono', 'Email', 'WhatsApp', 'Remoto', 'Presencial'];
const CATEGORIES: IncidentCategory[] = [
  'Soporte técnico',
  'Incidencia web',
  'Servidor / Hosting',
  'Actualización',
  'Urgencia',
  'Consulta',
];
const STATUSES: IncidentStatus[] = ['Resuelta', 'En seguimiento', 'Pendiente'];

function shiftMonth(monthYYYYMM: string, delta: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(monthYYYYMM);
  if (!match) return new Date().toISOString().slice(0, 7);
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1 + delta, 1));
  return dt.toISOString().slice(0, 7);
}

export default function MaintenanceHoursView({
  company,
  invoiceProfile,
  currentUserNick,
  initialClientCode,
  onOpenClientWorkspace,
  onDriveMutated,
  onOpenExplorer,
  onStatusMessage,
}: {
  company: ErpCompanyContext;
  invoiceProfile?: ErpInvoiceProfileContext;
  currentUserNick: string;
  initialClientCode?: string;
  onOpenClientWorkspace?: (codcliente: string) => void;
  onDriveMutated?: () => void | Promise<void>;
  onOpenExplorer?: (virtualPath: string) => void;
  onStatusMessage?: (msg: string) => void;
}) {
  const currentMonth = new Date().toISOString().slice(0, 7);
  const today = new Date().toISOString().slice(0, 10);

  const [selectedMonth, setSelectedMonth] = useState(currentMonth);
  const [subTab, setSubTab] = useState<MaintSubTab>('summary');
  const [overview, setOverview] = useState<MaintenanceOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // Filters
  const [clientFilter, setClientFilter] = useState(initialClientCode || '');
  const [logSearch, setLogSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState<'Todos' | IncidentChannel>('Todos');
  const [statusFilter, setStatusFilter] = useState<'Todos' | IncidentStatus>('Todos');

  // Incident Form Modal / Panel
  const [showIncidentForm, setShowIncidentForm] = useState(false);
  const [editingIncidentId, setEditingIncidentId] = useState<number | null>(null);
  const [incidentForm, setIncidentForm] = useState({
    codcliente: initialClientCode || '',
    fecha: today,
    hora_inicio: '10:00',
    hoursPart: 1,
    minutesPart: 0,
    duracion_horas: 1,
    canal: 'Teléfono' as IncidentChannel,
    categoria: 'Soporte técnico' as IncidentCategory,
    titulo: '',
    descripcion: '',
    tecnico: currentUserNick || 'admin',
    estado: 'Resuelta' as IncidentStatus,
    facturable: true,
    visible_cliente: true,
  });

  // Plan Editor
  const [editingPlanClient, setEditingPlanClient] = useState<MaintenanceClientSummaryRow | null>(null);
  const [planDraft, setPlanDraft] = useState({
    activo: true,
    horas_incluidas: 4,
    tarifa_hora_extra: 50,
    cuota_mensual: 0,
    notas_plan: '',
  });

  // Monthly Report Preview & Billing
  const [reportClientCode, setReportClientCode] = useState(initialClientCode || '');
  const [closingNotesDraft, setClosingNotesDraft] = useState('');
  const [includeMonthlyFeeInBill, setIncludeMonthlyFeeInBill] = useState(false);
  const [copiedReport, setCopiedReport] = useState(false);
  const [previewInvoice, setPreviewInvoice] = useState<EnrichedInvoiceDocument | null>(null);

  const loadOverview = useCallback(async (month: string) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await apiRequest<MaintenanceOverviewResponse>(
        `/api/erp/maintenance/overview?month=${encodeURIComponent(month)}`
      );
      setOverview(res);
      if (res.clientsSummary.length > 0) {
        setIncidentForm((prev) =>
          prev.codcliente ? prev : { ...prev, codcliente: res.clientsSummary[0].codcliente }
        );
        setReportClientCode((prev) => {
          if (prev && res.clientsSummary.some((c) => c.codcliente === prev)) return prev;
          const exceeded = res.clientsSummary.find((c) => c.summary.horasExcedidas > 0);
          return exceeded ? exceeded.codcliente : res.clientsSummary[0].codcliente;
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error cargando registro de incidencias.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview(selectedMonth);
  }, [selectedMonth, loadOverview]);

  const selectedReportClient = useMemo(() => {
    if (!overview) return null;
    return (
      overview.clientsSummary.find((c) => c.codcliente === reportClientCode) ||
      overview.clientsSummary[0] ||
      null
    );
  }, [overview, reportClientCode]);

  useEffect(() => {
    if (selectedReportClient) {
      setClosingNotesDraft(selectedReportClient.report.observaciones_cierre || '');
    }
  }, [selectedReportClient]);

  const reportClientIncidents = useMemo(() => {
    if (!overview || !selectedReportClient) return [];
    return overview.incidents
      .filter((i) => i.codcliente === selectedReportClient.codcliente)
      .sort((a, b) => (a.fecha === b.fecha ? a.id - b.id : a.fecha.localeCompare(b.fecha)));
  }, [overview, selectedReportClient]);

  const filteredIncidents = useMemo(() => {
    if (!overview) return [];
    const q = logSearch.trim().toLowerCase();
    return overview.incidents.filter((inc) => {
      if (clientFilter && inc.codcliente !== clientFilter) return false;
      if (channelFilter !== 'Todos' && inc.canal !== channelFilter) return false;
      if (statusFilter !== 'Todos' && inc.estado !== statusFilter) return false;
      if (!q) return true;
      return (
        inc.codigo.toLowerCase().includes(q) ||
        inc.titulo.toLowerCase().includes(q) ||
        inc.descripcion.toLowerCase().includes(q) ||
        inc.nombre_cliente.toLowerCase().includes(q) ||
        inc.tecnico.toLowerCase().includes(q)
      );
    });
  }, [overview, clientFilter, channelFilter, statusFilter, logSearch]);

  const openInvoiceByCode = async (codigo: string) => {
    try {
      const doc = await apiRequest<EnrichedInvoiceDocument>(`/api/erp/documents/by-code/${encodeURIComponent(codigo)}`);
      setPreviewInvoice(doc);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `No se pudo abrir la factura ${codigo}.`);
    }
  };

  const openNewIncidentForClient = (codcliente?: string) => {
    const defaultDate =
      selectedMonth === currentMonth ? today : `${selectedMonth}-01`;
    setEditingIncidentId(null);
    setIncidentForm({
      codcliente: codcliente || clientFilter || overview?.clientsSummary[0]?.codcliente || '',
      fecha: defaultDate,
      hora_inicio: '10:00',
      hoursPart: 1,
      minutesPart: 0,
      duracion_horas: 1,
      canal: 'Teléfono',
      categoria: 'Soporte técnico',
      titulo: '',
      descripcion: '',
      tecnico: currentUserNick || 'admin',
      estado: 'Resuelta',
      facturable: true,
      visible_cliente: true,
    });
    setShowIncidentForm(true);
  };

  const openEditIncident = (inc: MaintenanceIncidentRecord) => {
    const totalMinutes = Math.round(inc.duracion_horas * 60);
    const hoursPart = Math.floor(totalMinutes / 60);
    const minutesPart = totalMinutes % 60;
    setEditingIncidentId(inc.id);
    setIncidentForm({
      codcliente: inc.codcliente,
      fecha: inc.fecha,
      hora_inicio: inc.hora_inicio || '10:00',
      hoursPart,
      minutesPart,
      duracion_horas: inc.duracion_horas,
      canal: inc.canal,
      categoria: inc.categoria,
      titulo: inc.titulo,
      descripcion: inc.descripcion,
      tecnico: inc.tecnico,
      estado: inc.estado,
      facturable: inc.facturable,
      visible_cliente: inc.visible_cliente,
    });
    setShowIncidentForm(true);
  };

  const applyHmToForm = (hours: number, minutes: number) => {
    const safeH = Math.max(0, Math.floor(hours));
    const safeM = Math.max(0, Math.min(59, Math.floor(minutes)));
    setIncidentForm((prev) => ({
      ...prev,
      hoursPart: safeH,
      minutesPart: safeM,
      duracion_horas: hmToDecimalHours(safeH, safeM),
    }));
  };

  const applyPresetMinutes = (totalMinutes: number) => {
    applyHmToForm(Math.floor(totalMinutes / 60), totalMinutes % 60);
  };

  const handleSaveIncident = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await apiRequest<{ ok: boolean; codigo: string }>('/api/erp/maintenance/incidents', {
        method: 'POST',
        body: JSON.stringify({
          ...(editingIncidentId ? { id: editingIncidentId } : {}),
          codcliente: incidentForm.codcliente,
          fecha: incidentForm.fecha,
          hora_inicio: incidentForm.hora_inicio,
          duracion_horas: incidentForm.duracion_horas,
          canal: incidentForm.canal,
          categoria: incidentForm.categoria,
          titulo: incidentForm.titulo,
          descripcion: incidentForm.descripcion,
          tecnico: incidentForm.tecnico,
          estado: incidentForm.estado,
          facturable: incidentForm.facturable,
          visible_cliente: incidentForm.visible_cliente,
        }),
      });
      const incidentMonth = incidentForm.fecha.slice(0, 7);
      setStatusMsg(
        `Incidencia ${res.codigo} ${editingIncidentId ? 'actualizada' : 'registrada'} (${incidentForm.duracion_horas.toFixed(2)} h).`
      );
      setShowIncidentForm(false);
      setEditingIncidentId(null);
      if (incidentMonth !== selectedMonth) {
        setSelectedMonth(incidentMonth);
      } else {
        await loadOverview(selectedMonth);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error guardando incidencia.');
    }
  };

  const handleDeleteIncident = async (inc: MaintenanceIncidentRecord) => {
    setErrorMsg('');
    setStatusMsg('');
    try {
      await apiRequest(`/api/erp/maintenance/incidents/${inc.id}`, { method: 'DELETE' });
      setStatusMsg(`Incidencia ${inc.codigo} eliminada.`);
      await loadOverview(selectedMonth);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error eliminando incidencia.');
    }
  };

  const openPlanEditor = (row: MaintenanceClientSummaryRow) => {
    setEditingPlanClient(row);
    setPlanDraft({
      activo: row.plan.activo,
      horas_incluidas: row.plan.horas_incluidas,
      tarifa_hora_extra: row.plan.tarifa_hora_extra,
      cuota_mensual: row.plan.cuota_mensual,
      notas_plan: row.plan.notas_plan,
    });
  };

  const handleSavePlan = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingPlanClient) return;
    setErrorMsg('');
    setStatusMsg('');
    try {
      await apiRequest(`/api/erp/maintenance/plans/${encodeURIComponent(editingPlanClient.codcliente)}`, {
        method: 'PUT',
        body: JSON.stringify(planDraft),
      });
      setStatusMsg(
        `Bolsa mensual actualizada para ${editingPlanClient.nombre}: ${planDraft.horas_incluidas} h/mes (${planDraft.tarifa_hora_extra} €/h extra).`
      );
      setEditingPlanClient(null);
      await loadOverview(selectedMonth);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error guardando plan de mantenimiento.');
    }
  };

  const handleMarkReportSent = async (
    clientRow: MaintenanceClientSummaryRow,
    nextState: 'Enviado' | 'Borrador'
  ) => {
    setErrorMsg('');
    setStatusMsg('');
    try {
      await apiRequest('/api/erp/maintenance/reports/mark-sent', {
        method: 'POST',
        body: JSON.stringify({
          codcliente: clientRow.codcliente,
          mes: selectedMonth,
          estado_envio: nextState,
          observaciones_cierre: closingNotesDraft,
        }),
      });
      setStatusMsg(
        `Informe de ${formatMonthLabelEs(selectedMonth)} (${clientRow.nombre}) marcado como ${nextState}.`
      );
      await loadOverview(selectedMonth);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error actualizando estado del informe.');
    }
  };

  const handleBillExcess = async (
    clientRow: MaintenanceClientSummaryRow,
    includeMonthlyFee: boolean
  ) => {
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await apiRequest<{ codigo: string; total: number }>(
        '/api/erp/maintenance/reports/bill-excess',
        {
          method: 'POST',
          body: JSON.stringify({
            codcliente: clientRow.codcliente,
            mes: selectedMonth,
            includeMonthlyFee,
          }),
        }
      );
      setStatusMsg(
        `Factura ${res.codigo} emitida en Ventas por ${res.total.toFixed(2)} € (IVA incl.) para ${clientRow.nombre}.`
      );
      await loadOverview(selectedMonth);
      await onDriveMutated?.();
      await openInvoiceByCode(res.codigo);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo facturar el cierre mensual.');
    }
  };

  const handleArchiveReportToTeleDisco = async (clientRow: MaintenanceClientSummaryRow) => {
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await api.erp.archiveMaintenanceReportToTeleDisco({
        codcliente: clientRow.codcliente,
        mes: selectedMonth,
        observaciones_cierre: closingNotesDraft || clientRow.report.observaciones_cierre,
      });
      const msg = `Informe mensual archivado en Central Nube (${res.virtualPath}).`;
      setStatusMsg(msg);
      onStatusMessage?.(msg);
      await onDriveMutated?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo archivar el informe en Central Nube.');
    }
  };

  const handleDownloadReportPdf = (clientRow: MaintenanceClientSummaryRow) => {
    if (!overview) return;
    const incidentsForClient = overview.incidents.filter((i) => i.codcliente === clientRow.codcliente);
    downloadMaintenanceReportPdf({
      companyName: company.nombre,
      companyCif: company.cifnif,
      companyCity: company.ciudad,
      companyCountry: company.codpais,
      companyPhone: company.telefono,
      companyEmail: company.email,
      studioWeb: invoiceProfile?.studioWeb,
      studioHandle: invoiceProfile?.studioHandle,
      clientCode: clientRow.codcliente,
      clientName: clientRow.nombre,
      clientCif: clientRow.cifnif,
      clientEmail: clientRow.email,
      month: selectedMonth,
      generatedAt: today,
      summary: clientRow.summary,
      incidents: incidentsForClient,
      observacionesCierre: closingNotesDraft || clientRow.report.observaciones_cierre,
      codigoFacturaExceso: clientRow.report.codigo_factura_exceso,
    });
    setStatusMsg(`Informe-Mantenimiento-${clientRow.codcliente}-${selectedMonth}.pdf descargado.`);
  };

  const handleCopyReportText = async (clientRow: MaintenanceClientSummaryRow) => {
    if (!overview) return;
    const incidentsForClient = overview.incidents.filter((i) => i.codcliente === clientRow.codcliente);
    const txt = buildClientMaintenanceShareText({
      companyName: company.nombre,
      clientName: clientRow.nombre,
      month: selectedMonth,
      summary: clientRow.summary,
      incidents: incidentsForClient,
    });
    try {
      await navigator.clipboard.writeText(txt);
      setCopiedReport(true);
      setStatusMsg(`Resumen mensual de ${clientRow.nombre} copiado al portapapeles.`);
      setTimeout(() => setCopiedReport(false), 2500);
    } catch {
      setErrorMsg('No se pudo copiar automáticamente; selecciona el texto desde el informe.');
    }
  };

  const visibleClientSummary = useMemo(() => {
    if (!overview) return [];
    if (!clientFilter) return overview.clientsSummary;
    return overview.clientsSummary.filter((c) => c.codcliente === clientFilter);
  }, [overview, clientFilter]);

  const sortedProgressClients = useMemo(() => {
    return [...visibleClientSummary].sort(
      (a, b) => b.summary.porcentajeConsumo - a.summary.porcentajeConsumo
    );
  }, [visibleClientSummary]);

  const alertedOverviewClients = useMemo(() => {
    if (!overview) return [];
    return overview.clientsSummary
      .filter((row) => getMaintenanceProgressState(row.summary).isNearOrOverLimit)
      .sort((a, b) => b.summary.porcentajeConsumo - a.summary.porcentajeConsumo);
  }, [overview]);

  const incidentFormProjection = useMemo(() => {
    if (!showIncidentForm || !overview || !incidentForm.codcliente) return null;
    const row = overview.clientsSummary.find((c) => c.codcliente === incidentForm.codcliente);
    if (!row) return null;
    let baseSummary = row.summary;
    if (editingIncidentId) {
      const existing = overview.incidents.find((i) => i.id === editingIncidentId);
      if (existing && existing.codcliente === incidentForm.codcliente && existing.facturable) {
        baseSummary = {
          ...row.summary,
          horasComputables: Math.max(0, Number((row.summary.horasComputables - existing.duracion_horas).toFixed(2))),
        };
      }
    }
    const delta = incidentForm.facturable ? Number(incidentForm.duracion_horas || 0) : 0;
    const projected = projectMaintenanceHoursPreview(baseSummary, delta);
    return {
      clientName: row.nombre,
      projected,
      progress: getMaintenanceProgressState(projected),
    };
  }, [showIncidentForm, overview, incidentForm.codcliente, incidentForm.duracion_horas, incidentForm.facturable, editingIncidentId]);

  return (
    <div className="space-y-6">
      {/* Cabecera del módulo */}
      <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs text-[#8C8C96] font-mono">
            Control de Horas · Registro de Incidencias e Informe Mensual de Mantenimiento
          </div>
          <h1 className="text-xl font-bold text-[#08080A] mt-0.5 flex items-center gap-2 tracking-tight">
            <Clock className="w-5 h-5 text-[#000000]" />
            <span>Incidencias y horas de mantenimiento</span>
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl overflow-hidden">
            <button
              type="button"
              aria-label="Mes anterior"
              onClick={() => setSelectedMonth((m) => shiftMonth(m, -1))}
              className="p-2 text-[#08080A] hover:bg-[#E9E9E9] transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <label htmlFor="maint-month-input" className="sr-only">
              Mes del informe
            </label>
            <input
              id="maint-month-input"
              type="month"
              value={selectedMonth}
              onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-mono font-semibold text-[#08080A] bg-[#FFFFFF] border-x border-[#E6E6EC] focus:outline-none"
            />
            <button
              type="button"
              aria-label="Mes siguiente"
              onClick={() => setSelectedMonth((m) => shiftMonth(m, 1))}
              className="p-2 text-[#08080A] hover:bg-[#E9E9E9] transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => openNewIncidentForClient()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl whitespace-nowrap shrink-0 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Registrar incidencia</span>
          </button>
        </div>
      </div>

      {/* Subnavegación + filtro por cliente */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E9E9E9] border border-[#E6E6EC] rounded-xl">
          <button
            type="button"
            onClick={() => setSubTab('summary')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
              subTab === 'summary' ? 'bg-[#000000] text-white shadow-sm' : 'text-[#52525A] hover:text-[#08080A] hover:bg-[#FFFFFF]'
            }`}
          >
            Resumen mensual y bolsas ({formatMonthLabelEs(selectedMonth)})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('log')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
              subTab === 'log' ? 'bg-[#000000] text-white shadow-sm' : 'text-[#52525A] hover:text-[#08080A] hover:bg-[#FFFFFF]'
            }`}
          >
            Log de incidencias ({overview?.incidents.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('report')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
              subTab === 'report' ? 'bg-[#000000] text-white shadow-sm' : 'text-[#52525A] hover:text-[#08080A] hover:bg-[#FFFFFF]'
            }`}
          >
            Informe mensual para cliente
          </button>
        </div>

        {subTab !== 'report' && overview && (
          <div className="flex items-center gap-2">
            <label htmlFor="maint-client-filter" className="text-xs font-medium text-[#52525A]">
              Cliente:
            </label>
            <select
              id="maint-client-filter"
              value={clientFilter}
              onChange={(e) => setClientFilter(e.target.value)}
              className="px-3 py-1.5 text-xs bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000]"
            >
              <option value="">Todos los clientes</option>
              {overview.clientsSummary.map((c) => (
                <option key={c.codcliente} value={c.codcliente}>
                  {c.codcliente} · {c.nombre}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {statusMsg && (
        <div className="p-3.5 text-xs font-medium text-[#08080A] bg-[#DCDCE0] border border-[#D4D4DA] rounded-2xl">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="p-3.5 text-xs font-medium text-white bg-[#000000] border border-[#08080A] rounded-2xl">
          {errorMsg}
        </div>
      )}

      {/* Formulario de registro / edición de incidencia */}
      {showIncidentForm && overview && (
        <form
          onSubmit={handleSaveIncident}
          className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
        >
          <div className="px-5 py-3.5 bg-[#000000] text-white flex items-center justify-between gap-3">
            <h2 className="text-xs font-semibold tracking-wide uppercase">
              {editingIncidentId ? 'Editar registro de incidencia' : 'Registrar nueva incidencia y horas atendidas'}
            </h2>
            <button
              type="button"
              onClick={() => {
                setShowIncidentForm(false);
                setEditingIncidentId(null);
              }}
              className="text-xs text-[#A1A1AA] hover:text-white transition-colors"
            >
              Cancelar
            </button>
          </div>

          <div className="p-5 space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="lg:col-span-2">
                <label htmlFor="inc-client" className="block font-medium text-[#08080A] mb-1">
                  Cliente *
                </label>
                <select
                  id="inc-client"
                  required
                  value={incidentForm.codcliente}
                  onChange={(e) => setIncidentForm((p) => ({ ...p, codcliente: e.target.value }))}
                  className="w-full px-3 py-2 bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                >
                  {overview.clientsSummary.map((c) => (
                    <option key={c.codcliente} value={c.codcliente}>
                      {c.codcliente} · {c.nombre} ({c.summary.horasComputables.toFixed(2)}/{c.summary.horasIncluidas.toFixed(2)} h)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="inc-fecha" className="block font-medium text-[#08080A] mb-1">
                  Fecha atención *
                </label>
                <input
                  id="inc-fecha"
                  type="date"
                  required
                  value={incidentForm.fecha}
                  onChange={(e) => setIncidentForm((p) => ({ ...p, fecha: e.target.value }))}
                  className="w-full px-3 py-2 font-mono bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                />
              </div>

              <div>
                <label htmlFor="inc-canal" className="block font-medium text-[#08080A] mb-1">
                  Canal
                </label>
                <select
                  id="inc-canal"
                  value={incidentForm.canal}
                  onChange={(e) => setIncidentForm((p) => ({ ...p, canal: e.target.value as IncidentChannel }))}
                  className="w-full px-3 py-2 bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                >
                  {CHANNELS.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="inc-cat" className="block font-medium text-[#08080A] mb-1">
                  Categoría
                </label>
                <select
                  id="inc-cat"
                  value={incidentForm.categoria}
                  onChange={(e) => setIncidentForm((p) => ({ ...p, categoria: e.target.value as IncidentCategory }))}
                  className="w-full px-3 py-2 bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                >
                  {CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
              <div>
                <label htmlFor="inc-hours-part" className="block font-medium text-[#08080A] mb-1">
                  Horas
                </label>
                <input
                  id="inc-hours-part"
                  type="number"
                  min={0}
                  max={240}
                  value={incidentForm.hoursPart}
                  onChange={(e) => applyHmToForm(Number(e.target.value), incidentForm.minutesPart)}
                  className="w-full px-3 py-2 font-mono tabular-nums bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                />
              </div>

              <div>
                <label htmlFor="inc-mins-part" className="block font-medium text-[#08080A] mb-1">
                  Minutos
                </label>
                <input
                  id="inc-mins-part"
                  type="number"
                  min={0}
                  max={59}
                  step={5}
                  value={incidentForm.minutesPart}
                  onChange={(e) => applyHmToForm(incidentForm.hoursPart, Number(e.target.value))}
                  className="w-full px-3 py-2 font-mono tabular-nums bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                />
              </div>

              <div>
                <label htmlFor="inc-decimal-hours" className="block font-medium text-[#08080A] mb-1">
                  Total decimal (h) *
                </label>
                <input
                  id="inc-decimal-hours"
                  type="number"
                  min={0.05}
                  max={240}
                  step={0.05}
                  required
                  value={incidentForm.duracion_horas}
                  onChange={(e) => {
                    const dec = Math.max(0, Number(e.target.value) || 0);
                    const totalM = Math.round(dec * 60);
                    setIncidentForm((p) => ({
                      ...p,
                      duracion_horas: dec,
                      hoursPart: Math.floor(totalM / 60),
                      minutesPart: totalM % 60,
                    }));
                  }}
                  className="w-full px-3 py-2 font-mono tabular-nums font-semibold bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                />
              </div>

              <div className="lg:col-span-2 flex flex-wrap items-center gap-1.5 pb-0.5">
                <span className="text-[#8C8C96] mr-1">Atajos:</span>
                {[
                  { label: '15m', m: 15 },
                  { label: '30m', m: 30 },
                  { label: '45m', m: 45 },
                  { label: '1h', m: 60 },
                  { label: '1h30', m: 90 },
                  { label: '2h', m: 120 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => applyPresetMinutes(preset.m)}
                    className="px-2.5 py-1.5 text-[11px] font-mono bg-[#FAFAFC] border border-[#E6E6EC] hover:bg-[#E9E9E9] rounded-lg text-[#08080A] transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div>
                <label htmlFor="inc-estado" className="block font-medium text-[#08080A] mb-1">
                  Estado
                </label>
                <select
                  id="inc-estado"
                  value={incidentForm.estado}
                  onChange={(e) => setIncidentForm((p) => ({ ...p, estado: e.target.value as IncidentStatus }))}
                  className="w-full px-3 py-2 bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                >
                  {STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-4 gap-3">
              <div className="lg:col-span-3">
                <label htmlFor="inc-titulo" className="block font-medium text-[#08080A] mb-1">
                  Resumen de la incidencia / intervención *
                </label>
                <input
                  id="inc-titulo"
                  type="text"
                  required
                  value={incidentForm.titulo}
                  onChange={(e) => setIncidentForm((p) => ({ ...p, titulo: e.target.value }))}
                  placeholder="Ej. Error 500 en formulario de contacto tras actualización de servidor"
                  className="w-full px-3 py-2 bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl text-[#08080A] placeholder:text-[#8C8C96] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                />
              </div>

              <div>
                <label htmlFor="inc-tecnico" className="block font-medium text-[#08080A] mb-1">
                  Técnico asignado
                </label>
                <input
                  id="inc-tecnico"
                  type="text"
                  value={incidentForm.tecnico}
                  onChange={(e) => setIncidentForm((p) => ({ ...p, tecnico: e.target.value }))}
                  className="w-full px-3 py-2 font-mono bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                />
              </div>
            </div>

            <div>
              <label htmlFor="inc-desc" className="block font-medium text-[#08080A] mb-1">
                Registro técnico detallado (log de actuaciones enviables al cliente)
              </label>
              <textarea
                id="inc-desc"
                rows={2}
                value={incidentForm.descripcion}
                onChange={(e) => setIncidentForm((p) => ({ ...p, descripcion: e.target.value }))}
                placeholder="Detalle de diagnóstico, solución aplicada y comprobaciones realizadas..."
                className="w-full px-3 py-2 bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl text-[#08080A] placeholder:text-[#8C8C96] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
              />
            </div>

            {incidentFormProjection && incidentFormProjection.projected.horasIncluidas > 0 && (
              <div
                className={`p-3.5 rounded-xl border ${
                  incidentFormProjection.progress.isNearOrOverLimit
                    ? 'bg-[#FEF2F2] border-[#DC2626] text-[#991B1B]'
                    : 'bg-[#FAFAFC] border-[#E6E6EC] text-[#08080A]'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums mb-1.5">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    {incidentFormProjection.progress.isNearOrOverLimit && (
                      <AlertTriangle className="w-3.5 h-3.5 text-[#DC2626] shrink-0" />
                    )}
                    Previsión en bolsa ({incidentFormProjection.clientName}):{' '}
                    {incidentFormProjection.projected.horasComputables.toFixed(2)} /{' '}
                    {incidentFormProjection.projected.horasIncluidas.toFixed(2)} h (
                    {incidentFormProjection.projected.porcentajeConsumo}%)
                  </span>
                  <span className="font-bold">{incidentFormProjection.progress.alertLabel}</span>
                </div>
                <div
                  className={`relative h-2.5 rounded-full overflow-hidden ${
                    incidentFormProjection.progress.isNearOrOverLimit ? 'bg-[#FEE2E2]' : 'bg-[#E9E9E9]'
                  }`}
                >
                  <div
                    className={`h-full transition-all duration-200 ${
                      incidentFormProjection.progress.alertLevel === 'critical'
                        ? 'bg-[#991B1B]'
                        : incidentFormProjection.progress.alertLevel === 'warning'
                          ? 'bg-[#DC2626]'
                          : 'bg-[#52525A]'
                    }`}
                    style={{ width: `${incidentFormProjection.progress.barPercent}%` }}
                  />
                  {incidentFormProjection.progress.thresholdPercent > 0 && (
                    <div
                      aria-hidden="true"
                      className="absolute top-0 bottom-0 w-0.5 bg-[#991B1B]/60"
                      style={{ left: `${incidentFormProjection.progress.thresholdPercent}%` }}
                    />
                  )}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[#E6E6EC]">
              <div className="flex flex-wrap items-center gap-5">
                <label className="inline-flex items-center gap-2 text-[#08080A]">
                  <input
                    type="checkbox"
                    checked={incidentForm.facturable}
                    onChange={(e) => setIncidentForm((p) => ({ ...p, facturable: e.target.checked }))}
                    className="accent-[#000000]"
                  />
                  <span>Computa en bolsa mensual / facturable</span>
                </label>
                <label className="inline-flex items-center gap-2 text-[#08080A]">
                  <input
                    type="checkbox"
                    checked={incidentForm.visible_cliente}
                    onChange={(e) => setIncidentForm((p) => ({ ...p, visible_cliente: e.target.checked }))}
                    className="accent-[#000000]"
                  />
                  <span>Incluir en el informe mensual para enviar al cliente</span>
                </label>
              </div>

              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl transition-colors"
              >
                {editingIncidentId ? 'Guardar cambios' : 'Guardar incidencia'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Editor de bolsa de horas por cliente */}
      {editingPlanClient && (
        <form
          onSubmit={handleSavePlan}
          className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
        >
          <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC] flex items-center justify-between gap-3">
            <h2 className="text-xs font-bold uppercase tracking-[0.06em] text-[#08080A] flex items-center gap-2">
              <Settings className="w-3.5 h-3.5" />
              <span>Configurar bolsa de mantenimiento · {editingPlanClient.nombre}</span>
            </h2>
            <button
              type="button"
              onClick={() => setEditingPlanClient(null)}
              className="text-xs font-medium text-[#52525A] hover:text-[#000000] transition-colors"
            >
              Cerrar
            </button>
          </div>
          <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs items-end">
            <div>
              <label htmlFor="plan-horas" className="block font-medium text-[#08080A] mb-1">
                Horas incluidas / mes
              </label>
              <input
                id="plan-horas"
                type="number"
                min={0}
                step={0.25}
                value={planDraft.horas_incluidas}
                onChange={(e) => setPlanDraft((p) => ({ ...p, horas_incluidas: Number(e.target.value) || 0 }))}
                className="w-full px-3 py-2 font-mono tabular-nums bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
              />
            </div>

            <div>
              <label htmlFor="plan-tarifa" className="block font-medium text-[#08080A] mb-1">
                Tarifa hora extra (€/h)
              </label>
              <input
                id="plan-tarifa"
                type="number"
                min={0}
                step={1}
                value={planDraft.tarifa_hora_extra}
                onChange={(e) => setPlanDraft((p) => ({ ...p, tarifa_hora_extra: Number(e.target.value) || 0 }))}
                className="w-full px-3 py-2 font-mono tabular-nums bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
              />
            </div>

            <div>
              <label htmlFor="plan-cuota" className="block font-medium text-[#08080A] mb-1">
                Cuota fija mensual (€)
              </label>
              <input
                id="plan-cuota"
                type="number"
                min={0}
                step={1}
                value={planDraft.cuota_mensual}
                onChange={(e) => setPlanDraft((p) => ({ ...p, cuota_mensual: Number(e.target.value) || 0 }))}
                className="w-full px-3 py-2 font-mono tabular-nums bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
              />
            </div>

            <div>
              <label htmlFor="plan-notas" className="block font-medium text-[#08080A] mb-1">
                Alcance / SLA del contrato
              </label>
              <input
                id="plan-notas"
                type="text"
                value={planDraft.notas_plan}
                onChange={(e) => setPlanDraft((p) => ({ ...p, notas_plan: e.target.value }))}
                placeholder="Ej. Soporte L-V, copias y urgencias"
                className="w-full px-3 py-2 bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl text-[#08080A] placeholder:text-[#8C8C96] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 text-[#08080A]">
                <input
                  type="checkbox"
                  checked={planDraft.activo}
                  onChange={(e) => setPlanDraft((p) => ({ ...p, activo: e.target.checked }))}
                  className="accent-[#000000]"
                />
                <span>Plan activo</span>
              </label>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl whitespace-nowrap transition-colors"
              >
                Guardar plan
              </button>
            </div>
          </div>
        </form>
      )}

      {loading && !overview ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl animate-pulse" />
          ))}
        </div>
      ) : overview && (
        <>
          {/* TAB 1: RESUMEN MENSUAL Y BOLSAS DE HORAS */}
          {subTab === 'summary' && (
            <div className="space-y-6">
              <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-[#000000] border border-[#08080A] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
                  <div className="px-5 py-3 bg-[#08080A] border-b border-[#1A1A1E] text-xs font-semibold text-[#A1A1AA]">
                    Incidencias atendidas ({formatMonthLabelEs(selectedMonth)})
                  </div>
                  <div className="p-5">
                    <div className="text-2xl font-bold font-mono tabular-nums text-white">
                      {overview.totals.totalIncidents}
                    </div>
                    <div className="text-xs text-[#A1A1AA] font-mono tabular-nums mt-1">
                      {overview.totals.totalHours.toFixed(2)} h totales ({formatHoursToHm(overview.totals.totalHours)})
                    </div>
                  </div>
                </div>

                <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
                  <div className="px-5 py-3 bg-[#FAFAFC] border-b border-[#E6E6EC] text-xs font-semibold text-[#52525A]">
                    Horas computables en bolsa
                  </div>
                  <div className="p-5">
                    <div className="text-2xl font-bold font-mono tabular-nums text-[#08080A]">
                      {overview.totals.totalBillableHours.toFixed(2)} h
                    </div>
                    <div className="text-xs text-[#8C8C96] mt-1">
                      Excluye intervenciones de cortesía
                    </div>
                  </div>
                </div>

                <div
                  className={`border rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden ${
                    alertedOverviewClients.length > 0
                      ? 'bg-[#FEF2F2] border-[#DC2626]'
                      : 'bg-[#FFFFFF] border-[#E6E6EC]'
                  }`}
                >
                  <div
                    className={`px-5 py-3 border-b text-xs font-semibold flex items-center justify-between gap-2 ${
                      alertedOverviewClients.length > 0
                        ? 'bg-[#FEE2E2] border-[#FCA5A5] text-[#991B1B]'
                        : 'bg-[#FAFAFC] border-[#E6E6EC] text-[#52525A]'
                    }`}
                  >
                    <span>Clientes en alerta / superados</span>
                    {alertedOverviewClients.length > 0 && (
                      <AlertTriangle className="w-3.5 h-3.5 text-[#DC2626] shrink-0" />
                    )}
                  </div>
                  <div className="p-5">
                    <div
                      className={`text-2xl font-bold font-mono tabular-nums ${
                        alertedOverviewClients.length > 0 ? 'text-[#991B1B]' : 'text-[#08080A]'
                      }`}
                    >
                      {alertedOverviewClients.length}
                    </div>
                    <div
                      className={`text-xs font-mono tabular-nums mt-1 ${
                        alertedOverviewClients.length > 0 ? 'text-[#B91C1C]' : 'text-[#8C8C96]'
                      }`}
                    >
                      {overview.totals.clientsExceededCount} excedidos ·{' '}
                      {overview.totals.totalExcessHours.toFixed(2)} h extra
                    </div>
                  </div>
                </div>

                <div className="bg-[#DCDCE0] border border-[#D4D4DA] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
                  <div className="px-5 py-3 bg-[#D4D4DA]/60 border-b border-[#C8C8D0] text-xs font-semibold text-[#08080A]">
                    Exceso a facturar / Informes
                  </div>
                  <div className="p-5">
                    <div className="text-2xl font-bold font-mono tabular-nums text-[#000000]">
                      {overview.totals.totalExcessAmount.toFixed(2)} €
                    </div>
                    <div className="text-xs text-[#52525A] font-mono tabular-nums mt-1">
                      {overview.totals.reportsSentCount}/{overview.clientsSummary.length} informes enviados
                    </div>
                  </div>
                </div>
              </section>

              {alertedOverviewClients.length > 0 && (
                <section
                  role="status"
                  aria-label="Alertas de límite de horas de mantenimiento"
                  className="bg-[#FEF2F2] border border-[#DC2626] rounded-2xl px-5 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3"
                >
                  <div className="flex items-start gap-3">
                    <div className="p-2 bg-[#FEE2E2] border border-[#FCA5A5] rounded-xl shrink-0">
                      <AlertTriangle className="w-4 h-4 text-[#DC2626]" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-[#991B1B] uppercase tracking-[0.04em]">
                        Alerta de contrato de mantenimiento (≥ {MAINTENANCE_ALERT_THRESHOLD_PCT}% del límite)
                      </div>
                      <p className="text-xs text-[#7F1D1D] mt-0.5">
                        {alertedOverviewClients.length === 1
                          ? `${alertedOverviewClients[0].nombre} se acerca o supera las horas contratadas en su bolsa mensual.`
                          : `${alertedOverviewClients.length} clientes están cerca o por encima de su límite de horas contratadas este mes.`}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {alertedOverviewClients.map((row) => {
                      const prog = getMaintenanceProgressState(row.summary);
                      return (
                        <button
                          key={row.codcliente}
                          type="button"
                          onClick={() => {
                            setReportClientCode(row.codcliente);
                            setSubTab('report');
                          }}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-mono font-semibold border transition-colors ${
                            prog.alertLevel === 'critical'
                              ? 'bg-[#991B1B] text-white border-[#7F1D1D] hover:bg-[#7F1D1D]'
                              : 'bg-[#DC2626] text-white border-[#B91C1C] hover:bg-[#B91C1C]'
                          }`}
                        >
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span>
                            {row.nombre}: {row.summary.porcentajeConsumo}% ({row.summary.horasComputables.toFixed(2)}/
                            {row.summary.horasIncluidas.toFixed(2)} h)
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Visualización de progreso de contratos de mantenimiento */}
              <section className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
                <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-semibold text-[#08080A]">
                      Progreso de horas contratadas por cliente ({formatMonthLabelEs(selectedMonth)})
                    </h2>
                    <p className="text-[11px] text-[#8C8C96] mt-0.5">
                      Control visual del consumo sobre la bolsa mensual. Al alcanzar el {MAINTENANCE_ALERT_THRESHOLD_PCT}% se activa la alerta roja.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-[#52525A]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#52525A] inline-block" />
                      <span>&lt; {MAINTENANCE_ALERT_THRESHOLD_PCT}% En margen</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[#B91C1C] font-semibold">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#DC2626] inline-block" />
                      <span>≥ {MAINTENANCE_ALERT_THRESHOLD_PCT}% Cerca del límite</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[#991B1B] font-semibold">
                      <span className="w-2.5 h-2.5 rounded-sm bg-[#991B1B] inline-block" />
                      <span>&gt; 100% Superado</span>
                    </span>
                  </div>
                </div>

                {sortedProgressClients.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[#8C8C96]">
                    No hay contratos de mantenimiento para mostrar con este filtro.
                  </div>
                ) : (
                  <div className="p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {sortedProgressClients.map((row) => {
                      const s = row.summary;
                      const progress = getMaintenanceProgressState(s);
                      const isAlert = progress.isNearOrOverLimit;
                      const isCritical = progress.alertLevel === 'critical';
                      return (
                        <div
                          key={row.codcliente}
                          data-alert-state={progress.alertLevel}
                          className={`rounded-2xl border p-4 space-y-3 transition-colors ${
                            isAlert
                              ? 'bg-[#FEF2F2] border-[#DC2626] shadow-xs'
                              : 'bg-[#FAFAFC] border-[#E6E6EC]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-semibold text-xs text-[#08080A] truncate">{row.nombre}</div>
                              <div className="text-[11px] font-mono text-[#8C8C96] mt-0.5">
                                {row.codcliente} · Bolsa {s.horasIncluidas.toFixed(2)} h/mes
                              </div>
                            </div>

                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-mono font-semibold whitespace-nowrap shrink-0 ${
                                isCritical
                                  ? 'bg-[#991B1B] text-white'
                                  : isAlert
                                    ? 'bg-[#DC2626] text-white'
                                    : 'bg-[#DCDCE0] text-[#08080A]'
                              }`}
                            >
                              {isAlert && <AlertTriangle className="w-3 h-3 shrink-0" />}
                              <span>
                                {s.estadoBolsa} · {s.porcentajeConsumo}%
                              </span>
                            </span>
                          </div>

                          <div>
                            <div
                              role="progressbar"
                              aria-label={`Progreso de horas contratadas de ${row.nombre}`}
                              aria-valuenow={Math.round(s.porcentajeConsumo)}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              className={`relative h-3.5 rounded-full overflow-hidden ${
                                isAlert ? 'bg-[#FEE2E2]' : 'bg-[#E9E9E9]'
                              }`}
                            >
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${
                                  isCritical
                                    ? 'bg-[#991B1B]'
                                    : isAlert
                                      ? 'bg-[#DC2626]'
                                      : 'bg-[#52525A]'
                                }`}
                                style={{ width: `${progress.barPercent}%` }}
                              />
                              {progress.thresholdPercent > 0 && (
                                <div
                                  title={`Umbral de alerta ${MAINTENANCE_ALERT_THRESHOLD_PCT}%`}
                                  aria-hidden="true"
                                  className="absolute top-0 bottom-0 w-0.5 bg-[#991B1B]/65"
                                  style={{ left: `${progress.thresholdPercent}%` }}
                                />
                              )}
                            </div>

                            <div className="flex items-center justify-between gap-2 mt-2 text-[11px] font-mono tabular-nums">
                              <span className={isAlert ? 'font-bold text-[#991B1B]' : 'font-semibold text-[#08080A]'}>
                                {s.horasComputables.toFixed(2)} / {s.horasIncluidas.toFixed(2)} h
                              </span>
                              <span className={isAlert ? 'font-semibold text-[#B91C1C]' : 'text-[#8C8C96]'}>
                                {s.horasExcedidas > 0
                                  ? `+${s.horasExcedidas.toFixed(2)} h (${s.importeExceso.toFixed(2)} €)`
                                  : isAlert
                                    ? `¡Solo quedan ${s.horasRestantes.toFixed(2)} h!`
                                    : `Quedan ${s.horasRestantes.toFixed(2)} h`}
                              </span>
                            </div>
                          </div>

                          <div
                            className={`flex items-center justify-between gap-2 pt-2 border-t text-[11px] ${
                              isAlert ? 'border-[#FCA5A5]/60' : 'border-[#E6E6EC]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => openNewIncidentForClient(row.codcliente)}
                              className={`font-semibold hover:underline ${
                                isAlert ? 'text-[#991B1B]' : 'text-[#000000]'
                              }`}
                            >
                              + Registrar horas
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReportClientCode(row.codcliente);
                                setSubTab('report');
                              }}
                              className="text-[#52525A] hover:text-[#08080A] hover:underline font-medium"
                            >
                              Ver informe →
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
                <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC] flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-[#08080A]">
                    Cierre mensual por cliente · Control de bolsas y horas extra ({formatMonthLabelEs(selectedMonth)})
                  </h2>
                  <span className="text-xs text-[#8C8C96]">
                    Compara horas incluidas frente a horas atendidas antes de facturar
                  </span>
                </div>

                {visibleClientSummary.length === 0 ? (
                  <div className="p-8 text-center text-xs text-[#8C8C96]">
                    No hay clientes para mostrar con este filtro.
                  </div>
                ) : (
                  <>
                    <div className="md:hidden divide-y divide-[#E6E6EC]">
                      {visibleClientSummary.map((row) => {
                        const s = row.summary;
                        const progress = getMaintenanceProgressState(s);
                        const exceeded = s.horasExcedidas > 0;
                        const isAlert = progress.isNearOrOverLimit;
                        return (
                          <div
                            key={row.codcliente}
                            className={`p-4 space-y-3 text-xs ${isAlert ? 'bg-[#FEF2F2]/70' : 'bg-[#FFFFFF]'}`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="font-semibold text-[#08080A]">{row.nombre}</div>
                                <div className="text-[11px] font-mono text-[#8C8C96]">
                                  {row.codcliente} · {s.incidentsCount}{' '}
                                  {s.incidentsCount === 1 ? 'incidencia' : 'incidencias'}
                                </div>
                              </div>
                              <div className="text-right font-mono tabular-nums shrink-0">
                                <div className="font-semibold text-[#08080A]">
                                  {s.horasIncluidas.toFixed(2)} h/mes
                                </div>
                                <div className="text-[11px] text-[#8C8C96]">
                                  {s.tarifaHoraExtra.toFixed(2)} €/h extra
                                </div>
                              </div>
                            </div>

                            <div>
                              <div className="flex items-center justify-between gap-2 font-mono tabular-nums text-[11px] mb-1">
                                <span className={`font-semibold whitespace-nowrap ${isAlert ? 'text-[#991B1B]' : 'text-[#08080A]'}`}>
                                  {s.horasComputables.toFixed(2)} h / {s.horasIncluidas.toFixed(2)} h
                                </span>
                                <span
                                  className={`inline-flex items-center gap-1 whitespace-nowrap ${
                                    isAlert ? 'font-bold text-[#DC2626]' : 'text-[#8C8C96]'
                                  }`}
                                >
                                  {isAlert && <AlertTriangle className="w-3 h-3 shrink-0" />}
                                  {s.estadoBolsa} ({s.porcentajeConsumo}%)
                                </span>
                              </div>
                              <div className={`relative h-2.5 rounded-full overflow-hidden ${isAlert ? 'bg-[#FEE2E2]' : 'bg-[#E9E9E9]'}`}>
                                <div
                                  className={`h-full rounded-full ${
                                    progress.alertLevel === 'critical'
                                      ? 'bg-[#991B1B]'
                                      : progress.alertLevel === 'warning'
                                        ? 'bg-[#DC2626]'
                                        : 'bg-[#52525A]'
                                  }`}
                                  style={{ width: `${progress.barPercent}%` }}
                                />
                                {progress.thresholdPercent > 0 && (
                                  <div
                                    aria-hidden="true"
                                    className="absolute top-0 bottom-0 w-0.5 bg-[#991B1B]/60"
                                    style={{ left: `${progress.thresholdPercent}%` }}
                                  />
                                )}
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                              <span className={exceeded ? 'font-bold text-[#08080A]' : 'text-[#8C8C96]'}>
                                {exceeded
                                  ? `Exceso: +${s.horasExcedidas.toFixed(2)} h · ${s.importeExceso.toFixed(2)} €`
                                  : `Disponible: ${s.horasRestantes.toFixed(2)} h`}
                              </span>
                              <span className="text-[#8C8C96]">
                                {row.report.estado_envio === 'Enviado'
                                  ? `Enviado (${row.report.fecha_envio})`
                                  : 'Pendiente'}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => openNewIncidentForClient(row.codcliente)}
                                className="px-2.5 py-1 text-[11px] font-semibold bg-[#FFFFFF] border border-[#E6E6EC] hover:bg-[#E9E9E9] rounded-lg text-[#08080A] transition-colors"
                              >
                                + Horas
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setReportClientCode(row.codcliente);
                                  setSubTab('report');
                                }}
                                className="px-2.5 py-1 text-[11px] font-semibold bg-[#FFFFFF] border border-[#E6E6EC] hover:bg-[#E9E9E9] rounded-lg text-[#52525A] transition-colors"
                              >
                                Ver informe
                              </button>
                              {(exceeded || s.cuotaMensual > 0) && (
                                <button
                                  type="button"
                                  onClick={() => handleBillExcess(row, !exceeded && s.cuotaMensual > 0)}
                                  className="px-2.5 py-1 text-[11px] font-semibold bg-[#000000] text-white hover:bg-[#1A1A1E] rounded-lg transition-colors"
                                >
                                  {exceeded ? 'Facturar exceso' : 'Facturar cuota'}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead className="bg-[#FAFAFC] border-b border-[#E6E6EC] text-[#52525A] font-semibold">
                          <tr>
                            <th className="py-2.5 px-3">Cliente</th>
                            <th className="py-2.5 px-2.5">Plan / Bolsa</th>
                            <th className="py-2.5 px-2.5">Consumo del mes</th>
                            <th className="py-2.5 px-2.5 text-right">Exceso</th>
                            <th className="py-2.5 px-2.5">Informe / Factura</th>
                            <th className="py-2.5 px-3 text-right">Acciones</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E6E6EC]">
                          {visibleClientSummary.map((row) => {
                            const s = row.summary;
                            const progress = getMaintenanceProgressState(s);
                            const exceeded = s.horasExcedidas > 0;
                            const isAlert = progress.isNearOrOverLimit;
                            return (
                              <tr
                                key={row.codcliente}
                                className={
                                  isAlert
                                    ? 'bg-[#FEF2F2]/65 hover:bg-[#FEE2E2]/65 transition-colors'
                                    : 'even:bg-[#FAFAFC] hover:bg-[#E9E9E9]/50 transition-colors'
                                }
                              >
                                <td className="py-3 px-3 max-w-[185px]">
                                  <div className="font-semibold text-[#08080A] leading-snug">
                                    {onOpenClientWorkspace ? (
                                      <button
                                        type="button"
                                        onClick={() => onOpenClientWorkspace(row.codcliente)}
                                        className="hover:underline text-left"
                                      >
                                        {row.nombre}
                                      </button>
                                    ) : (
                                      row.nombre
                                    )}
                                  </div>
                                  <div className="text-[#8C8C96] font-mono text-[11px] mt-0.5">
                                    {row.codcliente} · {s.incidentsCount}{' '}
                                    {s.incidentsCount === 1 ? 'incidencia' : 'incidencias'}
                                  </div>
                                </td>

                                <td className="py-3 px-2.5 font-mono tabular-nums whitespace-nowrap">
                                  <div className="font-semibold text-[#08080A]">
                                    {s.horasIncluidas.toFixed(2)} h/mes
                                  </div>
                                  <div className="text-[#8C8C96] text-[11px]">
                                    {s.tarifaHoraExtra.toFixed(2)} €/h extra
                                    {s.cuotaMensual > 0 ? ` · ${s.cuotaMensual.toFixed(0)} €` : ''}
                                  </div>
                                </td>

                                <td className="py-3 px-2.5 min-w-[215px]">
                                  <div className="flex items-center justify-between gap-2 font-mono tabular-nums text-[11px] mb-1">
                                    <span className={`font-semibold whitespace-nowrap ${isAlert ? 'text-[#991B1B]' : 'text-[#08080A]'}`}>
                                      {s.horasComputables.toFixed(2)}/{s.horasIncluidas.toFixed(2)} h
                                    </span>
                                    <span
                                      className={`inline-flex items-center gap-1 whitespace-nowrap ${
                                        isAlert ? 'font-bold text-[#DC2626]' : 'text-[#8C8C96]'
                                      }`}
                                    >
                                      {isAlert && <AlertTriangle className="w-3 h-3 shrink-0" />}
                                      {s.estadoBolsa} ({s.porcentajeConsumo}%)
                                    </span>
                                  </div>
                                  <div className={`relative h-2.5 rounded-full overflow-hidden ${isAlert ? 'bg-[#FEE2E2]' : 'bg-[#E9E9E9]'}`}>
                                    <div
                                      className={`h-full rounded-full ${
                                        progress.alertLevel === 'critical'
                                          ? 'bg-[#991B1B]'
                                          : progress.alertLevel === 'warning'
                                            ? 'bg-[#DC2626]'
                                            : 'bg-[#52525A]'
                                      }`}
                                      style={{ width: `${progress.barPercent}%` }}
                                    />
                                    {progress.thresholdPercent > 0 && (
                                      <div
                                        aria-hidden="true"
                                        className="absolute top-0 bottom-0 w-0.5 bg-[#991B1B]/60"
                                        style={{ left: `${progress.thresholdPercent}%` }}
                                      />
                                    )}
                                  </div>
                                </td>

                                <td className="py-3 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                                  {exceeded ? (
                                    <div>
                                      <div className="font-bold text-[#08080A]">
                                        +{s.horasExcedidas.toFixed(2)} h · {s.importeExceso.toFixed(2)} €
                                      </div>
                                      <div className="text-[11px] text-[#8C8C96]">
                                        Supera bolsa
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="text-[#8C8C96]">
                                      <div>0.00 €</div>
                                      <div className="text-[11px]">Quedan {s.horasRestantes.toFixed(2)} h</div>
                                    </div>
                                  )}
                                </td>

                                <td className="py-3 px-2.5 whitespace-nowrap">
                                  <div className="text-[#08080A] font-medium">
                                    {row.report.estado_envio === 'Enviado'
                                      ? `Enviado (${row.report.fecha_envio})`
                                      : 'Pendiente envío'}
                                  </div>
                                  <div className="text-[11px] font-mono text-[#8C8C96]">
                                    {row.report.codigo_factura_exceso ? (
                                      <button
                                        type="button"
                                        onClick={() => openInvoiceByCode(row.report.codigo_factura_exceso)}
                                        className="text-[#08080A] font-semibold hover:underline"
                                      >
                                        {row.report.codigo_factura_exceso}
                                      </button>
                                    ) : exceeded ? (
                                      'Sin facturar'
                                    ) : (
                                      'En cuota'
                                    )}
                                  </div>
                                </td>

                                <td className="py-3 px-3 text-right whitespace-nowrap">
                                  <div className="inline-flex flex-col items-end gap-1.5">
                                    <div className="inline-flex items-center gap-2.5 text-[11px]">
                                      <button
                                        type="button"
                                        onClick={() => openNewIncidentForClient(row.codcliente)}
                                        className="text-[#08080A] hover:underline font-semibold"
                                      >
                                        + Horas
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setReportClientCode(row.codcliente);
                                          setSubTab('report');
                                        }}
                                        className="text-[#52525A] hover:text-[#08080A] hover:underline font-semibold"
                                      >
                                        Informe
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => openPlanEditor(row)}
                                        className="text-[#8C8C96] hover:text-[#08080A] hover:underline"
                                      >
                                        Plan
                                      </button>
                                    </div>
                                    {(exceeded || s.cuotaMensual > 0) && (
                                      <button
                                        type="button"
                                        onClick={() => handleBillExcess(row, !exceeded && s.cuotaMensual > 0)}
                                        className="px-2.5 py-1 text-[11px] font-semibold bg-[#000000] text-white hover:bg-[#1A1A1E] rounded-lg transition-colors"
                                      >
                                        {exceeded ? 'Facturar exceso' : 'Facturar cuota'}
                                      </button>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </section>
            </div>
          )}

          {/* TAB 2: LOG CRONOLÓGICO DE INCIDENCIAS */}
          {subTab === 'log' && (
            <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
              <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC] flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-sm font-semibold text-[#08080A]">
                  Registro cronológico de incidencias · {formatMonthLabelEs(selectedMonth)} ({filteredIncidents.length})
                </h2>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#8C8C96] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <label htmlFor="maint-log-search" className="sr-only">
                      Buscar en el log de incidencias
                    </label>
                    <input
                      id="maint-log-search"
                      type="text"
                      value={logSearch}
                      onChange={(e) => setLogSearch(e.target.value)}
                      placeholder="Buscar incidencia o técnico..."
                      className="pl-8 pr-3 py-1.5 text-xs bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl w-52 text-[#08080A] placeholder:text-[#8C8C96] focus:outline-none focus:border-[#000000]"
                    />
                  </div>

                  <select
                    aria-label="Filtrar por canal"
                    value={channelFilter}
                    onChange={(e) => setChannelFilter(e.target.value as 'Todos' | IncidentChannel)}
                    className="px-2.5 py-1.5 text-xs bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000]"
                  >
                    <option value="Todos">Todos los canales</option>
                    {CHANNELS.map((ch) => (
                      <option key={ch} value={ch}>
                        {ch}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filtrar por estado"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as 'Todos' | IncidentStatus)}
                    className="px-2.5 py-1.5 text-xs bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000]"
                  >
                    <option value="Todos">Todos los estados</option>
                    {STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {filteredIncidents.length === 0 ? (
                <div className="p-8 text-center space-y-3">
                  <p className="text-xs text-[#8C8C96]">
                    No hay incidencias registradas en {formatMonthLabelEs(selectedMonth)} con este filtro.
                  </p>
                  <button
                    type="button"
                    onClick={() => openNewIncidentForClient()}
                    className="px-3.5 py-2 text-xs font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl transition-colors"
                  >
                    + Registrar primera incidencia
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-[#FAFAFC] border-b border-[#E6E6EC] text-[#52525A] font-semibold">
                      <tr>
                        <th className="py-2.5 px-4">Fecha / Código</th>
                        <th className="py-2.5 px-3">Cliente</th>
                        <th className="py-2.5 px-3">Canal / Tipo</th>
                        <th className="py-2.5 px-3">Incidencia y detalle de resolución</th>
                        <th className="py-2.5 px-3 text-right">Tiempo</th>
                        <th className="py-2.5 px-3">Cómputo</th>
                        <th className="py-2.5 px-4 text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E6E6EC]">
                      {filteredIncidents.map((inc) => (
                        <tr key={inc.id} className="even:bg-[#FAFAFC] hover:bg-[#E9E9E9]/50 transition-colors">
                          <td className="py-2.5 px-4 font-mono whitespace-nowrap">
                            <div className="font-semibold text-[#08080A]">{inc.fecha}</div>
                            <div className="text-[11px] text-[#8C8C96]">{inc.codigo}</div>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-medium text-[#08080A]">{inc.nombre_cliente}</div>
                            <div className="text-[11px] font-mono text-[#8C8C96]">
                              {inc.codcliente} · {inc.tecnico}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <div className="text-[#08080A] font-medium">{inc.canal}</div>
                            <div className="text-[11px] text-[#8C8C96]">{inc.categoria}</div>
                          </td>
                          <td className="py-2.5 px-3 max-w-md">
                            <div className="font-semibold text-[#08080A]">{inc.titulo}</div>
                            {inc.descripcion && (
                              <div className="text-[#52525A] line-clamp-2 mt-0.5">{inc.descripcion}</div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                            <div className="font-bold text-[#08080A]">{inc.duracion_horas.toFixed(2)} h</div>
                            <div className="text-[11px] text-[#8C8C96]">{formatHoursToHm(inc.duracion_horas)}</div>
                          </td>
                          <td className="py-2.5 px-3 text-[11px] whitespace-nowrap">
                            <div className="font-medium text-[#08080A]">
                              {inc.facturable ? 'Computable' : 'Cortesía (0 €)'} · {inc.estado}
                            </div>
                            <div className="text-[#8C8C96]">
                              {inc.visible_cliente ? 'Visible en informe' : 'Solo uso interno'}
                            </div>
                          </td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2.5">
                              <button
                                type="button"
                                onClick={() => openEditIncident(inc)}
                                className="font-semibold text-[#08080A] hover:underline"
                              >
                                Editar
                              </button>
                              <button
                                type="button"
                                aria-label={`Eliminar ${inc.codigo}`}
                                onClick={() => handleDeleteIncident(inc)}
                                className="text-[#8C8C96] hover:text-[#08080A] transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: INFORME MENSUAL DE MANTENIMIENTO PARA ENVIAR AL CLIENTE */}
          {subTab === 'report' && selectedReportClient && (
            <div className="space-y-5">
              {/* Barra de control del informe */}
              <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 flex flex-wrap items-end justify-between gap-4">
                <div className="flex flex-wrap items-end gap-4">
                  <div>
                    <label htmlFor="report-client-select" className="block text-xs font-medium text-[#52525A] mb-1">
                      Cliente del informe
                    </label>
                    <select
                      id="report-client-select"
                      value={selectedReportClient.codcliente}
                      onChange={(e) => setReportClientCode(e.target.value)}
                      className="px-3 py-2 text-xs bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl text-[#08080A] min-w-[260px] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                    >
                      {overview.clientsSummary.map((c) => (
                        <option key={c.codcliente} value={c.codcliente}>
                          {c.codcliente} · {c.nombre} ({c.summary.horasComputables.toFixed(2)}/{c.summary.horasIncluidas.toFixed(2)} h)
                        </option>
                      ))}
                    </select>
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs text-[#52525A] pb-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeMonthlyFeeInBill}
                      onChange={(e) => setIncludeMonthlyFeeInBill(e.target.checked)}
                      className="accent-[#000000]"
                    />
                    <span>
                      Incluir cuota fija ({selectedReportClient.summary.cuotaMensual.toFixed(2)} €) al facturar
                    </span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleDownloadReportPdf(selectedReportClient)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#08080A] bg-[#FFFFFF] border border-[#08080A] hover:bg-[#E9E9E9] rounded-xl whitespace-nowrap transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Descargar PDF informe</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleArchiveReportToTeleDisco(selectedReportClient)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#27272A] hover:bg-[#000000] rounded-xl whitespace-nowrap transition-colors"
                  >
                    <UploadCloud className="w-3.5 h-3.5" />
                    <span>Archivar PDF en Central Nube</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCopyReportText(selectedReportClient)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#08080A] bg-[#FFFFFF] border border-[#E6E6EC] hover:bg-[#E9E9E9] rounded-xl whitespace-nowrap transition-colors"
                  >
                    {copiedReport ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedReport ? 'Copiado' : 'Copiar texto para enviar'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      handleMarkReportSent(
                        selectedReportClient,
                        selectedReportClient.report.estado_envio === 'Enviado' ? 'Borrador' : 'Enviado'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#08080A] bg-[#DCDCE0] border border-[#D4D4DA] hover:bg-[#D4D4DA] rounded-xl whitespace-nowrap transition-colors"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>
                      {selectedReportClient.report.estado_envio === 'Enviado'
                        ? 'Reabrir borrador'
                        : 'Marcar como enviado'}
                    </span>
                  </button>

                  {(selectedReportClient.summary.horasExcedidas > 0 ||
                    (includeMonthlyFeeInBill && selectedReportClient.summary.cuotaMensual > 0)) && (
                    <button
                      type="button"
                      onClick={() => handleBillExcess(selectedReportClient, includeMonthlyFeeInBill)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl whitespace-nowrap transition-colors"
                    >
                      <Receipt className="w-3.5 h-3.5" />
                      <span>Facturar cierre / exceso</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Documento editorial de Informe Mensual (Log listo para enviar al cliente) */}
              <article className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
                <div className="px-6 py-5 border-b border-[#E6E6EC] bg-[#FAFAFC] flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-[11px] font-mono uppercase tracking-[0.06em] text-[#8C8C96]">
                      Registro oficial de soporte · {company.nombre} · CIF {company.cifnif}
                    </div>
                    <h2 className="text-2xl font-bold text-[#08080A] tracking-tight">
                      Informe mensual de mantenimiento · {formatMonthLabelEs(selectedMonth)}
                    </h2>
                    <p className="text-xs text-[#52525A]">
                      Cliente: <strong className="text-[#08080A]">{selectedReportClient.nombre}</strong> ({selectedReportClient.cifnif})
                      {selectedReportClient.email ? ` · ${selectedReportClient.email}` : ''}
                    </p>
                  </div>

                  <div className="text-right font-mono text-xs space-y-1">
                    <div className="text-[#8C8C96]">
                      Estado envío:{' '}
                      <strong className="text-[#08080A]">
                        {selectedReportClient.report.estado_envio === 'Enviado'
                          ? `Enviado (${selectedReportClient.report.fecha_envio})`
                          : 'Borrador interno'}
                      </strong>
                    </div>
                    {selectedReportClient.report.codigo_factura_exceso && (
                      <div>
                        <button
                          type="button"
                          onClick={() => openInvoiceByCode(selectedReportClient.report.codigo_factura_exceso)}
                          className="text-[#08080A] font-semibold underline"
                        >
                          Factura vinculada: {selectedReportClient.report.codigo_factura_exceso}
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* 4 bloques de resumen de horas */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-b border-[#E6E6EC] divide-y sm:divide-y-0 sm:divide-x divide-[#E6E6EC]">
                  <div className="p-4">
                    <div className="text-[11px] font-mono uppercase text-[#8C8C96]">Horas incluidas en plan</div>
                    <div className="text-xl font-bold font-mono tabular-nums text-[#08080A] mt-1">
                      {selectedReportClient.summary.horasIncluidas.toFixed(2)} h
                    </div>
                    <div className="text-xs text-[#8C8C96] mt-0.5">
                      {formatHoursToHm(selectedReportClient.summary.horasIncluidas)} · Tarifa extra{' '}
                      {selectedReportClient.summary.tarifaHoraExtra.toFixed(2)} €/h
                    </div>
                  </div>

                  <div className="p-4">
                    <div className="text-[11px] font-mono uppercase text-[#8C8C96]">Horas atendidas computables</div>
                    <div className="text-xl font-bold font-mono tabular-nums text-[#08080A] mt-1">
                      {selectedReportClient.summary.horasComputables.toFixed(2)} h
                    </div>
                    <div className="text-xs text-[#8C8C96] mt-0.5">
                      {formatHoursToHm(selectedReportClient.summary.horasComputables)} · Cortesía:{' '}
                      {selectedReportClient.summary.horasCortesia.toFixed(2)} h
                    </div>
                  </div>

                  {(() => {
                    const reportProgress = getMaintenanceProgressState(selectedReportClient.summary);
                    const isReportAlert = reportProgress.isNearOrOverLimit;
                    return (
                      <div className={`p-4 ${isReportAlert ? 'bg-[#FEF2F2]' : ''}`}>
                        <div className="flex items-center justify-between gap-2">
                          <div className={`text-[11px] font-mono uppercase ${isReportAlert ? 'text-[#991B1B] font-semibold' : 'text-[#8C8C96]'}`}>
                            Balance de bolsa
                          </div>
                          {isReportAlert && <AlertTriangle className="w-3.5 h-3.5 text-[#DC2626]" />}
                        </div>
                        <div className={`text-xl font-bold font-mono tabular-nums mt-1 ${isReportAlert ? 'text-[#991B1B]' : 'text-[#08080A]'}`}>
                          {selectedReportClient.summary.horasExcedidas > 0
                            ? `+${selectedReportClient.summary.horasExcedidas.toFixed(2)} h exceso`
                            : `${selectedReportClient.summary.horasRestantes.toFixed(2)} h libres`}
                        </div>
                        <div className={`h-2 rounded-full overflow-hidden mt-2 ${isReportAlert ? 'bg-[#FEE2E2]' : 'bg-[#E9E9E9]'}`}>
                          <div
                            className={`h-full rounded-full ${
                              reportProgress.alertLevel === 'critical'
                                ? 'bg-[#991B1B]'
                                : reportProgress.alertLevel === 'warning'
                                  ? 'bg-[#DC2626]'
                                  : 'bg-[#52525A]'
                            }`}
                            style={{ width: `${reportProgress.barPercent}%` }}
                          />
                        </div>
                        <div className={`text-xs mt-1 ${isReportAlert ? 'text-[#B91C1C] font-semibold' : 'text-[#8C8C96]'}`}>
                          Consumo: {selectedReportClient.summary.porcentajeConsumo}% ({selectedReportClient.summary.estadoBolsa})
                        </div>
                      </div>
                    );
                  })()}

                  <div className={`p-4 ${selectedReportClient.summary.horasExcedidas > 0 ? 'bg-[#991B1B] text-[#FFFFFF]' : 'bg-[#FAFAFC]'}`}>
                    <div className={`text-[11px] font-mono uppercase ${selectedReportClient.summary.horasExcedidas > 0 ? 'text-[#FEE2E2]' : 'text-[#8C8C96]'}`}>
                      Importe horas adicionales
                    </div>
                    <div className="text-xl font-bold font-mono tabular-nums mt-1">
                      {selectedReportClient.summary.importeExceso.toFixed(2)} €
                    </div>
                    <div className={`text-xs mt-0.5 ${selectedReportClient.summary.horasExcedidas > 0 ? 'text-[#FEE2E2]' : 'text-[#8C8C96]'}`}>
                      {selectedReportClient.summary.horasExcedidas > 0
                        ? 'Base imponible adicional (sin IVA)'
                        : 'Sin cargos adicionales este mes'}
                    </div>
                  </div>
                </div>

                {/* Tabla cronológica de log visible al cliente */}
                <div className="p-6 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-[0.06em] text-[#08080A] flex items-center gap-2">
                      <FileText className="w-4 h-4" />
                      <span>Detalle cronológico de incidencias y actuaciones (Log para el cliente)</span>
                    </h3>
                    <button
                      type="button"
                      onClick={() => openNewIncidentForClient(selectedReportClient.codcliente)}
                      className="text-xs font-semibold text-[#08080A] hover:underline"
                    >
                      + Añadir incidencia a este informe
                    </button>
                  </div>

                  {reportClientIncidents.filter((i) => i.visible_cliente).length === 0 ? (
                    <div className="p-6 bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl text-xs text-[#8C8C96] text-center">
                      No hay incidencias marcadas como visibles para el cliente en {formatMonthLabelEs(selectedMonth)}.
                    </div>
                  ) : (
                    <div className="overflow-x-auto border border-[#E6E6EC] rounded-xl">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead className="bg-[#FAFAFC] border-b border-[#E6E6EC] text-[#52525A] font-semibold">
                          <tr>
                            <th className="py-2.5 px-3">Fecha / Ref.</th>
                            <th className="py-2.5 px-3">Canal / Categoría</th>
                            <th className="py-2.5 px-3">Actuación registrada</th>
                            <th className="py-2.5 px-3">Estado</th>
                            <th className="py-2.5 px-3 text-right">Duración</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E6E6EC]">
                          {reportClientIncidents
                            .filter((i) => i.visible_cliente)
                            .map((inc) => (
                              <tr key={inc.id} className="even:bg-[#FAFAFC]">
                                <td className="py-2.5 px-3 font-mono whitespace-nowrap">
                                  <div className="font-semibold text-[#08080A]">{inc.fecha}</div>
                                  <div className="text-[11px] text-[#8C8C96]">{inc.codigo}</div>
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap">
                                  <div className="text-[#08080A] font-medium">{inc.canal}</div>
                                  <div className="text-[11px] text-[#8C8C96]">{inc.categoria}</div>
                                </td>
                                <td className="py-2.5 px-3">
                                  <div className="font-semibold text-[#08080A]">
                                    {inc.titulo}
                                    {!inc.facturable && (
                                      <span className="ml-2 text-[11px] font-mono text-[#8C8C96]">
                                        [Cortesía sin cargo]
                                      </span>
                                    )}
                                  </div>
                                  {inc.descripcion && (
                                    <div className="text-[#52525A] mt-0.5">{inc.descripcion}</div>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-[#52525A] whitespace-nowrap">{inc.estado}</td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                                  <div className="font-bold text-[#08080A]">{inc.duracion_horas.toFixed(2)} h</div>
                                  <div className="text-[11px] text-[#8C8C96]">{formatHoursToHm(inc.duracion_horas)}</div>
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <div className="pt-2">
                    <label htmlFor="report-closing-notes" className="block text-xs font-medium text-[#52525A] mb-1">
                      Observaciones finales para el cliente (se incluyen en el PDF)
                    </label>
                    <input
                      id="report-closing-notes"
                      type="text"
                      value={closingNotesDraft}
                      onChange={(e) => setClosingNotesDraft(e.target.value)}
                      placeholder="Ej. Mes cerrado sin incidencias críticas pendientes. Se adjunta detalle de horas adicionales."
                      className="w-full px-3 py-2 text-xs bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl text-[#08080A] placeholder:text-[#8C8C96] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                    />
                  </div>
                </div>
              </article>
            </div>
          )}
        </>
      )}

      <InvoiceTemplateModal
        doc={previewInvoice}
        company={company}
        invoiceProfile={invoiceProfile}
        onArchived={() => onDriveMutated?.()}
        onOpenExplorer={onOpenExplorer}
        onStatusMessage={onStatusMessage}
        onClose={() => setPreviewInvoice(null)}
      />
    </div>
  );
}
