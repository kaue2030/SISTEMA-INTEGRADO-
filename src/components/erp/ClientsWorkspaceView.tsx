import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Building2,
  Clock,
  Download,
  Eye,
  FileCheck2,
  FileText,
  Folder,
  FolderOpen,
  Globe,
  KeyRound,
  Plus,
  Receipt,
  Search,
  Trash2,
  Truck,
  Upload,
  UploadCloud,
  Users,
} from 'lucide-react';
import { api, apiRequest, type ClientDriveTreePayload } from '../../api/client';
import { buildProjectDriveRoot } from '../../core/groupKaiaEngine';
import type { KaiaContractKind } from '../../utils/contractPdf';
import { resolveErpClientCodeForProject } from '../groupkaia/kaiaHelpers';
import {
  calculateDocument,
  validateSpainCif,
  validateSpainDniNie,
  type RegimenIVA,
  type TaxMethod,
} from '../../utils/facturascriptsMath';
import { downloadDocumentPdf } from '../../utils/invoicePdf';
import {
  formatHoursToHm,
  formatMonthLabelEs,
  type MaintenanceIncidentRecord,
} from '../../utils/maintenanceHours';
import { downloadMaintenanceReportPdf } from '../../utils/maintenanceReportPdf';
import InvoiceTemplateModal, {
  toPdfDocumentInput,
  type EnrichedInvoiceDocument,
  type ErpCompanyContext,
  type ErpInvoiceProfileContext,
} from './InvoiceTemplateModal';
import type { MaintenanceClientSummaryRow } from './MaintenanceHoursView';

interface ClientSummaryItem {
  codcliente: string;
  nombre: string;
  cifnif: string;
  kaia_project_id?: string;
  regimeniva: RegimenIVA;
  codpago: string;
  riesgomax: number;
  riesgoActual: number;
  email: string;
  telefono: string;
  ciudad: string;
  invoicesCount: number;
  albaranesCount: number;
  pedidosCount: number;
  presupuestosCount: number;
  purchasesCount: number;
  suppliersCount: number;
  domainsCount: number;
  totalVentas: number;
  totalCompras: number;
}

interface ClientSupplierEntry {
  key: string;
  codproveedor: string;
  nombre: string;
  cifnif: string;
  regimeniva: string;
  ciudad: string;
  email: string;
  telefono: string;
  services: string[];
  invoicesCount: number;
  totalSpent: number;
}

interface ClientDomainItem {
  id: number;
  tipo: string;
  dominio: string;
  proveedor: string;
  codproveedor: string;
  plan_servicio: string;
  fecha_compra: string;
  fecha_renovacion: string;
  coste_compra: number;
  precio_cliente: number;
  periodicidad: string;
  estado: string;
  codigo_factura_compra: string;
  codigo_factura_venta: string;
}

interface ClientReceiptItem {
  idrecibo: number;
  modulo: 'sales' | 'purchase';
  codigo_doc: string;
  numero: number;
  codsujeto: string;
  nombre_sujeto: string;
  importe: number;
  fecha: string;
  vencimiento: string;
  pagado: number;
  fechapago: string | null;
}

interface DocumentRow extends EnrichedInvoiceDocument {
  editable: number;
  pagada: number;
  observaciones: string;
  codcliente_relacionado?: string;
  nombre_cliente_relacionado?: string;
}

interface ClientWorkspacePayload {
  client: ClientSummaryItem;
  salesDocs: DocumentRow[];
  purchaseDocs: DocumentRow[];
  suppliers: ClientSupplierEntry[];
  domains: ClientDomainItem[];
  receipts: ClientReceiptItem[];
  driveTree?: ClientDriveTreePayload;
  maintenance?: {
    month: string;
    planAndSummary: MaintenanceClientSummaryRow | null;
    incidents: MaintenanceIncidentRecord[];
  };
}

interface SupplierCatalogRow {
  codproveedor: string;
  nombre: string;
  cifnif: string;
  regimeniva: RegimenIVA;
  codpago: string;
  ciudad: string;
}

interface ProductCatalogRow {
  referencia: string;
  descripcion: string;
  precio: number;
  coste: number;
  iva: number;
  tipo: 'normal' | 'second-hand';
}

type ClientTab =
  | 'overview'
  | 'folders'
  | 'invoices'
  | 'albaranes'
  | 'suppliers'
  | 'domains'
  | 'maintenance'
  | 'receipts';
type QuickMode = 'none' | 'sale' | 'purchase';

export default function ClientsWorkspaceView({
  company,
  invoiceProfile,
  companyRegimen,
  companyCountry,
  taxMethod,
  initialClientCode,
  initialClientName,
  initialProjectId,
  onDriveMutated,
  onOpenExplorer,
  onPreviewFile,
  onStatusMessage,
  onNewQuoteForClient,
  onOpenKaiaProject,
}: {
  company?: ErpCompanyContext;
  invoiceProfile?: ErpInvoiceProfileContext;
  companyRegimen: RegimenIVA;
  companyCountry: string;
  taxMethod: TaxMethod;
  initialClientCode?: string;
  initialClientName?: string;
  initialProjectId?: string;
  onDriveMutated?: () => void | Promise<void>;
  onOpenExplorer?: (virtualPath: string) => void;
  onPreviewFile?: (virtualPath: string) => void;
  onStatusMessage?: (msg: string) => void;
  onNewQuoteForClient?: (client: { codcliente: string; nombre: string; ciudad?: string }) => void;
  onOpenKaiaProject?: (target: { projectId?: string; clientName: string }) => void;
}) {
  const [clients, setClients] = useState<ClientSummaryItem[]>([]);
  const [selectedCode, setSelectedCode] = useState<string>(initialClientCode || '');
  const [workspace, setWorkspace] = useState<ClientWorkspacePayload | null>(null);
  const [suppliersCatalog, setSuppliersCatalog] = useState<SupplierCatalogRow[]>([]);
  const [productsCatalog, setProductsCatalog] = useState<ProductCatalogRow[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<{ codpago: string; descripcion: string }[]>([]);

  const [clientSearch, setClientSearch] = useState('');
  const [activeTab, setActiveTab] = useState<ClientTab>('overview');
  const [nonInvoiceFilter, setNonInvoiceFilter] = useState<'Todos' | 'Albaran' | 'Pedido' | 'Presupuesto'>('Todos');
  const [quickMode, setQuickMode] = useState<QuickMode>('none');
  const [showNewClientForm, setShowNewClientForm] = useState(false);

  const [previewDoc, setPreviewDoc] = useState<DocumentRow | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const folderFileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadTargetFolder, setUploadTargetFolder] = useState<{ section: string; folderPath: string } | null>(null);
  const [uploadingFolderMsg, setUploadingFolderMsg] = useState('');
  const [confirmDeleteFilePath, setConfirmDeleteFilePath] = useState<string | null>(null);
  const [showContractForm, setShowContractForm] = useState(false);
  const [generatingContract, setGeneratingContract] = useState(false);
  const [contractDraft, setContractDraft] = useState<{
    kind: KaiaContractKind;
    title: string;
    amountEur: string;
    paymentTerms: string;
    durationLabel: string;
    scopeSummary: string;
  }>({
    kind: 'servicios-web',
    title: '',
    amountEur: '1090',
    paymentTerms: '50 % anticipo al inicio y 50 % a la entrega final.',
    durationLabel: '3–4 semanas desde confirmación',
    scopeSummary: '',
  });
  const [quickIncident, setQuickIncident] = useState({
    fecha: new Date().toISOString().slice(0, 10),
    titulo: '',
    descripcion: '',
    duracion_horas: 0.5,
    tecnico: 'admin',
    facturable: true,
    visible_cliente: true,
  });

  const [newClient, setNewClient] = useState({
    nombre: '',
    cifnif: '',
    regimeniva: 'General' as RegimenIVA,
    codpago: 'TRANS',
    riesgomax: 5000,
    email: '',
    telefono: '',
    ciudad: '',
  });

  // Inline Sale Document Creator (Pedido / Albarán / Factura for this client)
  const [saleDraft, setSaleDraft] = useState({
    tipodoc: 'Factura' as 'Pedido' | 'Albaran' | 'Factura',
    codpago: 'TRANS',
    observaciones: '',
    referencia: 'WEB-CORP',
    descripcion: 'Servicio profesional para cliente',
    cantidad: 1,
    pvpunitario: 450,
    iva: 21,
  });

  // Inline Purchase Invoice Creator (Proveedor + Factura de compra linked to this client)
  const [purchaseDraft, setPurchaseDraft] = useState({
    codproveedor: '',
    newSupplierMode: false,
    newSupplierNombre: '',
    newSupplierCif: '',
    codpago: 'TRANS',
    referencia: 'DOMINIO',
    descripcion: 'Registro dominio / hosting para proyecto cliente',
    cantidad: 1,
    pvpunitario: 15,
    iva: 21,
    observaciones: '',
  });

  const resolvedCompany: ErpCompanyContext = useMemo(
    () =>
      company || {
        nombre: 'FacturaScripts ERP',
        cifnif: 'B12345674',
        regimeniva: companyRegimen,
        codpais: companyCountry,
      },
    [company, companyRegimen, companyCountry]
  );

  const loadClientsAndCatalogs = useCallback(async () => {
    try {
      const [clientsRes, supRes, prodRes, catRes] = await Promise.all([
        apiRequest<ClientSummaryItem[]>('/api/erp/clients-workspace'),
        apiRequest<SupplierCatalogRow[]>('/api/erp/suppliers'),
        apiRequest<ProductCatalogRow[]>('/api/erp/products'),
        apiRequest<{ formaspago: { codpago: string; descripcion: string }[] }>('/api/erp/catalogs'),
      ]);
      setClients(clientsRes);
      setSuppliersCatalog(supRes);
      setProductsCatalog(prodRes);
      setPaymentMethods(catRes.formaspago);
      if (supRes.length > 0) {
        setPurchaseDraft((p) => ({ ...p, codproveedor: p.codproveedor || supRes[0].codproveedor }));
      }
      if (clientsRes.length > 0) {
        setSelectedCode((prev) => {
          if (initialClientCode && clientsRes.some((c) => c.codcliente === initialClientCode)) {
            return initialClientCode;
          }
          if (initialProjectId || initialClientName) {
            const matched = resolveErpClientCodeForProject(clientsRes, {
              id: initialProjectId,
              nombre: initialClientName,
            });
            if (matched) return matched;
          }
          if (prev && clientsRes.some((c) => c.codcliente === prev)) return prev;
          return clientsRes[0].codcliente;
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error cargando clientes.');
    }
  }, [initialClientCode, initialClientName, initialProjectId]);

  const loadSelectedWorkspace = useCallback(async (code: string) => {
    if (!code) {
      setWorkspace(null);
      return;
    }
    try {
      const ws = await apiRequest<ClientWorkspacePayload>(`/api/erp/customers/${encodeURIComponent(code)}/workspace`);
      setWorkspace(ws);
      setSaleDraft((p) => ({ ...p, codpago: ws.client.codpago || 'TRANS' }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error cargando expediente del cliente.');
    }
  }, []);

  useEffect(() => {
    loadClientsAndCatalogs();
  }, [loadClientsAndCatalogs]);

  useEffect(() => {
    if (initialClientCode) {
      setSelectedCode(initialClientCode);
      return;
    }
    if (clients.length > 0 && (initialProjectId || initialClientName)) {
      const matched = resolveErpClientCodeForProject(clients, {
        id: initialProjectId,
        nombre: initialClientName,
      });
      if (matched) setSelectedCode(matched);
    }
  }, [initialClientCode, initialProjectId, initialClientName, clients]);

  useEffect(() => {
    if (selectedCode) {
      loadSelectedWorkspace(selectedCode);
    }
  }, [selectedCode, loadSelectedWorkspace]);

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter(
      (c) =>
        c.nombre.toLowerCase().includes(q) ||
        c.codcliente.toLowerCase().includes(q) ||
        c.cifnif.toLowerCase().includes(q) ||
        (c.ciudad || '').toLowerCase().includes(q)
    );
  }, [clients, clientSearch]);

  const salesInvoices = useMemo(
    () => (workspace?.salesDocs || []).filter((d) => d.tipodoc === 'Factura'),
    [workspace]
  );

  const nonInvoiceSalesDocs = useMemo(
    () => (workspace?.salesDocs || []).filter((d) => d.tipodoc !== 'Factura'),
    [workspace]
  );

  const filteredNonInvoiceSales = useMemo(() => {
    if (nonInvoiceFilter === 'Todos') return nonInvoiceSalesDocs;
    return nonInvoiceSalesDocs.filter((d) => d.tipodoc === nonInvoiceFilter);
  }, [nonInvoiceSalesDocs, nonInvoiceFilter]);

  const totalDriveFilesCount = useMemo(
    () => (workspace?.driveTree?.folders || []).reduce((sum, f) => sum + f.files.length, 0),
    [workspace?.driveTree]
  );

  const saleLiveTotal = useMemo(() => {
    const calc = calculateDocument({
      kind: 'sales',
      isSpanishCompany: companyCountry === 'ESP',
      companyRegimen,
      subjectRegimen: workspace?.client.regimeniva || 'General',
      operacion: 'NONE',
      serieTipo: 'A',
      dtopor1: 0,
      dtopor2: 0,
      tasaconv: 1,
      taxMethod,
      decimals: 2,
      lines: [
        {
          id: '1',
          referencia: saleDraft.referencia,
          cantidad: saleDraft.cantidad,
          pvpunitario: saleDraft.pvpunitario,
          coste: 0,
          dtopor: 0,
          dtopor2: 0,
          iva: saleDraft.iva,
          recargo: 0,
          irpf: 0,
          suplido: false,
          productType: 'normal',
        },
      ],
    });
    return calc.total;
  }, [companyCountry, companyRegimen, workspace?.client.regimeniva, taxMethod, saleDraft]);

  const purchaseLiveTotal = useMemo(() => {
    const calc = calculateDocument({
      kind: 'purchase',
      isSpanishCompany: companyCountry === 'ESP',
      companyRegimen,
      subjectRegimen: 'General',
      operacion: 'NONE',
      serieTipo: 'A',
      dtopor1: 0,
      dtopor2: 0,
      tasaconv: 1,
      taxMethod,
      decimals: 2,
      lines: [
        {
          id: '1',
          referencia: purchaseDraft.referencia,
          cantidad: purchaseDraft.cantidad,
          pvpunitario: purchaseDraft.pvpunitario,
          coste: purchaseDraft.pvpunitario,
          dtopor: 0,
          dtopor2: 0,
          iva: purchaseDraft.iva,
          recargo: 0,
          irpf: 0,
          suplido: false,
          productType: 'normal',
        },
      ],
    });
    return calc.total;
  }, [companyCountry, companyRegimen, taxMethod, purchaseDraft]);

  const newClientFiscalValid = useMemo(() => {
    if (!newClient.cifnif) return null;
    return validateSpainDniNie(newClient.cifnif).valid || validateSpainCif(newClient.cifnif).valid;
  }, [newClient.cifnif]);

  const handleCreateClient = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await apiRequest<{ ok: boolean; codcliente: string }>('/api/erp/customers', {
        method: 'POST',
        body: JSON.stringify(newClient),
      });
      setStatusMsg(`Cliente ${newClient.nombre} (${res.codcliente}) creado.`);
      setNewClient({
        nombre: '',
        cifnif: '',
        regimeniva: 'General',
        codpago: 'TRANS',
        riesgomax: 5000,
        email: '',
        telefono: '',
        ciudad: '',
      });
      setShowNewClientForm(false);
      await loadClientsAndCatalogs();
      setSelectedCode(res.codcliente);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error creando cliente.');
    }
  };

  const handleCreateSaleForClient = async (e: FormEvent) => {
    e.preventDefault();
    if (!workspace) return;
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await apiRequest<{ codigo: string; total: number; archivedPath?: string }>('/api/erp/documents', {
        method: 'POST',
        body: JSON.stringify({
          modulo: 'sales',
          tipodoc: saleDraft.tipodoc,
          codserie: 'A',
          codsujeto: workspace.client.codcliente,
          operacion: 'NONE',
          codpago: saleDraft.codpago,
          observaciones: saleDraft.observaciones || `${saleDraft.tipodoc} para ${workspace.client.nombre}`,
          lines: [
            {
              referencia: saleDraft.referencia || 'SERVICIO',
              descripcion: saleDraft.descripcion,
              cantidad: saleDraft.cantidad,
              pvpunitario: saleDraft.pvpunitario,
              iva: saleDraft.iva,
            },
          ],
        }),
      });
      setStatusMsg(
        `${saleDraft.tipodoc} ${res.codigo} guardado para ${workspace.client.nombre}${res.archivedPath ? ` y archivado en TeleDisco` : ''}.`
      );
      if (res.archivedPath) {
        await onDriveMutated?.();
      }
      setQuickMode('none');
      await Promise.all([loadClientsAndCatalogs(), loadSelectedWorkspace(workspace.client.codcliente)]);
      const created = await apiRequest<DocumentRow>(`/api/erp/documents/by-code/${encodeURIComponent(res.codigo)}`);
      setPreviewDoc(created);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error creando documento.');
    }
  };

  const handleCreatePurchaseForClient = async (e: FormEvent) => {
    e.preventDefault();
    if (!workspace) return;
    setErrorMsg('');
    setStatusMsg('');
    try {
      let codprov = purchaseDraft.codproveedor;
      if (purchaseDraft.newSupplierMode) {
        if (!purchaseDraft.newSupplierNombre.trim() || !purchaseDraft.newSupplierCif.trim()) {
          setErrorMsg('Indica nombre y NIF/CIF del nuevo proveedor.');
          return;
        }
        const supRes = await apiRequest<{ ok: boolean; codproveedor: string }>('/api/erp/suppliers', {
          method: 'POST',
          body: JSON.stringify({
            nombre: purchaseDraft.newSupplierNombre.trim(),
            cifnif: purchaseDraft.newSupplierCif.trim().toUpperCase(),
            regimeniva: 'General',
            codpago: purchaseDraft.codpago,
          }),
        });
        codprov = supRes.codproveedor;
      }
      if (!codprov) {
        setErrorMsg('Selecciona o crea un proveedor.');
        return;
      }

      const res = await apiRequest<{ codigo: string; total: number; archivedPath?: string }>('/api/erp/documents', {
        method: 'POST',
        body: JSON.stringify({
          modulo: 'purchase',
          tipodoc: 'Factura',
          codserie: 'A',
          codsujeto: codprov,
          codclienteRelacionado: workspace.client.codcliente,
          operacion: 'NONE',
          codpago: purchaseDraft.codpago,
          observaciones:
            purchaseDraft.observaciones ||
            `Compra ${purchaseDraft.referencia} para cliente ${workspace.client.nombre}`,
          lines: [
            {
              referencia: purchaseDraft.referencia || 'GASTO',
              descripcion: purchaseDraft.descripcion,
              cantidad: purchaseDraft.cantidad,
              pvpunitario: purchaseDraft.pvpunitario,
              coste: purchaseDraft.pvpunitario,
              iva: purchaseDraft.iva,
            },
          ],
        }),
      });
      setStatusMsg(
        `Factura de compra ${res.codigo} registrada y asociada a ${workspace.client.nombre}.`
      );
      setQuickMode('none');
      setPurchaseDraft((p) => ({
        ...p,
        newSupplierMode: false,
        newSupplierNombre: '',
        newSupplierCif: '',
        observaciones: '',
      }));
      if (res.archivedPath) {
        await onDriveMutated?.();
      }
      await Promise.all([loadClientsAndCatalogs(), loadSelectedWorkspace(workspace.client.codcliente)]);
      const created = await apiRequest<DocumentRow>(`/api/erp/documents/by-code/${encodeURIComponent(res.codigo)}`);
      setPreviewDoc(created);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error registrando factura de proveedor.');
    }
  };

  const handleStitchToInvoice = async (iddoc: number) => {
    if (!workspace) return;
    setErrorMsg('');
    try {
      const res = await apiRequest<{ codigo: string; archivedPath?: string }>(`/api/erp/documents/${iddoc}/stitch`, {
        method: 'POST',
        body: JSON.stringify({ targetTipo: 'Factura' }),
      });
      setStatusMsg(`Convertido a factura ${res.codigo}${res.archivedPath ? ' y archivado en TeleDisco' : ''}.`);
      if (res.archivedPath) {
        await onDriveMutated?.();
      }
      await Promise.all([loadClientsAndCatalogs(), loadSelectedWorkspace(workspace.client.codcliente)]);
      const created = await apiRequest<DocumentRow>(`/api/erp/documents/by-code/${encodeURIComponent(res.codigo)}`);
      setPreviewDoc(created);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo facturar.');
    }
  };

  const handleRectify = async (iddoc: number) => {
    if (!workspace) return;
    setErrorMsg('');
    try {
      const res = await apiRequest<{ codigo: string; archivedPath?: string }>(`/api/erp/documents/${iddoc}/rectify`, {
        method: 'POST',
        body: JSON.stringify({ motivo: 'Rectificación emitida desde ficha de cliente' }),
      });
      setStatusMsg(
        `Factura rectificativa ${res.codigo} generada${res.archivedPath ? ' y archivada en TeleDisco' : ''}.`
      );
      if (res.archivedPath) {
        await onDriveMutated?.();
      }
      await Promise.all([loadClientsAndCatalogs(), loadSelectedWorkspace(workspace.client.codcliente)]);
      const created = await apiRequest<DocumentRow>(`/api/erp/documents/by-code/${encodeURIComponent(res.codigo)}`);
      setPreviewDoc(created);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al rectificar.');
    }
  };

  const handleToggleReceipt = async (idrecibo: number) => {
    if (!workspace) return;
    setErrorMsg('');
    try {
      await apiRequest(`/api/erp/receipts/${idrecibo}/toggle-pay`, { method: 'POST' });
      setStatusMsg(`Estado del recibo #${idrecibo} actualizado.`);
      await Promise.all([loadClientsAndCatalogs(), loadSelectedWorkspace(workspace.client.codcliente)]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error actualizando recibo.');
    }
  };

  const handleFolderFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const target = uploadTargetFolder;
    e.target.value = '';
    if (!file || !target || !workspace) return;

    setErrorMsg('');
    setUploadingFolderMsg(`Subiendo ${file.name} a ${target.section}...`);
    try {
      const virtualPath = `${target.folderPath}/${file.name}`;
      await api.uploadFile(virtualPath, file, (info) => {
        setUploadingFolderMsg(`Subiendo ${file.name} (${info.progressPct}%)...`);
      });
      setUploadingFolderMsg('');
      const msg = `Archivo ${file.name} guardado en carpeta ${target.section}.`;
      setStatusMsg(msg);
      onStatusMessage?.(msg);
      await onDriveMutated?.();
      await loadSelectedWorkspace(workspace.client.codcliente);
    } catch (err) {
      setUploadingFolderMsg('');
      setErrorMsg(err instanceof Error ? err.message : 'Error subiendo archivo a la carpeta.');
    }
  };

  const handleDeleteDriveFile = async (virtualPath: string) => {
    if (!workspace) return;
    setErrorMsg('');
    try {
      await api.deleteItem(virtualPath);
      setConfirmDeleteFilePath(null);
      const msg = 'Archivo movido a la papelera de Central Nube.';
      setStatusMsg(msg);
      onStatusMessage?.(msg);
      await onDriveMutated?.();
      await loadSelectedWorkspace(workspace.client.codcliente);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error moviendo archivo a la papelera.');
    }
  };

  const handleGenerateClientContract = async (e: FormEvent) => {
    e.preventDefault();
    if (!workspace) return;
    setErrorMsg('');
    setGeneratingContract(true);
    try {
      const amountNum = contractDraft.amountEur.trim() ? Number(contractDraft.amountEur) : undefined;
      const created = await api.erp.generateClientContract(workspace.client.codcliente, {
        kind: contractDraft.kind,
        title: contractDraft.title.trim() || undefined,
        amountEur: Number.isFinite(amountNum) ? amountNum : undefined,
        paymentTerms: contractDraft.paymentTerms.trim() || undefined,
        durationLabel: contractDraft.durationLabel.trim() || undefined,
        scopeSummary: contractDraft.scopeSummary.trim() || undefined,
      });
      setShowContractForm(false);
      const msg = `Contrato ${created.codigo} (${created.fileName}) guardado en carpeta Contratos.`;
      setStatusMsg(msg);
      onStatusMessage?.(msg);
      await onDriveMutated?.();
      await loadSelectedWorkspace(workspace.client.codcliente);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo generar el contrato PDF.');
    } finally {
      setGeneratingContract(false);
    }
  };

  const handleQuickIncidentSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!workspace) return;
    setErrorMsg('');
    try {
      await apiRequest('/api/erp/maintenance/incidents', {
        method: 'POST',
        body: JSON.stringify({
          codcliente: workspace.client.codcliente,
          fecha: quickIncident.fecha,
          canal: 'Teléfono',
          categoria: 'Soporte técnico',
          titulo: quickIncident.titulo,
          descripcion: quickIncident.descripcion,
          duracion_horas: quickIncident.duracion_horas,
          tecnico: quickIncident.tecnico,
          estado: 'Resuelta',
          facturable: quickIncident.facturable ? 1 : 0,
          visible_cliente: quickIncident.visible_cliente ? 1 : 0,
        }),
      });
      setStatusMsg(`Incidencia de ${formatHoursToHm(quickIncident.duracion_horas)} registrada para ${workspace.client.nombre}.`);
      setQuickIncident((p) => ({ ...p, titulo: '', descripcion: '', duracion_horas: 0.5 }));
      await loadSelectedWorkspace(workspace.client.codcliente);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo registrar la incidencia.');
    }
  };

  const renderDocActions = (doc: DocumentRow) => (
    <div className="inline-flex items-center justify-end gap-2 whitespace-nowrap">
      <button
        type="button"
        onClick={() => setPreviewDoc(doc)}
        className="text-[#08080A] hover:underline font-semibold"
      >
        {doc.tipodoc === 'Factura'
          ? 'Ver factura'
          : doc.tipodoc === 'Albaran'
            ? 'Ver albarán'
            : `Ver ${doc.tipodoc.toLowerCase()}`}
      </button>
      <button
        type="button"
        aria-label={`Descargar PDF ${doc.codigo}`}
        onClick={() => {
          downloadDocumentPdf(toPdfDocumentInput(doc, resolvedCompany, invoiceProfile));
          setStatusMsg(`PDF ${doc.codigo}.pdf generado.`);
        }}
        className="text-[#52525A] hover:text-[#08080A] hover:underline font-medium inline-flex items-center gap-0.5"
      >
        <Download className="w-3 h-3" />
        PDF
      </button>
      {doc.editable === 1 && doc.tipodoc !== 'Factura' && (
        <button
          type="button"
          onClick={() => handleStitchToInvoice(doc.iddoc)}
          className="text-[#08080A] hover:underline font-semibold"
        >
          Facturar
        </button>
      )}
      {doc.tipodoc === 'Factura' && doc.codserie === 'A' && (
        <button
          type="button"
          onClick={() => handleRectify(doc.iddoc)}
          className="text-[#8C8C96] hover:text-[#08080A] hover:underline font-medium"
        >
          Rectificar
        </button>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Header & Search */}
      <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs text-[#8C8C96] font-mono">
            Expedientes por Cliente · Proveedores, Facturas y Albaranes
          </div>
          <h1 className="text-xl font-bold text-[#08080A] mt-0.5 tracking-tight">
            Clientes y su actividad completa
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64">
            <Search className="w-4 h-4 text-[#8C8C96] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <label htmlFor="client-workspace-search" className="sr-only">
              Buscar cliente
            </label>
            <input
              id="client-workspace-search"
              type="text"
              value={clientSearch}
              onChange={(e) => setClientSearch(e.target.value)}
              placeholder="Buscar cliente, CIF o código..."
              className="w-full pl-9 pr-3 py-1.5 text-sm bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl text-[#08080A] placeholder:text-[#8C8C96] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
            />
          </div>

          <button
            type="button"
            onClick={() => setShowNewClientForm((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl whitespace-nowrap shrink-0 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            {showNewClientForm ? 'Cerrar alta' : 'Nuevo cliente'}
          </button>
        </div>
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

      {/* Optional New Client Form */}
      {showNewClientForm && (
        <form
          onSubmit={handleCreateClient}
          className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 space-y-4 text-xs"
        >
          <div className="font-bold uppercase tracking-[0.06em] text-[#08080A]">
            Alta rápida de nuevo cliente
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="cw-new-name" className="block font-medium text-[#08080A] mb-1">
                Nombre / Razón Social *
              </label>
              <input
                id="cw-new-name"
                type="text"
                required
                value={newClient.nombre}
                onChange={(e) => setNewClient((p) => ({ ...p, nombre: e.target.value }))}
                placeholder="Ej. Estudio Creativo Sur S.L."
                className="w-full px-3 py-2 bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl text-[#08080A] placeholder:text-[#8C8C96] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
              />
            </div>
            <div>
              <label htmlFor="cw-new-cif" className="block font-medium text-[#08080A] mb-1">
                CIF / NIF *{' '}
                {newClientFiscalValid !== null && (
                  <span className="text-[#8C8C96]">
                    ({newClientFiscalValid ? 'Validado' : 'Formato libre/UE'})
                  </span>
                )}
              </label>
              <input
                id="cw-new-cif"
                type="text"
                required
                value={newClient.cifnif}
                onChange={(e) => setNewClient((p) => ({ ...p, cifnif: e.target.value }))}
                placeholder="B12345674"
                className="w-full px-3 py-2 font-mono bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl text-[#08080A] placeholder:text-[#8C8C96] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
              />
            </div>
            <div>
              <label htmlFor="cw-new-city" className="block font-medium text-[#08080A] mb-1">
                Ciudad
              </label>
              <input
                id="cw-new-city"
                type="text"
                value={newClient.ciudad}
                onChange={(e) => setNewClient((p) => ({ ...p, ciudad: e.target.value }))}
                placeholder="Madrid"
                className="w-full px-3 py-2 bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl text-[#08080A] placeholder:text-[#8C8C96] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
              />
            </div>
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl transition-colors"
            >
              Guardar cliente
            </button>
          </div>
        </form>
      )}

      {/* Client Selector Grid ("Separado por cliente") */}
      <section aria-label="Listado separado por cliente" className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {filteredClients.map((client) => {
          const isSelected = client.codcliente === selectedCode;
          const nonInvoiceCount = client.albaranesCount + client.pedidosCount + client.presupuestosCount;
          return (
            <button
              key={client.codcliente}
              type="button"
              onClick={() => {
                setSelectedCode(client.codcliente);
                setQuickMode('none');
              }}
              className={`text-left p-4 rounded-2xl border transition-colors flex flex-col justify-between gap-3 ${
                isSelected
                  ? 'bg-[#000000] text-white border-[#000000] shadow-sm'
                  : 'bg-[#FFFFFF] text-[#08080A] border-[#E6E6EC] hover:border-[#000000]/30 shadow-[0_1px_2px_rgba(0,0,0,0.03)]'
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                  <span className={isSelected ? 'text-[#A1A1AA]' : 'text-[#8C8C96]'}>
                    {client.codcliente}
                  </span>
                  <span className={isSelected ? 'text-[#A1A1AA]' : 'text-[#8C8C96]'}>
                    {client.cifnif}
                  </span>
                </div>
                <div className="text-sm font-bold truncate">{client.nombre}</div>
              </div>

              <div className="grid grid-cols-2 gap-1.5 text-[11px] font-mono">
                <div className={`px-2.5 py-1.5 rounded-xl ${isSelected ? 'bg-[#1A1A1E] text-white' : 'bg-[#FAFAFC] border border-[#E6E6EC] text-[#52525A]'}`}>
                  Facturas: <strong className={isSelected ? 'text-white' : 'text-[#08080A]'}>{client.invoicesCount}</strong>
                </div>
                <div className={`px-2.5 py-1.5 rounded-xl ${isSelected ? 'bg-[#1A1A1E] text-white' : 'bg-[#FAFAFC] border border-[#E6E6EC] text-[#52525A]'}`}>
                  Albaranes/Ped: <strong className={isSelected ? 'text-white' : 'text-[#08080A]'}>{nonInvoiceCount}</strong>
                </div>
                <div className={`px-2.5 py-1.5 rounded-xl ${isSelected ? 'bg-[#1A1A1E] text-white' : 'bg-[#FAFAFC] border border-[#E6E6EC] text-[#52525A]'}`}>
                  Proveedores: <strong className={isSelected ? 'text-white' : 'text-[#08080A]'}>{client.suppliersCount}</strong>
                </div>
                <div className={`px-2.5 py-1.5 rounded-xl ${isSelected ? 'bg-[#1A1A1E] text-white' : 'bg-[#FAFAFC] border border-[#E6E6EC] text-[#52525A]'}`}>
                  Dominios: <strong className={isSelected ? 'text-white' : 'text-[#08080A]'}>{client.domainsCount}</strong>
                </div>
              </div>

              <div
                className={`pt-2 border-t flex items-center justify-between text-xs font-mono tabular-nums ${
                  isSelected ? 'border-[#1A1A1E] text-[#A1A1AA]' : 'border-[#E6E6EC] text-[#8C8C96]'
                }`}
              >
                <span>Ventas: {client.totalVentas.toFixed(2)} €</span>
                <span>Prov.: {client.totalCompras.toFixed(2)} €</span>
              </div>
            </button>
          );
        })}
      </section>

      {/* Inside Selected Client ("Dentro de cliente") */}
      {workspace && (
        <section
          aria-label={`Expediente de ${workspace.client.nombre}`}
          className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden"
        >
          {/* Client Workspace Header */}
          <div className="px-6 py-4 bg-[#FAFAFC] border-b border-[#E6E6EC] flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-[11px] font-mono uppercase tracking-[0.06em] text-[#8C8C96]">
                Dentro de cliente · {workspace.client.codcliente} · CIF {workspace.client.cifnif} · Régimen{' '}
                {workspace.client.regimeniva}
                {workspace.client.ciudad ? ` · ${workspace.client.ciudad}` : ''}
              </div>
              <h2 className="text-lg font-bold text-[#08080A]">{workspace.client.nombre}</h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onOpenKaiaProject && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenKaiaProject({
                      projectId: workspace.client.kaia_project_id || undefined,
                      clientName: workspace.client.nombre,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#FFFFFF] text-[#08080A] border border-[#E6E6EC] hover:bg-[#E9E9E9] rounded-xl whitespace-nowrap shrink-0 transition-colors"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  Accesos y Entregables →
                </button>
              )}
              {onOpenExplorer && (
                <button
                  type="button"
                  onClick={() => onOpenExplorer(buildProjectDriveRoot(workspace.client.nombre))}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#FFFFFF] text-[#08080A] border border-[#E6E6EC] hover:bg-[#E9E9E9] rounded-xl whitespace-nowrap shrink-0 transition-colors"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  Carpeta TeleDisco
                </button>
              )}
              {onNewQuoteForClient && (
                <button
                  type="button"
                  onClick={() =>
                    onNewQuoteForClient({
                      codcliente: workspace.client.codcliente,
                      nombre: workspace.client.nombre,
                      ciudad: workspace.client.ciudad,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#FFFFFF] text-[#08080A] border border-[#E6E6EC] hover:bg-[#E9E9E9] rounded-xl whitespace-nowrap shrink-0 transition-colors"
                >
                  <FileText className="w-3.5 h-3.5" />
                  + Presupuesto KAIA
                </button>
              )}
              <button
                type="button"
                onClick={() => setQuickMode((m) => (m === 'sale' ? 'none' : 'sale'))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#000000] text-white hover:bg-[#1A1A1E] rounded-xl whitespace-nowrap shrink-0 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Nueva factura / albarán
              </button>
              <button
                type="button"
                onClick={() => setQuickMode((m) => (m === 'purchase' ? 'none' : 'purchase'))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#FFFFFF] text-[#08080A] border border-[#E6E6EC] hover:bg-[#E9E9E9] rounded-xl whitespace-nowrap shrink-0 transition-colors"
              >
                <Building2 className="w-3.5 h-3.5" />
                + Factura proveedor para cliente
              </button>
            </div>
          </div>

          {/* Inline Quick Sale Form for this Client */}
          {quickMode === 'sale' && (
            <form
              onSubmit={handleCreateSaleForClient}
              className="p-5 bg-[#FAFAFC] border-b border-[#E6E6EC] space-y-4 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="font-bold uppercase tracking-[0.06em] text-[#08080A]">
                  Emitir documento para {workspace.client.nombre}
                </div>
                <button
                  type="button"
                  onClick={() => setQuickMode('none')}
                  className="text-[#52525A] hover:text-[#000000] font-medium transition-colors"
                >
                  Cancelar
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                <div>
                  <label htmlFor="cw-sale-tipo" className="block font-medium text-[#08080A] mb-1">
                    Tipo documento
                  </label>
                  <select
                    id="cw-sale-tipo"
                    value={saleDraft.tipodoc}
                    onChange={(e) =>
                      setSaleDraft((p) => ({
                        ...p,
                        tipodoc: e.target.value as 'Pedido' | 'Albaran' | 'Factura',
                      }))
                    }
                    className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000]"
                  >
                    <option value="Factura">Factura</option>
                    <option value="Albaran">Albarán</option>
                    <option value="Pedido">Pedido</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="cw-sale-ref" className="block font-medium text-[#08080A] mb-1">
                    Concepto / Ref.
                  </label>
                  <select
                    id="cw-sale-ref"
                    value={productsCatalog.some((pr) => pr.referencia === saleDraft.referencia) ? saleDraft.referencia : ''}
                    onChange={(e) => {
                      const prod = productsCatalog.find((pr) => pr.referencia === e.target.value);
                      if (prod) {
                        setSaleDraft((p) => ({
                          ...p,
                          referencia: prod.referencia,
                          descripcion: prod.descripcion,
                          pvpunitario: prod.precio,
                          iva: prod.iva,
                        }));
                      }
                    }}
                    className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000]"
                  >
                    <option value="">Personalizado ({saleDraft.referencia})</option>
                    {productsCatalog.map((pr) => (
                      <option key={pr.referencia} value={pr.referencia}>
                        {pr.referencia} · {pr.precio} €
                      </option>
                    ))}
                  </select>
                </div>

                <div className="lg:col-span-2">
                  <label htmlFor="cw-sale-desc" className="block font-medium text-[#08080A] mb-1">
                    Descripción
                  </label>
                  <input
                    id="cw-sale-desc"
                    type="text"
                    required
                    value={saleDraft.descripcion}
                    onChange={(e) => setSaleDraft((p) => ({ ...p, descripcion: e.target.value }))}
                    className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000]"
                  />
                </div>

                <div>
                  <label htmlFor="cw-sale-pvp" className="block font-medium text-[#08080A] mb-1">
                    Importe base (€)
                  </label>
                  <input
                    id="cw-sale-pvp"
                    type="number"
                    step="0.01"
                    required
                    value={saleDraft.pvpunitario}
                    onChange={(e) => setSaleDraft((p) => ({ ...p, pvpunitario: Number(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 font-mono tabular-nums bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000]"
                  />
                </div>

                <div>
                  <label htmlFor="cw-sale-pago" className="block font-medium text-[#08080A] mb-1">
                    Forma de pago
                  </label>
                  <select
                    id="cw-sale-pago"
                    value={saleDraft.codpago}
                    onChange={(e) => setSaleDraft((p) => ({ ...p, codpago: e.target.value }))}
                    className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000]"
                  >
                    {paymentMethods.map((pm) => (
                      <option key={pm.codpago} value={pm.codpago}>
                        {pm.descripcion}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="font-mono text-[#52525A]">
                  Total estimado: <strong className="text-[#08080A]">{saleLiveTotal.toFixed(2)} €</strong> (IVA {saleDraft.iva}%)
                </span>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl transition-colors"
                >
                  Guardar {saleDraft.tipodoc} para cliente
                </button>
              </div>
            </form>
          )}

          {/* Inline Quick Purchase Invoice Form linked to this Client */}
          {quickMode === 'purchase' && (
            <form
              onSubmit={handleCreatePurchaseForClient}
              className="p-5 bg-[#FAFAFC] border-b border-[#E6E6EC] space-y-4 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold uppercase tracking-[0.06em] text-[#08080A]">
                  Registrar factura de proveedor dentro de {workspace.client.nombre}
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setPurchaseDraft((p) => ({ ...p, newSupplierMode: !p.newSupplierMode }))}
                    className="text-[#000000] underline font-semibold"
                  >
                    {purchaseDraft.newSupplierMode ? 'Elegir proveedor existente' : '+ Nuevo proveedor'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuickMode('none')}
                    className="text-[#52525A] hover:text-[#000000] font-medium transition-colors"
                  >
                    Cancelar
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                {purchaseDraft.newSupplierMode ? (
                  <>
                    <div>
                      <label htmlFor="cw-sup-name" className="block font-medium text-[#08080A] mb-1">
                        Nombre proveedor *
                      </label>
                      <input
                        id="cw-sup-name"
                        type="text"
                        required
                        value={purchaseDraft.newSupplierNombre}
                        onChange={(e) => setPurchaseDraft((p) => ({ ...p, newSupplierNombre: e.target.value }))}
                        placeholder="Ej. Dinahosting S.L."
                        className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] placeholder:text-[#8C8C96] focus:outline-none focus:border-[#000000]"
                      />
                    </div>
                    <div>
                      <label htmlFor="cw-sup-cif" className="block font-medium text-[#08080A] mb-1">
                        NIF / CIF proveedor *
                      </label>
                      <input
                        id="cw-sup-cif"
                        type="text"
                        required
                        value={purchaseDraft.newSupplierCif}
                        onChange={(e) => setPurchaseDraft((p) => ({ ...p, newSupplierCif: e.target.value }))}
                        placeholder="B15805419"
                        className="w-full px-3 py-2 font-mono bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] placeholder:text-[#8C8C96] focus:outline-none focus:border-[#000000]"
                      />
                    </div>
                  </>
                ) : (
                  <div className="lg:col-span-2">
                    <label htmlFor="cw-sup-select" className="block font-medium text-[#08080A] mb-1">
                      Proveedor
                    </label>
                    <select
                      id="cw-sup-select"
                      value={purchaseDraft.codproveedor}
                      onChange={(e) => setPurchaseDraft((p) => ({ ...p, codproveedor: e.target.value }))}
                      className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000]"
                    >
                      {suppliersCatalog.map((sup) => (
                        <option key={sup.codproveedor} value={sup.codproveedor}>
                          {sup.codproveedor} · {sup.nombre} ({sup.cifnif})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label htmlFor="cw-pur-ref" className="block font-medium text-[#08080A] mb-1">
                    Concepto / Ref.
                  </label>
                  <input
                    id="cw-pur-ref"
                    type="text"
                    value={purchaseDraft.referencia}
                    onChange={(e) => setPurchaseDraft((p) => ({ ...p, referencia: e.target.value.toUpperCase() }))}
                    className="w-full px-3 py-2 font-mono uppercase bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000]"
                  />
                </div>

                <div className="lg:col-span-2">
                  <label htmlFor="cw-pur-desc" className="block font-medium text-[#08080A] mb-1">
                    Detalle del gasto / dominio
                  </label>
                  <input
                    id="cw-pur-desc"
                    type="text"
                    required
                    value={purchaseDraft.descripcion}
                    onChange={(e) => setPurchaseDraft((p) => ({ ...p, descripcion: e.target.value }))}
                    className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000]"
                  />
                </div>

                <div>
                  <label htmlFor="cw-pur-cost" className="block font-medium text-[#08080A] mb-1">
                    Coste base (€)
                  </label>
                  <input
                    id="cw-pur-cost"
                    type="number"
                    step="0.01"
                    required
                    value={purchaseDraft.pvpunitario}
                    onChange={(e) => setPurchaseDraft((p) => ({ ...p, pvpunitario: Number(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 font-mono tabular-nums bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="font-mono text-[#52525A]">
                  Factura de compra total: <strong className="text-[#08080A]">{purchaseLiveTotal.toFixed(2)} €</strong> (sin logo KAIA)
                </span>
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl transition-colors"
                >
                  Guardar factura de proveedor
                </button>
              </div>
            </form>
          )}

          {/* Hidden file input for folder uploads */}
          <input
            ref={folderFileInputRef}
            type="file"
            className="hidden"
            onChange={(e) => void handleFolderFileUpload(e)}
          />

          {/* Client Internal Tabs */}
          <div className="px-6 py-3 bg-[#E9E9E9] border-b border-[#E6E6EC] flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'overview', label: 'Todo del cliente' },
                { id: 'folders', label: `Carpetas y Documentos (${totalDriveFilesCount})` },
                { id: 'invoices', label: `Facturas (${salesInvoices.length})` },
                { id: 'albaranes', label: `Albaranes y Pedidos (${nonInvoiceSalesDocs.length})` },
                { id: 'suppliers', label: `Proveedores y Compras (${workspace.suppliers.length} / ${workspace.purchaseDocs.length})` },
                { id: 'domains', label: `Dominios y Hosting (${workspace.domains.length})` },
                { id: 'maintenance', label: `Incidencias y horas (${workspace.maintenance?.incidents.length ?? 0})` },
                { id: 'receipts', label: `Recibos (${workspace.receipts.length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === tab.id
                    ? 'bg-[#000000] text-white shadow-sm'
                    : 'text-[#52525A] bg-[#FFFFFF] border border-[#E6E6EC] hover:text-[#08080A] hover:bg-[#FAFAFC]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="p-6 space-y-6">
            {/* TAB: CARPETAS Y DOCUMENTOS (GERENCIADOR POR DEPARTAMENTO) */}
            {activeTab === 'folders' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E6E6EC] bg-[#FAFAFC] px-4 py-3.5">
                  <div>
                    <div className="font-mono text-[11px] uppercase tracking-[0.06em] text-[#8C8C96]">
                      Gerenciador de carpetas · Orden cronológico automático
                    </div>
                    <div className="mt-0.5 text-xs font-semibold text-[#08080A]">
                      {workspace.driveTree?.rootPath || buildProjectDriveRoot(workspace.client.nombre)} ·{' '}
                      {totalDriveFilesCount} documentos archivados
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowContractForm((v) => !v)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#000000] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1A1A1E] whitespace-nowrap shrink-0 transition-colors"
                    >
                      <FileCheck2 className="h-3.5 w-3.5" />
                      <span>+ Generar contrato PDF</span>
                    </button>
                    {onOpenExplorer && workspace.driveTree?.rootPath && (
                      <button
                        type="button"
                        onClick={() => onOpenExplorer(workspace.driveTree!.rootPath)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E6EC] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#08080A] hover:bg-[#E9E9E9] whitespace-nowrap shrink-0 transition-colors"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                        <span>Abrir en Disco HD</span>
                      </button>
                    )}
                  </div>
                </div>

                {uploadingFolderMsg && (
                  <div className="rounded-xl border border-[#D4D4DA] bg-[#DCDCE0] px-4 py-2.5 text-xs font-medium text-[#08080A]">
                    {uploadingFolderMsg}
                  </div>
                )}

                {showContractForm && (
                  <form
                    onSubmit={handleGenerateClientContract}
                    className="rounded-2xl border border-[#08080A] bg-[#FAFAFC] p-5 space-y-4 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-bold uppercase tracking-[0.06em] text-[#08080A]">
                        Generar contrato oficial en PDF para {workspace.client.nombre}
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowContractForm(false)}
                        className="text-[#52525A] hover:text-[#000000] font-medium"
                      >
                        Cancelar
                      </button>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      <div>
                        <label htmlFor="cw-ctr-kind" className="mb-1 block font-medium text-[#08080A]">
                          Plantilla contractual
                        </label>
                        <select
                          id="cw-ctr-kind"
                          value={contractDraft.kind}
                          onChange={(e) =>
                            setContractDraft((p) => ({
                              ...p,
                              kind: e.target.value as KaiaContractKind,
                            }))
                          }
                          className="w-full rounded-xl border border-[#E6E6EC] bg-[#FFFFFF] px-3 py-2 text-[#08080A] focus:border-[#000000] focus:outline-none"
                        >
                          <option value="servicios-web">Contrato Prestación Servicios Web</option>
                          <option value="anexo-anticipo">Anexo V · Pago Anticipado 50 %</option>
                          <option value="mantenimiento-mrr">Contrato Mantenimiento Mensual MRR</option>
                          <option value="nda">Acuerdo Confidencialidad (NDA + RGPD)</option>
                          <option value="custom">Contrato / Acuerdo personalizado</option>
                        </select>
                      </div>

                      <div>
                        <label htmlFor="cw-ctr-amount" className="mb-1 block font-medium text-[#08080A]">
                          Importe económico (€)
                        </label>
                        <input
                          id="cw-ctr-amount"
                          type="number"
                          step="0.01"
                          value={contractDraft.amountEur}
                          onChange={(e) => setContractDraft((p) => ({ ...p, amountEur: e.target.value }))}
                          placeholder="1090"
                          className="w-full rounded-xl border border-[#E6E6EC] bg-[#FFFFFF] px-3 py-2 font-mono tabular-nums text-[#08080A] focus:border-[#000000] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label htmlFor="cw-ctr-duration" className="mb-1 block font-medium text-[#08080A]">
                          Plazo / Vigencia
                        </label>
                        <input
                          id="cw-ctr-duration"
                          type="text"
                          value={contractDraft.durationLabel}
                          onChange={(e) => setContractDraft((p) => ({ ...p, durationLabel: e.target.value }))}
                          className="w-full rounded-xl border border-[#E6E6EC] bg-[#FFFFFF] px-3 py-2 text-[#08080A] focus:border-[#000000] focus:outline-none"
                        />
                      </div>

                      <div>
                        <label htmlFor="cw-ctr-title" className="mb-1 block font-medium text-[#08080A]">
                          Título (opcional)
                        </label>
                        <input
                          id="cw-ctr-title"
                          type="text"
                          value={contractDraft.title}
                          onChange={(e) => setContractDraft((p) => ({ ...p, title: e.target.value }))}
                          placeholder="Ej. Desarrollo Web Corporativa 2026"
                          className="w-full rounded-xl border border-[#E6E6EC] bg-[#FFFFFF] px-3 py-2 text-[#08080A] focus:border-[#000000] focus:outline-none"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label htmlFor="cw-ctr-terms" className="mb-1 block font-medium text-[#08080A]">
                          Condiciones de pago
                        </label>
                        <input
                          id="cw-ctr-terms"
                          type="text"
                          value={contractDraft.paymentTerms}
                          onChange={(e) => setContractDraft((p) => ({ ...p, paymentTerms: e.target.value }))}
                          className="w-full rounded-xl border border-[#E6E6EC] bg-[#FFFFFF] px-3 py-2 text-[#08080A] focus:border-[#000000] focus:outline-none"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label htmlFor="cw-ctr-scope" className="mb-1 block font-medium text-[#08080A]">
                          Alcance o notas adicionales
                        </label>
                        <input
                          id="cw-ctr-scope"
                          type="text"
                          value={contractDraft.scopeSummary}
                          onChange={(e) => setContractDraft((p) => ({ ...p, scopeSummary: e.target.value }))}
                          placeholder="Detalle específico del proyecto o entregables incluidos"
                          className="w-full rounded-xl border border-[#E6E6EC] bg-[#FFFFFF] px-3 py-2 text-[#08080A] focus:border-[#000000] focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3">
                      <span className="font-mono text-[11px] text-[#52525A]">
                        Se guardará automáticamente en /GroupKaia/Clientes/{workspace.client.nombre}/Contratos
                      </span>
                      <button
                        type="submit"
                        disabled={generatingContract}
                        className="rounded-xl bg-[#000000] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1A1A1E] disabled:opacity-50"
                      >
                        {generatingContract ? 'Generando PDF...' : 'Guardar contrato en Contratos'}
                      </button>
                    </div>
                  </form>
                )}

                {!workspace.driveTree ? (
                  <div className="rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-6 text-center text-xs text-[#8C8C96]">
                    Cargando estructura de carpetas del cliente...
                  </div>
                ) : (
                  <div className="space-y-6">
                    {workspace.driveTree.departments.map((dept) => {
                      const deptFolders = workspace.driveTree!.folders.filter(
                        (f) => f.departmentId === dept.id
                      );
                      const deptFileTotal = deptFolders.reduce((sum, f) => sum + f.files.length, 0);
                      return (
                        <section
                          key={dept.id}
                          aria-label={`Departamento ${dept.label}`}
                          className="space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E6EC] pb-2">
                            <div>
                              <h3 className="text-xs font-bold uppercase tracking-[0.06em] text-[#08080A]">
                                {dept.label}
                              </h3>
                              <p className="text-[11.5px] text-[#8C8C96]">{dept.description}</p>
                            </div>
                            <span className="font-mono text-[11px] font-semibold text-[#52525A] tabular-nums">
                              {deptFolders.length} carpetas · {deptFileTotal} archivos
                            </span>
                          </div>

                          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                            {deptFolders.map((folder) => (
                              <div
                                key={folder.section}
                                className="flex flex-col justify-between rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-4 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                              >
                                <div>
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5">
                                        <Folder className="h-4 w-4 shrink-0 text-[#08080A]" />
                                        <h4 className="truncate text-sm font-semibold text-[#08080A]">
                                          {folder.section}
                                        </h4>
                                        <span className="font-mono text-[11px] text-[#8C8C96] tabular-nums">
                                          ({folder.files.length})
                                        </span>
                                      </div>
                                      <p className="mt-0.5 text-[11.5px] text-[#8C8C96]">
                                        {folder.description}
                                      </p>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setUploadTargetFolder({
                                          section: folder.section,
                                          folderPath: folder.folderPath,
                                        });
                                        folderFileInputRef.current?.click();
                                      }}
                                      className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-2.5 py-1 text-[11.5px] font-medium text-[#08080A] hover:bg-[#E9E9E9] whitespace-nowrap"
                                    >
                                      <Upload className="h-3 w-3" />
                                      <span>Subir</span>
                                    </button>
                                  </div>

                                  {folder.files.length === 0 ? (
                                    <div className="mt-3 rounded-xl border border-dashed border-[#D4D4DA] bg-[#FAFAFC] px-3 py-2.5 text-[11.5px] text-[#8C8C96]">
                                      {folder.section === 'Factura' ||
                                      folder.section === 'Presupuesto' ||
                                      folder.section === 'Pedidos y Albaranes'
                                        ? `Carpeta vacía — se archivará aquí automáticamente al emitir un documento en Contabilidad.`
                                        : folder.section === 'Compras y Proveedores'
                                          ? 'Carpeta vacía — asocia una factura de proveedor al cliente o sube justificantes.'
                                          : folder.section === 'Contratos'
                                            ? 'Carpeta vacía — pulsa "+ Generar contrato PDF" o sube documentos firmados.'
                                            : 'Carpeta vacía — sube archivos o entregables para este cliente.'}
                                    </div>
                                  ) : (
                                    <ul className="mt-3 space-y-1.5">
                                      {folder.files.map((file) => (
                                        <li
                                          key={file.virtualPath}
                                          className="rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-xs"
                                        >
                                          <div className="flex items-center justify-between gap-2">
                                            <div className="min-w-0">
                                              <div className="truncate font-mono text-[11.5px] font-semibold text-[#08080A]">
                                                {file.name}
                                              </div>
                                              <div className="text-[11px] text-[#8C8C96] tabular-nums">
                                                {file.sizeText}
                                              </div>
                                            </div>

                                            <div className="flex shrink-0 items-center gap-1">
                                              {onPreviewFile && (
                                                <button
                                                  type="button"
                                                  title="Previsualizar"
                                                  aria-label={`Previsualizar ${file.name}`}
                                                  onClick={() => onPreviewFile(file.virtualPath)}
                                                  className="rounded p-1.5 text-[#52525A] hover:bg-[#E9E9E9] hover:text-[#08080A]"
                                                >
                                                  <Eye className="h-3.5 w-3.5" />
                                                </button>
                                              )}
                                              <button
                                                type="button"
                                                title="Descargar"
                                                aria-label={`Descargar ${file.name}`}
                                                onClick={() =>
                                                  void api.downloadFile(file.virtualPath, {
                                                    size: file.size,
                                                    contentType: file.contentType,
                                                  })
                                                }
                                                className="rounded p-1.5 text-[#52525A] hover:bg-[#E9E9E9] hover:text-[#08080A]"
                                              >
                                                <Download className="h-3.5 w-3.5" />
                                              </button>
                                              <button
                                                type="button"
                                                title="Mover a papelera"
                                                aria-label={`Eliminar ${file.name}`}
                                                onClick={() =>
                                                  setConfirmDeleteFilePath(
                                                    confirmDeleteFilePath === file.virtualPath
                                                      ? null
                                                      : file.virtualPath
                                                  )
                                                }
                                                className="rounded p-1.5 text-[#8C8C96] hover:bg-[#E9E9E9] hover:text-[#000000]"
                                              >
                                                <Trash2 className="h-3.5 w-3.5" />
                                              </button>
                                            </div>
                                          </div>

                                          {confirmDeleteFilePath === file.virtualPath && (
                                            <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#E6E6EC] pt-2 text-[11px]">
                                              <span className="font-medium text-[#08080A]">
                                                ¿Mover a la papelera de Central Nube?
                                              </span>
                                              <div className="flex items-center gap-1.5">
                                                <button
                                                  type="button"
                                                  onClick={() => void handleDeleteDriveFile(file.virtualPath)}
                                                  className="rounded-lg bg-[#000000] px-2 py-0.5 font-semibold text-white"
                                                >
                                                  Confirmar
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => setConfirmDeleteFilePath(null)}
                                                  className="rounded-lg border border-[#E6E6EC] bg-[#FFFFFF] px-2 py-0.5 text-[#52525A]"
                                                >
                                                  Cancelar
                                                </button>
                                              </div>
                                            </div>
                                          )}
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        </section>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* TAB: OVERVIEW (All client sections together) */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
                {/* 4 KPI Summary Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="p-5 bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
                    <div className="text-[11px] font-mono uppercase tracking-[0.06em] text-[#8C8C96]">Facturado cliente</div>
                    <div className="text-xl font-bold font-mono tabular-nums text-[#08080A] mt-1">
                      {salesInvoices.reduce((s, d) => s + d.total, 0).toFixed(2)} €
                    </div>
                    <div className="text-xs text-[#52525A] mt-0.5">{salesInvoices.length} facturas emitidas</div>
                  </div>
                  <div className="p-5 bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
                    <div className="text-[11px] font-mono uppercase tracking-[0.06em] text-[#8C8C96]">Albaranes / Pedidos</div>
                    <div className="text-xl font-bold font-mono tabular-nums text-[#08080A] mt-1">
                      {nonInvoiceSalesDocs.length}
                    </div>
                    <div className="text-xs text-[#52525A] mt-0.5">
                      {nonInvoiceSalesDocs.filter((d) => d.editable === 1).length} pendientes de facturar
                    </div>
                  </div>
                  <div className="p-5 bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
                    <div className="text-[11px] font-mono uppercase tracking-[0.06em] text-[#8C8C96]">Proveedores / Gastos</div>
                    <div className="text-xl font-bold font-mono tabular-nums text-[#08080A] mt-1">
                      {workspace.purchaseDocs.reduce((s, d) => s + d.total, 0).toFixed(2)} €
                    </div>
                    <div className="text-xs text-[#52525A] mt-0.5">
                      {workspace.suppliers.length} proveedores · {workspace.purchaseDocs.length} facturas compra
                    </div>
                  </div>
                  <div className="p-5 bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
                    <div className="text-[11px] font-mono uppercase tracking-[0.06em] text-[#8C8C96]">Riesgo vivo / Límite</div>
                    <div className="text-xl font-bold font-mono tabular-nums text-[#08080A] mt-1">
                      {(workspace.client.riesgoActual || 0).toFixed(2)} €
                    </div>
                    <div className="text-xs text-[#52525A] mt-0.5">
                      Límite: {(workspace.client.riesgomax || 0).toFixed(0)} € · Dominios: {workspace.domains.length}
                    </div>
                  </div>
                </div>

                {/* Proveedores del cliente */}
                <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
                  <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.06em] text-[#08080A]">
                      <Building2 className="w-4 h-4" />
                      Proveedores asociados a {workspace.client.nombre}
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('suppliers')}
                      className="text-xs font-semibold text-[#08080A] hover:underline"
                    >
                      Ver detalle proveedores y facturas →
                    </button>
                  </div>
                  {workspace.suppliers.length === 0 ? (
                    <div className="p-5 text-xs text-[#8C8C96]">
                      Este cliente no tiene proveedores vinculados todavía. Usa «+ Factura proveedor para cliente» para asociar uno.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 p-4">
                      {workspace.suppliers.map((sup) => (
                        <div key={sup.key} className="p-4 bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl space-y-1.5">
                          <div className="flex items-center justify-between text-[11px] font-mono text-[#8C8C96]">
                            <span>{sup.codproveedor || 'EXTERNO'}</span>
                            <span>{sup.cifnif}</span>
                          </div>
                          <div className="text-sm font-bold text-[#08080A]">{sup.nombre}</div>
                          {sup.services.length > 0 && (
                            <div className="text-xs text-[#52525A]">
                              Servicios: {sup.services.join(', ')}
                            </div>
                          )}
                          <div className="text-xs font-mono text-[#8C8C96] pt-1.5 border-t border-[#E6E6EC] flex justify-between">
                            <span>Facturas: {sup.invoicesCount}</span>
                            <span className="font-semibold text-[#08080A]">{sup.totalSpent.toFixed(2)} €</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Facturas + Albaranes del cliente */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
                    <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC] flex items-center justify-between">
                      <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.06em] text-[#08080A]">
                        <Receipt className="w-4 h-4" />
                        Facturas de venta ({salesInvoices.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('invoices')}
                        className="text-xs font-semibold text-[#08080A] hover:underline"
                      >
                        Ver todas →
                      </button>
                    </div>
                    {salesInvoices.length === 0 ? (
                      <div className="p-5 text-xs text-[#8C8C96]">Sin facturas emitidas para este cliente.</div>
                    ) : (
                      <table className="w-full text-left text-xs border-collapse">
                        <tbody className="divide-y divide-[#E6E6EC]">
                          {salesInvoices.slice(0, 5).map((doc) => (
                            <tr key={doc.iddoc} className="hover:bg-[#E9E9E9]/50 transition-colors">
                              <td className="py-2.5 px-3 font-mono font-semibold text-[#08080A]">{doc.codigo}</td>
                              <td className="py-2.5 px-3 font-mono text-[#8C8C96]">{doc.fecha}</td>
                              <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#08080A]">
                                {doc.total.toFixed(2)} €
                              </td>
                              <td className="py-2.5 px-3 text-right">{renderDocActions(doc)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>

                  <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
                    <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC] flex items-center justify-between">
                      <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.06em] text-[#08080A]">
                        <Truck className="w-4 h-4" />
                        Albaranes, Pedidos y Presupuestos ({nonInvoiceSalesDocs.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('albaranes')}
                        className="text-xs font-semibold text-[#08080A] hover:underline"
                      >
                        Ver todos →
                      </button>
                    </div>
                    {nonInvoiceSalesDocs.length === 0 ? (
                      <div className="p-5 text-xs text-[#8C8C96]">Sin albaranes, pedidos ni presupuestos.</div>
                    ) : (
                      <table className="w-full text-left text-xs border-collapse">
                        <tbody className="divide-y divide-[#E6E6EC]">
                          {nonInvoiceSalesDocs.slice(0, 5).map((doc) => (
                            <tr key={doc.iddoc} className="hover:bg-[#E9E9E9]/50 transition-colors">
                              <td className="py-2.5 px-3 font-mono font-semibold text-[#08080A]">{doc.codigo}</td>
                              <td className="py-2.5 px-3 text-[#52525A]">{doc.tipodoc}</td>
                              <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#08080A]">
                                {doc.total.toFixed(2)} €
                              </td>
                              <td className="py-2.5 px-3 text-right">{renderDocActions(doc)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB: INVOICES */}
            {activeTab === 'invoices' && (
              <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
                <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC] text-xs font-semibold text-[#08080A]">
                  Facturas de venta a {workspace.client.nombre}
                </div>
                {salesInvoices.length === 0 ? (
                  <div className="p-6 text-xs text-[#8C8C96] text-center">No hay facturas emitidas a este cliente.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-[#FAFAFC] border-b border-[#E6E6EC] text-[#52525A] font-semibold">
                        <tr>
                          <th className="py-2.5 px-3">Código</th>
                          <th className="py-2.5 px-3">Serie</th>
                          <th className="py-2.5 px-3">Fecha</th>
                          <th className="py-2.5 px-3">Observaciones</th>
                          <th className="py-2.5 px-3 text-right">Neto</th>
                          <th className="py-2.5 px-3 text-right">Total</th>
                          <th className="py-2.5 px-3">Estado</th>
                          <th className="py-2.5 px-3 text-right">Acciones</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E6E6EC]">
                        {salesInvoices.map((doc) => (
                          <tr key={doc.iddoc} className="even:bg-[#FAFAFC] hover:bg-[#E9E9E9]/50 transition-colors">
                            <td className="py-2.5 px-3 font-mono font-semibold text-[#08080A]">{doc.codigo}</td>
                            <td className="py-2.5 px-3 font-mono text-[#8C8C96]">{doc.codserie}</td>
                            <td className="py-2.5 px-3 font-mono text-[#8C8C96]">{doc.fecha}</td>
                            <td className="py-2.5 px-3 text-[#52525A] max-w-xs truncate">{doc.observaciones || '—'}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#08080A]">{doc.neto.toFixed(2)} €</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#08080A]">
                              {doc.total.toFixed(2)} €
                            </td>
                            <td className="py-2.5 px-3 font-semibold text-[#08080A]">
                              {doc.pagada ? 'Pagada' : 'Pendiente'}
                            </td>
                            <td className="py-2.5 px-3 text-right">{renderDocActions(doc)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* TAB: ALBARANES, PEDIDOS Y PRESUPUESTOS */}
            {activeTab === 'albaranes' && (
              <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
                <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC] flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#08080A]">
                    Albaranes, Pedidos y Presupuestos de {workspace.client.nombre}
                  </span>
                  <div className="flex items-center gap-1 p-1 bg-[#E9E9E9] border border-[#E6E6EC] rounded-xl">
                    {(['Todos', 'Albaran', 'Pedido', 'Presupuesto'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setNonInvoiceFilter(t)}
                        className={`px-2.5 py-1 text-[11px] font-medium rounded-lg transition-colors ${
                          nonInvoiceFilter === t ? 'bg-[#000000] text-white shadow-sm' : 'text-[#52525A] hover:text-[#08080A] hover:bg-[#FFFFFF]'
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
                {filteredNonInvoiceSales.length === 0 ? (
                  <div className="p-6 text-xs text-[#8C8C96] text-center">
                    No hay documentos de este tipo para {workspace.client.nombre}.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-[#FAFAFC] border-b border-[#E6E6EC] text-[#52525A] font-semibold">
                        <tr>
                          <th className="py-2.5 px-3">Código</th>
                          <th className="py-2.5 px-3">Tipo</th>
                          <th className="py-2.5 px-3">Fecha</th>
                          <th className="py-2.5 px-3 text-right">Neto</th>
                          <th className="py-2.5 px-3 text-right">Total</th>
                          <th className="py-2.5 px-3">Estado</th>
                          <th className="py-2.5 px-3 text-right">Acciones</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E6E6EC]">
                        {filteredNonInvoiceSales.map((doc) => (
                          <tr key={doc.iddoc} className="even:bg-[#FAFAFC] hover:bg-[#E9E9E9]/50 transition-colors">
                            <td className="py-2.5 px-3 font-mono font-semibold text-[#08080A]">{doc.codigo}</td>
                            <td className="py-2.5 px-3 font-medium text-[#52525A]">{doc.tipodoc}</td>
                            <td className="py-2.5 px-3 font-mono text-[#8C8C96]">{doc.fecha}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#08080A]">{doc.neto.toFixed(2)} €</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#08080A]">
                              {doc.total.toFixed(2)} €
                            </td>
                            <td className="py-2.5 px-3 text-[#8C8C96]">
                              {doc.editable ? 'Editable' : 'Agrupado / Facturado'}
                            </td>
                            <td className="py-2.5 px-3 text-right">{renderDocActions(doc)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* TAB: PROVEEDORES Y COMPRAS DEL CLIENTE */}
            {activeTab === 'suppliers' && (
              <div className="space-y-5">
                <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
                  <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC] flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#08080A] flex items-center gap-2">
                      <Users className="w-4 h-4" />
                      Proveedores vinculados a {workspace.client.nombre} ({workspace.suppliers.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setQuickMode('purchase')}
                      className="text-xs font-semibold text-[#08080A] hover:underline"
                    >
                      + Registrar factura de proveedor
                    </button>
                  </div>
                  {workspace.suppliers.length === 0 ? (
                    <div className="p-6 text-xs text-[#8C8C96] text-center">
                      No hay proveedores vinculados todavía a este cliente.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 p-4">
                      {workspace.suppliers.map((sup) => (
                        <div key={sup.key} className="p-4 bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl space-y-2">
                          <div className="flex items-center justify-between text-[11px] font-mono text-[#8C8C96]">
                            <span>{sup.codproveedor || 'EXTERNO'}</span>
                            <span>{sup.regimeniva}</span>
                          </div>
                          <div className="text-sm font-bold text-[#08080A]">{sup.nombre}</div>
                          <div className="text-xs font-mono text-[#52525A]">NIF / CIF: {sup.cifnif}</div>
                          {sup.services.length > 0 && (
                            <div className="text-xs text-[#8C8C96]">
                              Servicios: {sup.services.join(', ')}
                            </div>
                          )}
                          <div className="pt-2 border-t border-[#E6E6EC] flex items-center justify-between text-xs font-mono text-[#52525A]">
                            <span>{sup.invoicesCount} facturas</span>
                            <span className="font-bold text-[#08080A]">{sup.totalSpent.toFixed(2)} €</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
                  <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC] flex items-center gap-2 text-xs font-semibold text-[#08080A]">
                    <FileText className="w-4 h-4" />
                    Facturas de proveedores asociadas a {workspace.client.nombre} ({workspace.purchaseDocs.length})
                  </div>
                  {workspace.purchaseDocs.length === 0 ? (
                    <div className="p-6 text-xs text-[#8C8C96] text-center">
                      No hay facturas de proveedores asociadas a este cliente.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead className="bg-[#FAFAFC] border-b border-[#E6E6EC] text-[#52525A] font-semibold">
                          <tr>
                            <th className="py-2.5 px-3">Código</th>
                            <th className="py-2.5 px-3">Fecha</th>
                            <th className="py-2.5 px-3">Proveedor</th>
                            <th className="py-2.5 px-3">Concepto</th>
                            <th className="py-2.5 px-3 text-right">Neto</th>
                            <th className="py-2.5 px-3 text-right">Total</th>
                            <th className="py-2.5 px-3">Estado</th>
                            <th className="py-2.5 px-3 text-right">Acciones</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E6E6EC]">
                          {workspace.purchaseDocs.map((doc) => (
                            <tr key={doc.iddoc} className="even:bg-[#FAFAFC] hover:bg-[#E9E9E9]/50 transition-colors">
                              <td className="py-2.5 px-3 font-mono font-semibold text-[#08080A]">{doc.codigo}</td>
                              <td className="py-2.5 px-3 font-mono text-[#8C8C96]">{doc.fecha}</td>
                              <td className="py-2.5 px-3 font-medium text-[#08080A]">{doc.nombre_sujeto}</td>
                              <td className="py-2.5 px-3 text-[#52525A] max-w-xs truncate">
                                {doc.lines[0]?.descripcion || doc.observaciones || '—'}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#08080A]">{doc.neto.toFixed(2)} €</td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#08080A]">
                                {doc.total.toFixed(2)} €
                              </td>
                              <td className="py-2.5 px-3 font-semibold text-[#08080A]">
                                {doc.pagada ? 'Pagada' : 'Pendiente'}
                              </td>
                              <td className="py-2.5 px-3 text-right">{renderDocActions(doc)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB: DOMINIOS Y HOSTING */}
            {activeTab === 'domains' && (
              <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
                <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC] flex items-center gap-2 text-xs font-semibold text-[#08080A]">
                  <Globe className="w-4 h-4" />
                  Dominios y Hosting de {workspace.client.nombre}
                </div>
                {workspace.domains.length === 0 ? (
                  <div className="p-6 text-xs text-[#8C8C96] text-center">
                    Este cliente no tiene dominios ni hosting registrados.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-[#FAFAFC] border-b border-[#E6E6EC] text-[#52525A] font-semibold">
                        <tr>
                          <th className="py-2.5 px-3">Dominio / Servicio</th>
                          <th className="py-2.5 px-3">Tipo</th>
                          <th className="py-2.5 px-3">Proveedor</th>
                          <th className="py-2.5 px-3">Renovación</th>
                          <th className="py-2.5 px-3 text-right">Coste Prov.</th>
                          <th className="py-2.5 px-3 text-right">PVP Cliente</th>
                          <th className="py-2.5 px-3">Facturas vinculadas</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E6E6EC]">
                        {workspace.domains.map((d) => (
                          <tr key={d.id} className="even:bg-[#FAFAFC] hover:bg-[#E9E9E9]/50 transition-colors">
                            <td className="py-2.5 px-3 font-semibold text-[#08080A]">{d.dominio}</td>
                            <td className="py-2.5 px-3 text-[#52525A]">{d.tipo}</td>
                            <td className="py-2.5 px-3 text-[#52525A]">{d.proveedor}</td>
                            <td className="py-2.5 px-3 font-mono text-[#8C8C96]">{d.fecha_renovacion}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#08080A]">
                              {Number(d.coste_compra).toFixed(2)} €
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#08080A]">
                              {Number(d.precio_cliente).toFixed(2)} €
                            </td>
                            <td className="py-2.5 px-3 font-mono text-[11px] text-[#8C8C96]">
                              {d.codigo_factura_venta ? `Venta: ${d.codigo_factura_venta}` : 'Sin fact. venta'}
                              {d.codigo_factura_compra ? ` · Compra: ${d.codigo_factura_compra}` : ''}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* TAB: INCIDENCIAS Y HORAS DE MANTENIMIENTO */}
            {activeTab === 'maintenance' && (
              <div className="space-y-5">
                {workspace.maintenance?.planAndSummary && (
                  <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.06em] text-[#08080A]">
                        <Clock className="w-4 h-4" />
                        Bolsa de mantenimiento · {formatMonthLabelEs(workspace.maintenance.month)}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            const maint = workspace.maintenance;
                            if (!maint?.planAndSummary) return;
                            try {
                              const res = await api.erp.archiveMaintenanceReportToTeleDisco({
                                codcliente: workspace.client.codcliente,
                                mes: maint.month,
                                observaciones_cierre: maint.planAndSummary.report.observaciones_cierre,
                              });
                              const msg = `Informe PDF (${maint.month}) archivado en ${res.virtualPath}.`;
                              setStatusMsg(msg);
                              onStatusMessage?.(msg);
                              await onDriveMutated?.();
                            } catch (err) {
                              setErrorMsg(
                                err instanceof Error ? err.message : 'No se pudo archivar el informe en TeleDisco.'
                              );
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#08080A] bg-[#FFFFFF] border border-[#E6E6EC] hover:bg-[#E9E9E9] rounded-xl whitespace-nowrap shrink-0 transition-colors"
                        >
                          <UploadCloud className="w-3.5 h-3.5" />
                          Archivar en TeleDisco
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const maint = workspace.maintenance;
                            if (!maint?.planAndSummary) return;
                            const monthIncidents = maint.incidents.filter((i) => i.fecha.startsWith(maint.month));
                            downloadMaintenanceReportPdf({
                              companyName: resolvedCompany.nombre,
                              companyCif: resolvedCompany.cifnif,
                              companyCity: resolvedCompany.ciudad,
                              companyCountry: resolvedCompany.codpais,
                              companyPhone: resolvedCompany.telefono,
                              companyEmail: resolvedCompany.email,
                              studioWeb: invoiceProfile?.studioWeb,
                              studioHandle: invoiceProfile?.studioHandle,
                              clientCode: workspace.client.codcliente,
                              clientName: workspace.client.nombre,
                              clientCif: workspace.client.cifnif,
                              clientEmail: workspace.client.email,
                              month: maint.month,
                              generatedAt: new Date().toISOString().slice(0, 10),
                              summary: maint.planAndSummary.summary,
                              incidents: monthIncidents,
                              observacionesCierre: maint.planAndSummary.report.observaciones_cierre,
                              codigoFacturaExceso: maint.planAndSummary.report.codigo_factura_exceso,
                            });
                            setStatusMsg(`Informe mensual PDF (${maint.month}) descargado.`);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl whitespace-nowrap shrink-0 transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Descargar informe PDF
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                      <div className="p-3.5 bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl">
                        <div className="text-[11px] font-mono uppercase text-[#8C8C96]">Bolsa incluida</div>
                        <div className="text-base font-bold font-mono tabular-nums text-[#08080A] mt-0.5">
                          {workspace.maintenance.planAndSummary.summary.horasIncluidas.toFixed(2)} h/mes
                        </div>
                      </div>
                      <div className="p-3.5 bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl">
                        <div className="text-[11px] font-mono uppercase text-[#8C8C96]">Computables mes</div>
                        <div className="text-base font-bold font-mono tabular-nums text-[#08080A] mt-0.5">
                          {workspace.maintenance.planAndSummary.summary.horasComputables.toFixed(2)} h
                        </div>
                      </div>
                      <div className="p-3.5 bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl">
                        <div className="text-[11px] font-mono uppercase text-[#8C8C96]">
                          {workspace.maintenance.planAndSummary.summary.horasExcedidas > 0 ? 'Exceso mes' : 'Disponible'}
                        </div>
                        <div className="text-base font-bold font-mono tabular-nums text-[#08080A] mt-0.5">
                          {workspace.maintenance.planAndSummary.summary.horasExcedidas > 0
                            ? `+${workspace.maintenance.planAndSummary.summary.horasExcedidas.toFixed(2)} h`
                            : `${workspace.maintenance.planAndSummary.summary.horasRestantes.toFixed(2)} h`}
                        </div>
                      </div>
                      <div className="p-3.5 bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl">
                        <div className="text-[11px] font-mono uppercase text-[#8C8C96]">Importe exceso</div>
                        <div className="text-base font-bold font-mono tabular-nums text-[#08080A] mt-0.5">
                          {workspace.maintenance.planAndSummary.summary.importeExceso.toFixed(2)} €
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <form
                  onSubmit={handleQuickIncidentSubmit}
                  className="bg-[#FAFAFC] border border-[#E6E6EC] rounded-2xl p-5 space-y-3 text-xs"
                >
                  <div className="font-semibold text-[#08080A]">
                    Registrar incidencia rápida para {workspace.client.nombre}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    <div>
                      <label htmlFor="cw-inc-fecha" className="block font-medium text-[#52525A] mb-1">
                        Fecha
                      </label>
                      <input
                        id="cw-inc-fecha"
                        type="date"
                        required
                        value={quickIncident.fecha}
                        onChange={(e) => setQuickIncident((p) => ({ ...p, fecha: e.target.value }))}
                        className="w-full px-2.5 py-1.5 font-mono bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000]"
                      />
                    </div>
                    <div className="lg:col-span-2">
                      <label htmlFor="cw-inc-titulo" className="block font-medium text-[#52525A] mb-1">
                        Incidencia atendida
                      </label>
                      <input
                        id="cw-inc-titulo"
                        type="text"
                        required
                        placeholder="Ej. Error 500 en checkout o ajuste DNS"
                        value={quickIncident.titulo}
                        onChange={(e) => setQuickIncident((p) => ({ ...p, titulo: e.target.value }))}
                        className="w-full px-2.5 py-1.5 bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] placeholder:text-[#8C8C96] focus:outline-none focus:border-[#000000]"
                      />
                    </div>
                    <div>
                      <label htmlFor="cw-inc-horas" className="block font-medium text-[#52525A] mb-1">
                        Duración (h)
                      </label>
                      <input
                        id="cw-inc-horas"
                        type="number"
                        step="0.25"
                        min="0.1"
                        required
                        value={quickIncident.duracion_horas}
                        onChange={(e) =>
                          setQuickIncident((p) => ({ ...p, duracion_horas: Number(e.target.value) || 0.25 }))
                        }
                        className="w-full px-2.5 py-1.5 font-mono tabular-nums bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000]"
                      />
                    </div>
                    <div className="flex items-end">
                      <button
                        type="submit"
                        className="w-full px-3 py-2 text-xs font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl whitespace-nowrap transition-colors"
                      >
                        Guardar horas
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#52525A]">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={quickIncident.facturable}
                        onChange={(e) => setQuickIncident((p) => ({ ...p, facturable: e.target.checked }))}
                        className="accent-[#000000]"
                      />
                      Computa en bolsa mensual
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={quickIncident.visible_cliente}
                        onChange={(e) => setQuickIncident((p) => ({ ...p, visible_cliente: e.target.checked }))}
                        className="accent-[#000000]"
                      />
                      Visible en informe mensual del cliente
                    </label>
                  </div>
                </form>

                <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
                  <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC] text-xs font-semibold text-[#08080A]">
                    Histórico de incidencias de {workspace.client.nombre} ({workspace.maintenance?.incidents.length ?? 0})
                  </div>
                  {!workspace.maintenance || workspace.maintenance.incidents.length === 0 ? (
                    <div className="p-6 text-xs text-[#8C8C96] text-center">
                      No hay incidencias registradas para este cliente.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead className="bg-[#FAFAFC] border-b border-[#E6E6EC] text-[#52525A] font-semibold">
                          <tr>
                            <th className="py-2.5 px-3">Fecha</th>
                            <th className="py-2.5 px-3">Canal / Categoría</th>
                            <th className="py-2.5 px-3">Incidencia y resolución</th>
                            <th className="py-2.5 px-3">Técnico</th>
                            <th className="py-2.5 px-3 text-right">Duración</th>
                            <th className="py-2.5 px-3">Computa</th>
                            <th className="py-2.5 px-3">Informe</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E6E6EC]">
                          {workspace.maintenance.incidents.map((inc) => (
                            <tr key={inc.id} className="even:bg-[#FAFAFC] hover:bg-[#E9E9E9]/50 transition-colors">
                              <td className="py-2.5 px-3 font-mono text-[#8C8C96] whitespace-nowrap">{inc.fecha}</td>
                              <td className="py-2.5 px-3 text-[#52525A]">
                                <div className="font-medium text-[#08080A]">{inc.canal}</div>
                                <div className="text-[11px] text-[#8C8C96]">{inc.categoria}</div>
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="font-semibold text-[#08080A]">{inc.titulo}</div>
                                {inc.descripcion && (
                                  <div className="text-[11px] text-[#8C8C96] mt-0.5">{inc.descripcion}</div>
                                )}
                              </td>
                              <td className="py-2.5 px-3 font-mono text-[#52525A]">{inc.tecnico}</td>
                              <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#08080A] whitespace-nowrap">
                                {inc.duracion_horas.toFixed(2)} h ({formatHoursToHm(inc.duracion_horas)})
                              </td>
                              <td className="py-2.5 px-3 font-medium text-[#52525A]">
                                {inc.facturable ? 'Sí' : 'Cortesía'}
                              </td>
                              <td className="py-2.5 px-3 font-medium text-[#52525A]">
                                {inc.visible_cliente ? 'Visible' : 'Interno'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB: RECIBOS */}
            {activeTab === 'receipts' && (
              <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
                <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC] text-xs font-semibold text-[#08080A]">
                  Recibos de cobro y pagos vinculados a {workspace.client.nombre}
                </div>
                {workspace.receipts.length === 0 ? (
                  <div className="p-6 text-xs text-[#8C8C96] text-center">No hay recibos asociados a este cliente.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-[#FAFAFC] border-b border-[#E6E6EC] text-[#52525A] font-semibold">
                        <tr>
                          <th className="py-2.5 px-3">Documento</th>
                          <th className="py-2.5 px-3">Tipo</th>
                          <th className="py-2.5 px-3">Tercero</th>
                          <th className="py-2.5 px-3">Vencimiento</th>
                          <th className="py-2.5 px-3 text-right">Importe</th>
                          <th className="py-2.5 px-3">Estado</th>
                          <th className="py-2.5 px-3 text-right">Acción</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E6E6EC]">
                        {workspace.receipts.map((rec) => (
                          <tr key={rec.idrecibo} className="even:bg-[#FAFAFC] hover:bg-[#E9E9E9]/50 transition-colors">
                            <td className="py-2.5 px-3 font-mono font-semibold text-[#08080A]">
                              {rec.codigo_doc} #{rec.numero}
                            </td>
                            <td className="py-2.5 px-3 text-[#52525A]">
                              {rec.modulo === 'sales' ? 'Cobro cliente' : 'Pago proveedor'}
                            </td>
                            <td className="py-2.5 px-3 text-[#52525A]">{rec.nombre_sujeto}</td>
                            <td className="py-2.5 px-3 font-mono text-[#8C8C96]">{rec.vencimiento}</td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#08080A]">
                              {Number(rec.importe).toFixed(2)} €
                            </td>
                            <td className="py-2.5 px-3 font-semibold text-[#08080A]">
                              {rec.pagado ? `Pagado (${rec.fechapago})` : 'Pendiente'}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <button
                                type="button"
                                onClick={() => handleToggleReceipt(rec.idrecibo)}
                                className="px-2.5 py-1 text-[11px] font-semibold bg-[#000000] text-white rounded-lg hover:bg-[#1A1A1E] transition-colors"
                              >
                                {rec.pagado ? 'Reabrir' : rec.modulo === 'sales' ? 'Cobrar' : 'Pagar'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      <InvoiceTemplateModal
        doc={previewDoc}
        company={resolvedCompany}
        invoiceProfile={invoiceProfile}
        onClose={() => setPreviewDoc(null)}
        onArchived={() => void onDriveMutated?.()}
        onOpenExplorer={onOpenExplorer}
        onStatusMessage={(msg) => {
          setStatusMsg(msg);
          onStatusMessage?.(msg);
        }}
      />
    </div>
  );
}
