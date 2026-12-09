import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Download, FileText, Plus, Search, Trash2 } from 'lucide-react';
import { api, apiRequest, type GroupKaiaStatePayload } from '../../api/client';
import {
  calculateDocument,
  calculateTarifa,
  validateSpainCif,
  validateSpainDniNie,
  type InvoiceOperation,
  type RegimenIVA,
  type TaxMethod,
} from '../../utils/facturascriptsMath';
import { downloadDocumentPdf } from '../../utils/invoicePdf';
import { KaiaPresupuestosTab } from '../groupkaia/KaiaPresupuestosTab';
import InvoiceTemplateModal, {
  toPdfDocumentInput,
  type EnrichedInvoiceDocument,
  type ErpCompanyContext,
  type ErpInvoiceProfileContext,
} from './InvoiceTemplateModal';

interface SubjectRow {
  codcliente?: string;
  codproveedor?: string;
  nombre: string;
  cifnif: string;
  regimeniva: RegimenIVA;
  codtarifa?: string;
  codpago: string;
  riesgomax?: number;
  riesgoActual?: number;
  email: string;
  telefono: string;
  ciudad: string;
}

interface ProductRow {
  idproducto: number;
  referencia: string;
  descripcion: string;
  tipo: 'normal' | 'second-hand';
  codimpuesto: string;
  iva: number;
  coste: number;
  precio: number;
  disponible: number;
}

interface TarifaRow {
  codtarifa: string;
  nombre: string;
  aplicar: 'coste' | 'pvp';
  valorx: number;
  valory: number;
  maxpvp: number;
  mincoste: number;
}

interface DocumentLineRow {
  idlinea: number;
  referencia: string;
  descripcion: string;
  cantidad: number;
  pvpunitario: number;
  coste: number;
  dtopor: number;
  dtopor2: number;
  iva: number;
  recargo: number;
  irpf: number;
  suplido: number;
  product_type: 'normal' | 'second-hand' | 'travel';
  pvptotal: number;
}

interface DocumentRow extends EnrichedInvoiceDocument {
  hora: string;
  dtopor1: number;
  dtopor2: number;
  totalbeneficio: number;
  editable: number;
  pagada: number;
  observaciones: string;
  codcliente_relacionado?: string;
  nombre_cliente_relacionado?: string;
  kaia_quote_num?: string;
  kaia_project_id?: string;
  lines: DocumentLineRow[];
}

interface ReceiptRow {
  idrecibo: number;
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

interface BuilderLine {
  id: string;
  referencia: string;
  descripcion: string;
  cantidad: number;
  pvpunitario: number;
  coste: number;
  dtopor: number;
  dtopor2: number;
  iva: number;
  recargo: number;
  irpf: number;
  suplido: boolean;
  productType: 'normal' | 'second-hand' | 'travel';
}

interface Props {
  modulo: 'sales' | 'purchase';
  company?: ErpCompanyContext;
  invoiceProfile?: ErpInvoiceProfileContext;
  companyName?: string;
  companyCif?: string;
  companyRegimen: RegimenIVA;
  companyCountry: string;
  taxMethod: TaxMethod;
  onOpenClientWorkspace?: (codcliente: string) => void;
  onOpenProjectFolder?: (projectId: string) => void;
  onDriveMutated?: () => void | Promise<void>;
  onOpenExplorer?: (virtualPath: string) => void;
  onStatusMessage?: (msg: string) => void;
  onKaiaQuoteSaved?: () => void | Promise<void>;
  initialClientForQuote?: { codcliente: string; nombre: string; ciudad?: string } | null;
  onClearInitialClientForQuote?: () => void;
}

type SubTab = 'docs' | 'new' | 'receipts' | 'subjects' | 'tarifas';

export default function DocumentsModuleView({
  modulo,
  company,
  invoiceProfile,
  companyName,
  companyCif,
  companyRegimen,
  companyCountry,
  taxMethod,
  onOpenClientWorkspace,
  onOpenProjectFolder,
  onDriveMutated,
  onOpenExplorer,
  onStatusMessage,
  onKaiaQuoteSaved,
  initialClientForQuote,
  onClearInitialClientForQuote,
}: Props) {
  const [subTab, setSubTab] = useState<SubTab>('docs');
  const [salesNewMode, setSalesNewMode] = useState<'kaia-quote' | 'fiscal-doc'>('fiscal-doc');
  const [kaiaState, setKaiaState] = useState<GroupKaiaStatePayload | null>(null);
  const [quotePrefillNonce, setQuotePrefillNonce] = useState(0);
  const [docs, setDocs] = useState<DocumentRow[]>([]);
  const [receipts, setReceipts] = useState<ReceiptRow[]>([]);
  const [subjects, setSubjects] = useState<SubjectRow[]>([]);
  const [linkedCustomers, setLinkedCustomers] = useState<SubjectRow[]>([]);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [tarifas, setTarifas] = useState<TarifaRow[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<{ codpago: string; descripcion: string }[]>([]);
  const [typeFilter, setTypeFilter] = useState<'Todos' | 'Presupuesto' | 'Pedido' | 'Albaran' | 'Factura'>('Todos');
  const [groupByClient, setGroupByClient] = useState(true);
  const [search, setSearch] = useState('');
  const [previewDoc, setPreviewDoc] = useState<DocumentRow | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const resolvedCompany: ErpCompanyContext = useMemo(
    () =>
      company || {
        nombre: companyName || 'FacturaScripts ERP',
        cifnif: companyCif || 'B12345674',
        regimeniva: companyRegimen,
        codpais: companyCountry,
      },
    [company, companyName, companyCif, companyRegimen, companyCountry]
  );

  // Builder state
  const [docTipo, setDocTipo] = useState<'Pedido' | 'Albaran' | 'Factura'>('Factura');
  const [codserie, setCodserie] = useState<'A' | 'R'>('A');
  const [codsujeto, setCodsujeto] = useState('');
  const [codclienteRelacionado, setCodclienteRelacionado] = useState('');
  const [operacion, setOperacion] = useState<InvoiceOperation>('NONE');
  const [codpago, setCodpago] = useState('CONT');
  const [dtopor1, setDtopor1] = useState(0);
  const [dtopor2, setDtopor2] = useState(0);
  const [observaciones, setObservaciones] = useState('');
  const [builderLines, setBuilderLines] = useState<BuilderLine[]>([
    {
      id: 'init-1',
      referencia: 'SRV-IMPLANT',
      descripcion: 'Servicio profesional estándar',
      cantidad: 1,
      pvpunitario: 250,
      coste: 100,
      dtopor: 0,
      dtopor2: 0,
      iva: 21,
      recargo: 0,
      irpf: 0,
      suplido: false,
      productType: 'normal',
    },
  ]);

  // Subject create state
  const [newSubject, setNewSubject] = useState({
    nombre: '',
    cifnif: '',
    regimeniva: 'General' as RegimenIVA,
    codtarifa: '',
    codpago: 'CONT',
    riesgomax: 5000,
    email: '',
    telefono: '',
    ciudad: '',
  });

  // Tarifa create state
  const [newTarifa, setNewTarifa] = useState({
    codtarifa: '',
    nombre: '',
    aplicar: 'pvp' as 'coste' | 'pvp',
    valorx: 10,
    valory: 0,
    maxpvp: true,
    mincoste: true,
  });

  // Guided Compras flow state (Paso 1: Buscar/alta proveedor -> Paso 2: Rellenar gasto/compra)
  const [supplierQuery, setSupplierQuery] = useState('');
  const [showQuickSupplierForm, setShowQuickSupplierForm] = useState(false);
  const [purchaseStep, setPurchaseStep] = useState<'supplier' | 'details'>('supplier');
  const [quickSupplier, setQuickSupplier] = useState({
    nombre: '',
    cifnif: '',
    regimeniva: 'General' as RegimenIVA,
    codpago: 'CONT',
    email: '',
    telefono: '',
    ciudad: '',
  });

  const isSales = modulo === 'sales';
  const subjectLabel = isSales ? 'Cliente' : 'Proveedor';

  const loadAll = useCallback(async () => {
    try {
      const [docsRes, recRes, subjRes, prodRes, catRes, custRes, kaiaRes] = await Promise.all([
        apiRequest<DocumentRow[]>(`/api/erp/documents?modulo=${modulo}`),
        apiRequest<ReceiptRow[]>(`/api/erp/receipts?modulo=${modulo}`),
        apiRequest<SubjectRow[]>(isSales ? '/api/erp/customers' : '/api/erp/suppliers'),
        apiRequest<ProductRow[]>('/api/erp/products'),
        apiRequest<{ tarifas: TarifaRow[]; formaspago: { codpago: string; descripcion: string }[] }>('/api/erp/catalogs'),
        isSales ? Promise.resolve([] as SubjectRow[]) : apiRequest<SubjectRow[]>('/api/erp/customers'),
        isSales ? api.groupKaia.getState().catch(() => null) : Promise.resolve(null),
      ]);
      setDocs(docsRes);
      setReceipts(recRes);
      setSubjects(subjRes);
      setLinkedCustomers(isSales ? subjRes : custRes);
      setProducts(prodRes);
      setTarifas(catRes.tarifas);
      setPaymentMethods(catRes.formaspago);
      if (kaiaRes) {
        setKaiaState(kaiaRes);
      }
      if (subjRes.length > 0) {
        const firstCode = isSales ? subjRes[0].codcliente || '' : subjRes[0].codproveedor || '';
        setCodsujeto((prev) => prev || firstCode);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error cargando datos.');
    }
  }, [modulo, isSales]);

  useEffect(() => {
    setSubTab('docs');
    setTypeFilter('Todos');
    setDocTipo('Factura');
    setCodsujeto('');
    setCodclienteRelacionado('');
    setSupplierQuery('');
    setShowQuickSupplierForm(false);
    setPurchaseStep('supplier');
    setStatusMsg('');
    setErrorMsg('');
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (isSales && initialClientForQuote) {
      setSubTab('new');
      setSalesNewMode('kaia-quote');
      setQuotePrefillNonce((n) => n + 1);
    }
  }, [isSales, initialClientForQuote]);

  const activeSubject = useMemo(
    () => subjects.find((s) => (isSales ? s.codcliente : s.codproveedor) === codsujeto),
    [subjects, codsujeto, isSales]
  );

  const filteredSuppliers = useMemo(() => {
    if (isSales) return [];
    const q = supplierQuery.trim().toLowerCase();
    if (!q) return subjects;
    return subjects.filter(
      (s) =>
        s.nombre.toLowerCase().includes(q) ||
        s.cifnif.toLowerCase().includes(q) ||
        (s.codproveedor || '').toLowerCase().includes(q) ||
        (s.ciudad || '').toLowerCase().includes(q)
    );
  }, [isSales, subjects, supplierQuery]);

  const quickSupplierFiscalValid = useMemo(() => {
    if (!quickSupplier.cifnif) return null;
    return validateSpainDniNie(quickSupplier.cifnif).valid || validateSpainCif(quickSupplier.cifnif).valid;
  }, [quickSupplier.cifnif]);

  const openPurchaseWithSupplier = (supplier: SubjectRow) => {
    const code = supplier.codproveedor || '';
    if (!code) return;
    setCodsujeto(code);
    setCodpago(supplier.codpago || 'CONT');
    setDocTipo('Factura');
    setCodserie('A');
    setBuilderLines((prev) => {
      if (prev.length === 1 && prev[0].id === 'init-1' && prev[0].referencia === 'SRV-IMPLANT') {
        return [
          {
            id: 'init-purchase-1',
            referencia: 'DOMINIO',
            descripcion: `Compra dominio / servicio en ${supplier.nombre}`,
            cantidad: 1,
            pvpunitario: 15,
            coste: 15,
            dtopor: 0,
            dtopor2: 0,
            iva: 21,
            recargo: 0,
            irpf: 0,
            suplido: false,
            productType: 'normal',
          },
        ];
      }
      return prev;
    });
    setPurchaseStep('details');
    setSubTab('new');
    setShowQuickSupplierForm(false);
    setErrorMsg('');
  };

  const applyPurchasePreset = (preset: 'domain' | 'hosting' | 'software' | 'service') => {
    const supplierName = activeSubject?.nombre || 'proveedor';
    const presetMap = {
      domain: {
        referencia: 'DOMINIO',
        descripcion: `Registro / renovación dominio (${supplierName})`,
        pvpunitario: 15,
      },
      hosting: {
        referencia: 'HOSTING',
        descripcion: `Hosting / servidor web (${supplierName})`,
        pvpunitario: 60,
      },
      software: {
        referencia: 'SOFTWARE',
        descripcion: `Licencia / suscripción software (${supplierName})`,
        pvpunitario: 39,
      },
      service: {
        referencia: 'GASTO',
        descripcion: `Servicio / gasto profesional (${supplierName})`,
        pvpunitario: 100,
      },
    } as const;
    const chosen = presetMap[preset];
    setBuilderLines((prev) => {
      if (
        prev.length === 1 &&
        (prev[0].id.startsWith('init-') || prev[0].pvpunitario === 0)
      ) {
        return [
          {
            ...prev[0],
            id: `ln-${Date.now()}`,
            referencia: chosen.referencia,
            descripcion: chosen.descripcion,
            cantidad: 1,
            pvpunitario: chosen.pvpunitario,
            coste: chosen.pvpunitario,
            iva: 21,
          },
        ];
      }
      return [
        ...prev,
        {
          id: `ln-${Date.now()}`,
          referencia: chosen.referencia,
          descripcion: chosen.descripcion,
          cantidad: 1,
          pvpunitario: chosen.pvpunitario,
          coste: chosen.pvpunitario,
          dtopor: 0,
          dtopor2: 0,
          iva: 21,
          recargo: 0,
          irpf: 0,
          suplido: false,
          productType: 'normal',
        },
      ];
    });
  };

  const handleQuickCreateSupplier = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await apiRequest<{ ok: boolean; codproveedor: string }>('/api/erp/suppliers', {
        method: 'POST',
        body: JSON.stringify(quickSupplier),
      });
      const createdName = quickSupplier.nombre.trim();
      const createdPago = quickSupplier.codpago || 'CONT';
      await loadAll();
      setCodsujeto(res.codproveedor);
      setCodpago(createdPago);
      setDocTipo('Factura');
      setCodserie('A');
      setBuilderLines([
        {
          id: `init-purchase-${Date.now()}`,
          referencia: 'DOMINIO',
          descripcion: `Compra dominio / servicio en ${createdName}`,
          cantidad: 1,
          pvpunitario: 15,
          coste: 15,
          dtopor: 0,
          dtopor2: 0,
          iva: 21,
          recargo: 0,
          irpf: 0,
          suplido: false,
          productType: 'normal',
        },
      ]);
      setQuickSupplier({
        nombre: '',
        cifnif: '',
        regimeniva: 'General',
        codpago: 'CONT',
        email: '',
        telefono: '',
        ciudad: '',
      });
      setSupplierQuery('');
      setShowQuickSupplierForm(false);
      setPurchaseStep('details');
      setSubTab('new');
      setStatusMsg(`Proveedor ${createdName} (${res.codproveedor}) guardado. Rellena ahora el detalle de la compra.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error guardando proveedor.');
    }
  };

  const liveCalc = useMemo(
    () =>
      calculateDocument({
        kind: modulo,
        isSpanishCompany: companyCountry === 'ESP',
        companyRegimen,
        subjectRegimen: activeSubject?.regimeniva || 'General',
        operacion,
        serieTipo: codserie,
        dtopor1,
        dtopor2,
        tasaconv: 1,
        taxMethod,
        decimals: 2,
        lines: builderLines,
      }),
    [modulo, companyCountry, companyRegimen, activeSubject, operacion, codserie, dtopor1, dtopor2, taxMethod, builderLines]
  );

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return docs.filter((d) => {
      if (typeFilter !== 'Todos' && d.tipodoc !== typeFilter) return false;
      if (!q) return true;
      return (
        d.codigo.toLowerCase().includes(q) ||
        d.nombre_sujeto.toLowerCase().includes(q) ||
        (d.nombre_cliente_relacionado || '').toLowerCase().includes(q)
      );
    });
  }, [docs, typeFilter, search]);

  const salesGroupedByClient = useMemo(() => {
    if (!isSales) return [];
    const groups = new Map<string, { codcliente: string; nombre: string; docs: DocumentRow[] }>();
    for (const d of filteredDocs) {
      const key = d.codsujeto || d.nombre_sujeto;
      if (!groups.has(key)) {
        groups.set(key, { codcliente: d.codsujeto, nombre: d.nombre_sujeto, docs: [] });
      }
      groups.get(key)!.docs.push(d);
    }
    return Array.from(groups.values());
  }, [isSales, filteredDocs]);

  const handleSelectProduct = (lineId: string, ref: string) => {
    const p = products.find((item) => item.referencia === ref);
    if (!p) return;
    let finalPrice = p.precio;
    if (isSales && activeSubject?.codtarifa) {
      const tar = tarifas.find((t) => t.codtarifa === activeSubject.codtarifa);
      if (tar) {
        finalPrice = calculateTarifa({
          aplicar: tar.aplicar,
          cost: p.coste,
          price: p.precio,
          valorx: tar.valorx,
          valory: tar.valory,
          maxpvp: Boolean(tar.maxpvp),
          mincoste: Boolean(tar.mincoste),
        }).finalPrice;
      }
    }
    const recargoDefault = p.iva === 21 ? 5.2 : p.iva === 10 ? 1.4 : p.iva === 4 ? 0.5 : 0;
    setBuilderLines((prev) =>
      prev.map((l) =>
        l.id === lineId
          ? {
              ...l,
              referencia: p.referencia,
              descripcion: p.descripcion,
              pvpunitario: finalPrice,
              coste: p.coste,
              iva: p.iva ?? 21,
              recargo: recargoDefault,
              productType: p.tipo,
            }
          : l
      )
    );
  };

  const handleSaveDocument = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    try {
      const effectiveTipo = isSales ? docTipo : 'Factura';
      const res = await apiRequest<{ codigo: string; total: number; receiptsCreated: number; archivedPath?: string }>('/api/erp/documents', {
        method: 'POST',
        body: JSON.stringify({
          modulo,
          tipodoc: effectiveTipo,
          codserie,
          codsujeto,
          codclienteRelacionado: isSales ? '' : codclienteRelacionado,
          operacion,
          codpago,
          dtopor1,
          dtopor2,
          observaciones,
          lines: builderLines,
        }),
      });
      const msg = `${effectiveTipo} ${res.codigo} guardada por ${res.total.toFixed(2)} €${
        res.receiptsCreated > 0 ? ` (${res.receiptsCreated} recibos y asiento generados)` : ''
      }${res.archivedPath ? ' · PDF archivado en Central Nube' : ''}.`;
      setStatusMsg(msg);
      onStatusMessage?.(msg);
      setSubTab('docs');
      if (!isSales) {
        setPurchaseStep('supplier');
        setCodclienteRelacionado('');
      }
      if (res.archivedPath) {
        await onDriveMutated?.();
      }
      await loadAll();
      if (effectiveTipo === 'Factura') {
        const created = await apiRequest<DocumentRow>(`/api/erp/documents/by-code/${encodeURIComponent(res.codigo)}`);
        setPreviewDoc(created);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error guardando documento.');
    }
  };

  const handleStitch = async (iddoc: number, targetTipo: 'Pedido' | 'Albaran' | 'Factura') => {
    setErrorMsg('');
    try {
      const res = await apiRequest<{ codigo: string; archivedPath?: string }>(`/api/erp/documents/${iddoc}/stitch`, {
        method: 'POST',
        body: JSON.stringify({ targetTipo }),
      });
      const msg = `Documento convertido en ${res.codigo}${res.archivedPath ? ' y archivado en Central Nube' : ''}.`;
      setStatusMsg(msg);
      onStatusMessage?.(msg);
      if (res.archivedPath) {
        await onDriveMutated?.();
      }
      await loadAll();
      if (targetTipo === 'Factura') {
        const created = await apiRequest<DocumentRow>(`/api/erp/documents/by-code/${encodeURIComponent(res.codigo)}`);
        setPreviewDoc(created);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo convertir.');
    }
  };

  const handleRectify = async (iddoc: number) => {
    setErrorMsg('');
    try {
      const res = await apiRequest<{ codigo: string }>(`/api/erp/documents/${iddoc}/rectify`, {
        method: 'POST',
        body: JSON.stringify({ motivo: 'Rectificación emitida desde ERP' }),
      });
      setStatusMsg(`Factura rectificativa ${res.codigo} (Serie R) generada.`);
      await loadAll();
      const created = await apiRequest<DocumentRow>(`/api/erp/documents/by-code/${encodeURIComponent(res.codigo)}`);
      setPreviewDoc(created);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al rectificar.');
    }
  };

  const handleToggleReceipt = async (idrecibo: number) => {
    setErrorMsg('');
    try {
      await apiRequest(`/api/erp/receipts/${idrecibo}/toggle-pay`, { method: 'POST' });
      setStatusMsg(`Estado de cobro/pago del recibo #${idrecibo} actualizado.`);
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error actualizando recibo.');
    }
  };

  const handleSaveSubject = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      await apiRequest(isSales ? '/api/erp/customers' : '/api/erp/suppliers', {
        method: 'POST',
        body: JSON.stringify(newSubject),
      });
      setStatusMsg(`${subjectLabel} ${newSubject.nombre} guardado correctamente.`);
      setNewSubject({
        nombre: '',
        cifnif: '',
        regimeniva: 'General',
        codtarifa: '',
        codpago: 'CONT',
        riesgomax: 5000,
        email: '',
        telefono: '',
        ciudad: '',
      });
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : `Error guardando ${subjectLabel.toLowerCase()}.`);
    }
  };

  const handleSaveTarifa = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      await apiRequest('/api/erp/tarifas', { method: 'POST', body: JSON.stringify(newTarifa) });
      setStatusMsg(`Tarifa ${newTarifa.codtarifa.toUpperCase()} guardada.`);
      setNewTarifa({ codtarifa: '', nombre: '', aplicar: 'pvp', valorx: 10, valory: 0, maxpvp: true, mincoste: true });
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error guardando tarifa.');
    }
  };

  const subjectFiscalValid = useMemo(() => {
    if (!newSubject.cifnif) return null;
    return validateSpainDniNie(newSubject.cifnif).valid || validateSpainCif(newSubject.cifnif).valid;
  }, [newSubject.cifnif]);

  return (
    <div className="space-y-6">
      <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs text-[#8C8C96] font-mono">
            {isSales
              ? 'Módulo Ventas · Gestión comercial, presupuestos y facturas'
              : 'Módulo Compras · Facturas de proveedor, gastos y pagos'}
          </div>
          <h1 className="text-xl font-bold text-[#08080A] mt-0.5 tracking-tight">{isSales ? 'Ventas' : 'Compras'}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E9E9E9] border border-[#E6E6EC] rounded-xl">
          <button
            type="button"
            onClick={() => setSubTab('docs')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
              subTab === 'docs' ? 'bg-[#000000] text-white shadow-sm' : 'text-[#52525A] hover:text-[#08080A] hover:bg-[#FFFFFF]'
            }`}
          >
            {isSales ? `Documentos (${docs.length})` : `Facturas (${docs.length})`}
          </button>
          <button
            type="button"
            onClick={() => {
              if (!isSales) setPurchaseStep('supplier');
              setSubTab('new');
            }}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
              subTab === 'new' ? 'bg-[#000000] text-white shadow-sm' : 'text-[#52525A] hover:text-[#08080A] hover:bg-[#FFFFFF]'
            }`}
          >
            {isSales ? '+ Nuevo documento' : '+ Registrar gasto / factura'}
          </button>
          <button
            type="button"
            onClick={() => setSubTab('receipts')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
              subTab === 'receipts' ? 'bg-[#000000] text-white shadow-sm' : 'text-[#52525A] hover:text-[#08080A] hover:bg-[#FFFFFF]'
            }`}
          >
            Recibos ({receipts.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('subjects')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
              subTab === 'subjects' ? 'bg-[#000000] text-white shadow-sm' : 'text-[#52525A] hover:text-[#08080A] hover:bg-[#FFFFFF]'
            }`}
          >
            {isSales ? `Clientes (${subjects.length})` : `Proveedores (${subjects.length})`}
          </button>
          {isSales && (
            <button
              type="button"
              onClick={() => setSubTab('tarifas')}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                subTab === 'tarifas' ? 'bg-[#000000] text-white shadow-sm' : 'text-[#52525A] hover:text-[#08080A] hover:bg-[#FFFFFF]'
              }`}
            >
              Tarifas ({tarifas.length})
            </button>
          )}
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

      {!isSales && (subTab === 'docs' || (subTab === 'new' && purchaseStep === 'supplier')) && (
        <section
          aria-label="Panel principal de búsqueda y registro de proveedor"
          className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden"
        >
          <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC] flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-mono uppercase tracking-[0.06em] text-[#8C8C96]">
                Paso 1 · Seleccionar o crear proveedor
              </div>
              <h2 className="text-sm font-semibold text-[#08080A]">
                ¿Dónde realizaste la compra o gasto?
              </h2>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowQuickSupplierForm((prev) => {
                  const next = !prev;
                  if (next && supplierQuery.trim() && !quickSupplier.nombre) {
                    setQuickSupplier((q) => ({ ...q, nombre: supplierQuery.trim() }));
                  }
                  return next;
                });
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl whitespace-nowrap shrink-0 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              {showQuickSupplierForm ? 'Volver al buscador' : 'Nuevo proveedor'}
            </button>
          </div>

          <div className="p-5 space-y-4">
            <div className="relative">
              <Search className="w-4 h-4 text-[#8C8C96] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <label htmlFor="purchase-supplier-search" className="sr-only">
                Buscar proveedor por nombre, NIF o código
              </label>
              <input
                id="purchase-supplier-search"
                type="text"
                value={supplierQuery}
                onChange={(e) => {
                  const val = e.target.value;
                  setSupplierQuery(val);
                  if (!showQuickSupplierForm) {
                    setQuickSupplier((q) => ({ ...q, nombre: val.trim() }));
                  }
                }}
                placeholder="Buscar proveedor por nombre, NIF/CIF o código (ej. Dinahost, Hetzner, Raiola)..."
                className="w-full pl-9 pr-3 py-2.5 text-sm bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl text-[#08080A] placeholder:text-[#8C8C96] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
              />
            </div>

            {!showQuickSupplierForm && supplierQuery.trim().length > 0 && filteredSuppliers.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredSuppliers.slice(0, 6).map((sup) => {
                  const code = sup.codproveedor || sup.cifnif;
                  return (
                    <div
                      key={code}
                      className="p-4 bg-[#FAFAFC] border border-[#E6E6EC] rounded-2xl flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-mono text-[#8C8C96]">{code}</span>
                          <span className="text-[11px] font-mono text-[#8C8C96]">{sup.regimeniva}</span>
                        </div>
                        <div className="text-sm font-bold text-[#08080A] truncate">{sup.nombre}</div>
                        <div className="text-xs font-mono text-[#52525A]">
                          NIF / CIF: {sup.cifnif}
                          {sup.ciudad ? ` · ${sup.ciudad}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => openPurchaseWithSupplier(sup)}
                        className="w-full px-3 py-2 text-xs font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl transition-colors"
                      >
                        Seleccionar y rellenar gasto →
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {!showQuickSupplierForm && supplierQuery.trim().length > 0 && filteredSuppliers.length === 0 && (
              <div className="px-4 py-3 bg-[#DCDCE0] border border-[#D4D4DA] rounded-2xl text-xs text-[#52525A]">
                No se encontró <span className="font-semibold text-[#08080A]">«{supplierQuery.trim()}»</span> en proveedores. Pulsa{' '}
                <span className="font-semibold text-[#08080A]">Nuevo proveedor</span> arriba si necesitas crearlo.
              </div>
            )}

            {showQuickSupplierForm && (
              <form
                onSubmit={handleQuickCreateSupplier}
                className="p-4 bg-[#FAFAFC] border border-[#E6E6EC] rounded-2xl space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-[0.06em] text-[#08080A]">
                      Registrar datos de nuevo proveedor
                    </h3>
                    <p className="text-xs text-[#8C8C96] mt-0.5">
                      Guarda su nombre, NIF/CIF y forma de pago para abrir enseguida el detalle de la compra.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div className="sm:col-span-2">
                    <label htmlFor="quick-sup-name" className="block font-medium text-[#08080A] mb-1">
                      Nombre / Razón Social *
                    </label>
                    <input
                      id="quick-sup-name"
                      type="text"
                      required
                      value={quickSupplier.nombre}
                      onChange={(e) => setQuickSupplier((p) => ({ ...p, nombre: e.target.value }))}
                      placeholder={supplierQuery.trim() || 'Ej. Dinahosting S.L.'}
                      className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] placeholder:text-[#8C8C96] focus:outline-none focus:border-[#000000]"
                    />
                  </div>
                  <div>
                    <label htmlFor="quick-sup-cif" className="block font-medium text-[#08080A] mb-1">
                      NIF / CIF *{' '}
                      {quickSupplierFiscalValid !== null && (
                        <span className={quickSupplierFiscalValid ? 'text-[#000000] font-semibold' : 'text-[#8C8C96]'}>
                          ({quickSupplierFiscalValid ? 'Validado' : 'Formato libre/UE'})
                        </span>
                      )}
                    </label>
                    <input
                      id="quick-sup-cif"
                      type="text"
                      required
                      value={quickSupplier.cifnif}
                      onChange={(e) => setQuickSupplier((p) => ({ ...p, cifnif: e.target.value }))}
                      placeholder="Ej. B15805419"
                      className="w-full px-3 py-2 font-mono bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] placeholder:text-[#8C8C96] focus:outline-none focus:border-[#000000]"
                    />
                  </div>
                  <div>
                    <label htmlFor="quick-sup-reg" className="block font-medium text-[#08080A] mb-1">
                      Régimen fiscal
                    </label>
                    <select
                      id="quick-sup-reg"
                      value={quickSupplier.regimeniva}
                      onChange={(e) => setQuickSupplier((p) => ({ ...p, regimeniva: e.target.value as RegimenIVA }))}
                      className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000]"
                    >
                      <option value="General">General</option>
                      <option value="Recargo">Recargo</option>
                      <option value="Exento">Exento</option>
                      <option value="Simplificado">Simplificado</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="quick-sup-pago" className="block font-medium text-[#08080A] mb-1">
                      Forma de pago habitual
                    </label>
                    <select
                      id="quick-sup-pago"
                      value={quickSupplier.codpago}
                      onChange={(e) => setQuickSupplier((p) => ({ ...p, codpago: e.target.value }))}
                      className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000]"
                    >
                      {paymentMethods.map((pm) => (
                        <option key={pm.codpago} value={pm.codpago}>
                          {pm.descripcion}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="quick-sup-email" className="block font-medium text-[#08080A] mb-1">
                      Email
                    </label>
                    <input
                      id="quick-sup-email"
                      type="email"
                      value={quickSupplier.email}
                      onChange={(e) => setQuickSupplier((p) => ({ ...p, email: e.target.value }))}
                      placeholder="facturacion@dinahosting.com"
                      className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] placeholder:text-[#8C8C96] focus:outline-none focus:border-[#000000]"
                    />
                  </div>
                  <div>
                    <label htmlFor="quick-sup-tel" className="block font-medium text-[#08080A] mb-1">
                      Teléfono
                    </label>
                    <input
                      id="quick-sup-tel"
                      type="text"
                      value={quickSupplier.telefono}
                      onChange={(e) => setQuickSupplier((p) => ({ ...p, telefono: e.target.value }))}
                      placeholder="981 000 000"
                      className="w-full px-3 py-2 font-mono bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] placeholder:text-[#8C8C96] focus:outline-none focus:border-[#000000]"
                    />
                  </div>
                  <div>
                    <label htmlFor="quick-sup-city" className="block font-medium text-[#08080A] mb-1">
                      Ciudad
                    </label>
                    <input
                      id="quick-sup-city"
                      type="text"
                      value={quickSupplier.ciudad}
                      onChange={(e) => setQuickSupplier((p) => ({ ...p, ciudad: e.target.value }))}
                      placeholder="Santiago / Madrid"
                      className="w-full px-3 py-2 bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] placeholder:text-[#8C8C96] focus:outline-none focus:border-[#000000]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl transition-colors"
                  >
                    Guardar proveedor y abrir panel de compra →
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>
      )}

      {subTab === 'docs' && (
        <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
          <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC] flex flex-wrap items-center justify-between gap-3">
            {isSales ? (
              <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E9E9E9] border border-[#E6E6EC] rounded-xl">
                {(['Todos', 'Presupuesto', 'Pedido', 'Albaran', 'Factura'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTypeFilter(t)}
                    className={`px-3 py-1 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                      typeFilter === t ? 'bg-[#000000] text-white shadow-sm' : 'text-[#52525A] hover:text-[#08080A] hover:bg-[#FFFFFF]'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            ) : (
              <div className="text-xs font-semibold text-[#08080A]">
                Facturas de compra y gastos ({filteredDocs.length})
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
              {isSales && (
                <div className="flex items-center gap-1 p-1 bg-[#E9E9E9] border border-[#E6E6EC] rounded-xl text-xs">
                  <button
                    type="button"
                    onClick={() => setGroupByClient(true)}
                    className={`px-2.5 py-1 font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                      groupByClient ? 'bg-[#000000] text-white shadow-sm' : 'text-[#52525A] hover:text-[#08080A] hover:bg-[#FFFFFF]'
                    }`}
                  >
                    Por cliente
                  </button>
                  <button
                    type="button"
                    onClick={() => setGroupByClient(false)}
                    className={`px-2.5 py-1 font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                      !groupByClient ? 'bg-[#000000] text-white shadow-sm' : 'text-[#52525A] hover:text-[#08080A] hover:bg-[#FFFFFF]'
                    }`}
                  >
                    Lista única
                  </button>
                </div>
              )}

              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-[#8C8C96] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <label htmlFor="docs-search" className="sr-only">
                  Buscar {isSales ? 'documentos' : 'facturas de compra'}
                </label>
                <input
                  id="docs-search"
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={isSales ? 'Buscar código o cliente...' : 'Buscar código, proveedor o cliente...'}
                  className="w-full pl-9 pr-3 py-1.5 text-sm bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] placeholder:text-[#8C8C96] focus:outline-none focus:border-[#000000]"
                />
              </div>
            </div>
          </div>

          {filteredDocs.length === 0 ? (
            <div className="py-12 px-6 text-center space-y-3">
              <p className="text-sm text-[#8C8C96]">
                {isSales ? 'No hay documentos registrados con este filtro.' : 'No hay facturas de compra registradas con este filtro.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  if (!isSales) setPurchaseStep('supplier');
                  setSubTab('new');
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl whitespace-nowrap shrink-0 transition-colors"
              >
                {isSales ? '+ Crear primer documento' : '+ Registrar primera factura'}
              </button>
            </div>
          ) : isSales && groupByClient ? (
            <div className="p-4 space-y-4">
              {salesGroupedByClient.map((group) => (
                <div key={group.codcliente} className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl overflow-hidden">
                  <div className="px-4 py-3 bg-[#FAFAFC] border-b border-[#E6E6EC] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="text-[11px] font-mono px-2 py-0.5 bg-[#000000] text-white rounded-lg">
                        {group.codcliente}
                      </span>
                      <span className="text-sm font-bold text-[#08080A]">{group.nombre}</span>
                      <span className="text-xs font-mono text-[#8C8C96]">
                        ({group.docs.length} {group.docs.length === 1 ? 'documento' : 'documentos'})
                      </span>
                    </div>
                    {onOpenClientWorkspace && (
                      <button
                        type="button"
                        onClick={() => onOpenClientWorkspace(group.codcliente)}
                        className="text-xs font-semibold text-[#000000] hover:underline"
                      >
                        Abrir ficha (proveedores, facturas y albaranes) →
                      </button>
                    )}
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-[#FAFAFC] border-b border-[#E6E6EC] text-[#52525A] font-semibold">
                        <tr>
                          <th className="py-2 px-3">Código</th>
                          <th className="py-2 px-3">Tipo</th>
                          <th className="py-2 px-3">Fecha</th>
                          <th className="py-2 px-3 text-right">Neto</th>
                          <th className="py-2 px-3 text-right">IVA</th>
                          <th className="py-2 px-3 text-right">Total</th>
                          <th className="py-2 px-3">Estado</th>
                          <th className="py-2 px-3 text-right">Acciones</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E6E6EC]">
                        {group.docs.map((doc) => (
                          <tr key={doc.iddoc} className="even:bg-[#FAFAFC] hover:bg-[#E9E9E9]/50 transition-colors">
                            <td className="py-2.5 px-3 font-mono font-semibold text-[#08080A] whitespace-nowrap">
                              <span>{doc.codigo}</span>
                              {doc.kaia_quote_num && (
                                <span className="ml-1.5 inline-block px-1.5 py-0.5 text-[10px] font-mono bg-[#E9E9E9] text-[#08080A] border border-[#E6E6EC] rounded-lg">
                                  {doc.kaia_quote_num}
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-[#08080A]">{doc.tipodoc}</td>
                            <td className="py-2.5 px-3 font-mono tabular-nums text-[#8C8C96] whitespace-nowrap">
                              {doc.fecha}
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#08080A]">
                              {doc.neto.toFixed(2)} €
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#08080A]">
                              {doc.totaliva.toFixed(2)} €
                            </td>
                            <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#08080A]">
                              {doc.total.toFixed(2)} €
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              {doc.tipodoc === 'Factura' ? (
                                <span className={doc.pagada ? 'text-[#000000] font-semibold' : 'text-[#8C8C96] font-semibold'}>
                                  {doc.pagada ? 'Pagada' : 'Pendiente'}
                                </span>
                              ) : (
                                <span className="text-[#8C8C96]">{doc.editable ? 'Editable' : 'Agrupado'}</span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-2">
                              <button
                                type="button"
                                onClick={() => setPreviewDoc(doc)}
                                className="text-[#000000] hover:underline font-semibold"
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
                                  setStatusMsg(`PDF ${doc.codigo}.pdf generado con la plantilla oficial.`);
                                }}
                                className="text-[#52525A] hover:text-[#000000] hover:underline font-medium inline-flex items-center gap-0.5"
                              >
                                <Download className="w-3 h-3" />
                                PDF
                              </button>
                              {doc.editable === 1 && doc.tipodoc !== 'Factura' && (
                                <button
                                  type="button"
                                  onClick={() => handleStitch(doc.iddoc, 'Factura')}
                                  className="text-[#08080A] hover:underline font-semibold"
                                >
                                  Facturar
                                </button>
                              )}
                              {doc.tipodoc === 'Factura' && doc.codserie === 'A' && (
                                <button
                                  type="button"
                                  onClick={() => handleRectify(doc.iddoc)}
                                  className="text-[#52525A] hover:text-[#000000] hover:underline font-medium"
                                >
                                  Rectificar
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-[#FAFAFC] border-b border-[#E6E6EC] text-[#52525A] font-semibold">
                  <tr>
                    <th className="py-2.5 px-3">Código</th>
                    <th className="py-2.5 px-3">Tipo</th>
                    <th className="py-2.5 px-3">Fecha</th>
                    <th className="py-2.5 px-3">{subjectLabel}</th>
                    {!isSales && <th className="py-2.5 px-3">Cliente asociado</th>}
                    <th className="py-2.5 px-3 text-right">Neto</th>
                    <th className="py-2.5 px-3 text-right">IVA</th>
                    <th className="py-2.5 px-3 text-right">Total</th>
                    <th className="py-2.5 px-3">Estado</th>
                    <th className="py-2.5 px-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E6EC]">
                  {filteredDocs.map((doc) => (
                    <tr key={doc.iddoc} className="even:bg-[#FAFAFC] hover:bg-[#E9E9E9]/50 transition-colors">
                      <td className="py-2.5 px-3 font-mono font-semibold text-[#08080A] whitespace-nowrap">
                        <span>{doc.codigo}</span>
                        {doc.kaia_quote_num && (
                          <span className="ml-1.5 inline-block px-1.5 py-0.5 text-[10px] font-mono bg-[#E9E9E9] text-[#08080A] border border-[#E6E6EC] rounded-lg">
                            {doc.kaia_quote_num}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-[#08080A]">{doc.tipodoc}</td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-[#8C8C96] whitespace-nowrap">
                        {doc.fecha}
                      </td>
                      <td className="py-2.5 px-3 text-[#08080A]">{doc.nombre_sujeto}</td>
                      {!isSales && (
                        <td className="py-2.5 px-3 text-[#8C8C96]">
                          {doc.nombre_cliente_relacionado || 'Gasto estudio'}
                        </td>
                      )}
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#08080A]">
                        {doc.neto.toFixed(2)} €
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#08080A]">
                        {doc.totaliva.toFixed(2)} €
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#08080A]">
                        {doc.total.toFixed(2)} €
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        {doc.tipodoc === 'Factura' ? (
                          <span className={doc.pagada ? 'text-[#000000] font-semibold' : 'text-[#8C8C96] font-semibold'}>
                            {doc.pagada ? 'Pagada' : 'Pendiente'}
                          </span>
                        ) : (
                          <span className="text-[#8C8C96]">{doc.editable ? 'Editable' : 'Agrupado'}</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => setPreviewDoc(doc)}
                          className="text-[#000000] hover:underline font-semibold"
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
                            setStatusMsg(`PDF ${doc.codigo}.pdf generado con la plantilla oficial.`);
                          }}
                          className="text-[#52525A] hover:text-[#000000] hover:underline font-medium inline-flex items-center gap-0.5"
                        >
                          <Download className="w-3 h-3" />
                          PDF
                        </button>
                        {doc.editable === 1 && doc.tipodoc !== 'Factura' && (
                          <button
                            type="button"
                            onClick={() => handleStitch(doc.iddoc, 'Factura')}
                            className="text-[#08080A] hover:underline font-semibold"
                          >
                            Facturar
                          </button>
                        )}
                        {doc.tipodoc === 'Factura' && doc.codserie === 'A' && (
                          <button
                            type="button"
                            onClick={() => handleRectify(doc.iddoc)}
                            className="text-[#52525A] hover:text-[#000000] hover:underline font-medium"
                          >
                            Rectificar
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {subTab === 'new' && isSales && (
        <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-[0.06em] text-[#8C8C96]">
              Modelo único GroupKaia + Contabilidad
            </div>
            <div className="text-xs font-semibold text-[#08080A]">
              {salesNewMode === 'kaia-quote'
                ? 'Presupuesto unificado (Ficha KAIA con sincronización ERP + Central Nube)'
                : 'Documento fiscal directo (Pedido, Albarán o Factura)'}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E9E9E9] border border-[#E6E6EC] rounded-xl">
            <button
              type="button"
              onClick={() => setSalesNewMode('kaia-quote')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                salesNewMode === 'kaia-quote' ? 'bg-[#000000] text-white shadow-sm' : 'text-[#52525A] hover:text-[#08080A] hover:bg-[#FFFFFF]'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Presupuesto (Ficha KAIA)
            </button>
            <button
              type="button"
              onClick={() => {
                setSalesNewMode('fiscal-doc');
                onClearInitialClientForQuote?.();
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                salesNewMode === 'fiscal-doc' ? 'bg-[#000000] text-white shadow-sm' : 'text-[#52525A] hover:text-[#08080A] hover:bg-[#FFFFFF]'
              }`}
            >
              Pedido / Albarán / Factura
            </button>
          </div>
        </div>
      )}

      {subTab === 'new' && isSales && salesNewMode === 'kaia-quote' && kaiaState && (
        <KaiaPresupuestosTab
          theme="light"
          profile={kaiaState.profile}
          quoteCounter={kaiaState.quoteCounter}
          quotes={kaiaState.quotes}
          erpCustomers={subjects
            .filter((s) => Boolean(s.codcliente))
            .map((s) => ({
              codcliente: s.codcliente!,
              nombre: s.nombre,
              cifnif: s.cifnif,
              ciudad: s.ciudad,
            }))}
          prefill={
            initialClientForQuote && (initialClientForQuote.nombre || initialClientForQuote.codcliente)
              ? {
                  codcliente: initialClientForQuote.codcliente,
                  cliente: initialClientForQuote.nombre,
                  nonce: quotePrefillNonce,
                }
              : null
          }
          onSaveQuote={async (quoteInput, codcliente) => {
            const res = await api.groupKaia.saveQuoteProject(quoteInput, codcliente);
            setKaiaState(res.state);
            onClearInitialClientForQuote?.();
            const msg = `Presupuesto ${res.quote.num}${res.erpDoc?.codigo ? ` (${res.erpDoc.codigo})` : ''} guardado en GroupKaia, Contabilidad y Central Nube.`;
            setStatusMsg(msg);
            onStatusMessage?.(msg);
            await Promise.all([loadAll(), onDriveMutated?.(), onKaiaQuoteSaved?.()]);
            return {
              project: res.project,
              quote: res.quote,
              updatedExisting: res.updatedExisting,
              erpDoc: res.erpDoc,
            };
          }}
          onOpenProjectFolder={onOpenProjectFolder}
          onOpenExplorer={onOpenExplorer}
          onOpenAccountingDoc={async (codigo) => {
            try {
              const created = await apiRequest<DocumentRow>(`/api/erp/documents/by-code/${encodeURIComponent(codigo)}`);
              setPreviewDoc(created);
            } catch {
              setSubTab('docs');
            }
          }}
        />
      )}

      {subTab === 'new' && ((isSales && salesNewMode === 'fiscal-doc') || (!isSales && purchaseStep === 'details')) && (
        <form onSubmit={handleSaveDocument} className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
          <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC] flex flex-wrap items-center justify-between gap-3">
            <div>
              {!isSales && (
                <div className="text-[11px] font-mono uppercase tracking-[0.06em] text-[#8C8C96]">
                  Paso 2 · Rellenar detalle del gasto o compra
                </div>
              )}
              <h2 className="text-sm font-semibold text-[#08080A]">
                {isSales ? 'Emitir nuevo documento de venta' : 'Registrar factura de compra o gasto'}
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!isSales && (
                <button
                  type="button"
                  onClick={() => setPurchaseStep('supplier')}
                  className="px-3 py-1.5 text-xs font-medium text-[#08080A] bg-[#FFFFFF] border border-[#E6E6EC] hover:bg-[#E9E9E9] rounded-xl whitespace-nowrap shrink-0 transition-colors"
                >
                  ← Cambiar proveedor
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  setBuilderLines((prev) => [
                    ...prev,
                    {
                      id: `ln-${Date.now()}`,
                      referencia: isSales ? 'NUEVO' : 'GASTO',
                      descripcion: isSales ? 'Concepto adicional' : 'Concepto de compra / gasto',
                      cantidad: 1,
                      pvpunitario: 100,
                      coste: 40,
                      dtopor: 0,
                      dtopor2: 0,
                      iva: 21,
                      recargo: isSales ? 5.2 : 0,
                      irpf: 0,
                      suplido: false,
                      productType: 'normal',
                    },
                  ])
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl whitespace-nowrap shrink-0 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Añadir línea
              </button>
            </div>
          </div>

          <div className="p-6 space-y-5">
            {!isSales && activeSubject && (
              <div className="p-4 bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#8C8C96]">
                    Proveedor seleccionado
                  </div>
                  <div className="text-sm font-bold text-[#08080A]">
                    {activeSubject.nombre}{' '}
                    <span className="font-mono text-xs font-normal text-[#8C8C96]">
                      ({activeSubject.codproveedor} · NIF/CIF {activeSubject.cifnif} · {activeSubject.regimeniva})
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="text-[#8C8C96] mr-1">Gasto rápido:</span>
                  <button
                    type="button"
                    onClick={() => applyPurchasePreset('domain')}
                    className="px-2.5 py-1 bg-[#FFFFFF] border border-[#E6E6EC] hover:bg-[#E9E9E9] text-[#08080A] font-medium rounded-lg transition-colors"
                  >
                    + Dominio
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPurchasePreset('hosting')}
                    className="px-2.5 py-1 bg-[#FFFFFF] border border-[#E6E6EC] hover:bg-[#E9E9E9] text-[#08080A] font-medium rounded-lg transition-colors"
                  >
                    + Hosting
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPurchasePreset('software')}
                    className="px-2.5 py-1 bg-[#FFFFFF] border border-[#E6E6EC] hover:bg-[#E9E9E9] text-[#08080A] font-medium rounded-lg transition-colors"
                  >
                    + Software
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPurchasePreset('service')}
                    className="px-2.5 py-1 bg-[#FFFFFF] border border-[#E6E6EC] hover:bg-[#E9E9E9] text-[#08080A] font-medium rounded-lg transition-colors"
                  >
                    + Servicio
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 p-4 bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl text-xs">
              <div>
                <label htmlFor="new-tipodoc" className="block font-medium text-[#52525A] mb-1">
                  Tipo de documento
                </label>
                {isSales ? (
                  <select
                    id="new-tipodoc"
                    value={docTipo}
                    onChange={(e) => setDocTipo(e.target.value as 'Pedido' | 'Albaran' | 'Factura')}
                    className="w-full px-2.5 py-2 bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000]"
                  >
                    <option value="Pedido">Pedido</option>
                    <option value="Albaran">Albarán</option>
                    <option value="Factura">Factura</option>
                  </select>
                ) : (
                  <input
                    id="new-tipodoc"
                    type="text"
                    readOnly
                    value="Factura de compra"
                    className="w-full px-2.5 py-2 bg-[#E9E9E9] border border-[#E6E6EC] rounded-xl text-[#08080A] font-semibold cursor-default"
                  />
                )}
              </div>

              <div>
                <label htmlFor="new-subject" className="block font-medium text-[#52525A] mb-1">
                  {subjectLabel}
                </label>
                <select
                  id="new-subject"
                  value={codsujeto}
                  onChange={(e) => setCodsujeto(e.target.value)}
                  className="w-full px-2.5 py-2 bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000]"
                >
                  {subjects.map((s) => {
                    const code = s.codcliente || s.codproveedor || s.cifnif;
                    return (
                      <option key={code} value={code}>
                        {code} · {s.nombre} ({s.regimeniva})
                      </option>
                    );
                  })}
                </select>
              </div>

              {!isSales && (
                <div>
                  <label htmlFor="new-linked-client" className="block font-medium text-[#52525A] mb-1">
                    Cliente asociado (opcional)
                  </label>
                  <select
                    id="new-linked-client"
                    value={codclienteRelacionado}
                    onChange={(e) => setCodclienteRelacionado(e.target.value)}
                    className="w-full px-2.5 py-2 bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000]"
                  >
                    <option value="">Sin cliente (gasto interno / herramienta)</option>
                    {linkedCustomers.map((c) => {
                      const code = c.codcliente || c.cifnif;
                      return (
                        <option key={code} value={code}>
                          {code} · {c.nombre}
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

              <div>
                <label htmlFor="new-op" className="block font-medium text-[#52525A] mb-1">
                  Operación fiscal LIVA
                </label>
                <select
                  id="new-op"
                  value={operacion}
                  onChange={(e) => setOperacion(e.target.value as InvoiceOperation)}
                  className="w-full px-2.5 py-2 bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000]"
                >
                  <option value="NONE">Nacional estándar</option>
                  <option value="INTRA_COMMUNITY">Intracomunitaria (AIB)</option>
                  <option value="INTRA_COMMUNITY_SERVICES">Servicios UE</option>
                  <option value="REVERSE_CHARGE">Inversión Sujeto Pasivo</option>
                  <option value="EXPORT">Exportación</option>
                  <option value="IMPORT">Importación</option>
                </select>
              </div>

              <div>
                <label htmlFor="new-pago" className="block font-medium text-[#52525A] mb-1">
                  Forma de pago
                </label>
                <select
                  id="new-pago"
                  value={codpago}
                  onChange={(e) => setCodpago(e.target.value)}
                  className="w-full px-2.5 py-2 bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000]"
                >
                  {paymentMethods.map((pm) => (
                    <option key={pm.codpago} value={pm.codpago}>
                      {pm.descripcion}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="new-serie" className="block font-medium text-[#52525A] mb-1">
                  Serie
                </label>
                <select
                  id="new-serie"
                  value={codserie}
                  onChange={(e) => setCodserie(e.target.value as 'A' | 'R')}
                  className="w-full px-2.5 py-2 bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000]"
                >
                  <option value="A">Serie A · General</option>
                  <option value="R">Serie R · Rectificativa</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="new-dto1" className="block font-medium text-[#52525A] mb-1">
                    Dto. global 1 (%)
                  </label>
                  <input
                    id="new-dto1"
                    type="number"
                    value={dtopor1}
                    onChange={(e) => setDtopor1(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-2 font-mono tabular-nums bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000]"
                  />
                </div>
                <div>
                  <label htmlFor="new-dto2" className="block font-medium text-[#52525A] mb-1">
                    Dto. global 2 (%)
                  </label>
                  <input
                    id="new-dto2"
                    type="number"
                    value={dtopor2}
                    onChange={(e) => setDtopor2(Number(e.target.value) || 0)}
                    className="w-full px-2.5 py-2 font-mono tabular-nums bg-[#FFFFFF] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000]"
                  />
                </div>
              </div>
            </div>

            <div className="overflow-x-auto border border-[#E6E6EC] rounded-xl bg-[#FFFFFF]">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-[#FAFAFC] border-b border-[#E6E6EC] text-[#52525A] font-semibold">
                  <tr>
                    <th className="py-2.5 px-2">{isSales ? 'Catálogo / Ref.' : 'Concepto / Ref.'}</th>
                    <th className="py-2.5 px-2">Descripción</th>
                    <th className="py-2.5 px-2">Cant.</th>
                    <th className="py-2.5 px-2">{isSales ? 'PVP Unit.' : 'Coste Unit.'}</th>
                    <th className="py-2.5 px-2">Dto %</th>
                    <th className="py-2.5 px-2">IVA %</th>
                    <th className="py-2.5 px-2">IRPF %</th>
                    <th className="py-2.5 px-2">Suplido</th>
                    <th className="py-2.5 px-2 text-right">Neto</th>
                    <th className="py-2.5 px-2"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E6EC]">
                  {builderLines.map((line, idx) => (
                    <tr key={line.id} className="even:bg-[#FAFAFC]">
                      <td className="py-2 px-2">
                        {isSales ? (
                          <select
                            aria-label={`Producto línea ${idx + 1}`}
                            value={products.some((p) => p.referencia === line.referencia) ? line.referencia : ''}
                            onChange={(e) => handleSelectProduct(line.id, e.target.value)}
                            className="w-36 px-2 py-1 border border-[#E6E6EC] rounded-lg bg-[#FFFFFF] text-[#08080A] focus:outline-none focus:border-[#000000]"
                          >
                            <option value="">Manual ({line.referencia})</option>
                            {products.map((p) => (
                              <option key={p.referencia} value={p.referencia}>
                                {p.referencia}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            aria-label={`Concepto línea ${idx + 1}`}
                            type="text"
                            value={line.referencia}
                            onChange={(e) =>
                              setBuilderLines((prev) =>
                                prev.map((l) =>
                                  l.id === line.id ? { ...l, referencia: e.target.value.toUpperCase() } : l
                                )
                              )
                            }
                            placeholder="DOMINIO"
                            className="w-32 px-2 py-1 font-mono uppercase border border-[#E6E6EC] rounded-lg bg-[#FFFFFF] text-[#08080A] focus:outline-none focus:border-[#000000]"
                          />
                        )}
                      </td>
                      <td className="py-2 px-2">
                        <input
                          aria-label={`Descripción línea ${idx + 1}`}
                          type="text"
                          value={line.descripcion}
                          onChange={(e) =>
                            setBuilderLines((prev) =>
                              prev.map((l) => (l.id === line.id ? { ...l, descripcion: e.target.value } : l))
                            )
                          }
                          className="min-w-[200px] w-full px-2 py-1 border border-[#E6E6EC] rounded-lg bg-[#FFFFFF] text-[#08080A] focus:outline-none focus:border-[#000000]"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          aria-label={`Cantidad línea ${idx + 1}`}
                          type="number"
                          step="1"
                          value={line.cantidad}
                          onChange={(e) =>
                            setBuilderLines((prev) =>
                              prev.map((l) => (l.id === line.id ? { ...l, cantidad: Number(e.target.value) || 0 } : l))
                            )
                          }
                          className="w-16 px-2 py-1 font-mono tabular-nums border border-[#E6E6EC] rounded-lg bg-[#FFFFFF] text-[#08080A] focus:outline-none focus:border-[#000000]"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          aria-label={`Precio línea ${idx + 1}`}
                          type="number"
                          step="0.01"
                          value={line.pvpunitario}
                          onChange={(e) =>
                            setBuilderLines((prev) =>
                              prev.map((l) => (l.id === line.id ? { ...l, pvpunitario: Number(e.target.value) || 0 } : l))
                            )
                          }
                          className="w-20 px-2 py-1 font-mono tabular-nums border border-[#E6E6EC] rounded-lg bg-[#FFFFFF] text-[#08080A] focus:outline-none focus:border-[#000000]"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          aria-label={`Descuento línea ${idx + 1}`}
                          type="number"
                          step="1"
                          value={line.dtopor}
                          onChange={(e) =>
                            setBuilderLines((prev) =>
                              prev.map((l) => (l.id === line.id ? { ...l, dtopor: Number(e.target.value) || 0 } : l))
                            )
                          }
                          className="w-14 px-2 py-1 font-mono tabular-nums border border-[#E6E6EC] rounded-lg bg-[#FFFFFF] text-[#08080A] focus:outline-none focus:border-[#000000]"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          aria-label={`IVA línea ${idx + 1}`}
                          type="number"
                          step="1"
                          value={line.iva}
                          onChange={(e) =>
                            setBuilderLines((prev) =>
                              prev.map((l) => (l.id === line.id ? { ...l, iva: Number(e.target.value) || 0 } : l))
                            )
                          }
                          className="w-14 px-2 py-1 font-mono tabular-nums border border-[#E6E6EC] rounded-lg bg-[#FFFFFF] text-[#08080A] focus:outline-none focus:border-[#000000]"
                        />
                      </td>
                      <td className="py-2 px-2">
                        <input
                          aria-label={`IRPF línea ${idx + 1}`}
                          type="number"
                          step="1"
                          value={line.irpf}
                          onChange={(e) =>
                            setBuilderLines((prev) =>
                              prev.map((l) => (l.id === line.id ? { ...l, irpf: Number(e.target.value) || 0 } : l))
                            )
                          }
                          className="w-14 px-2 py-1 font-mono tabular-nums border border-[#E6E6EC] rounded-lg bg-[#FFFFFF] text-[#08080A] focus:outline-none focus:border-[#000000]"
                        />
                      </td>
                      <td className="py-2 px-2 text-center">
                        <input
                          aria-label={`Suplido línea ${idx + 1}`}
                          type="checkbox"
                          checked={line.suplido}
                          onChange={(e) =>
                            setBuilderLines((prev) =>
                              prev.map((l) => (l.id === line.id ? { ...l, suplido: e.target.checked } : l))
                            )
                          }
                          className="accent-[#000000]"
                        />
                      </td>
                      <td className="py-2 px-2 text-right font-mono tabular-nums font-semibold text-[#08080A]">
                        {(liveCalc.lines[idx]?.docNeto ?? 0).toFixed(2)} €
                      </td>
                      <td className="py-2 px-2 text-right">
                        <button
                          type="button"
                          aria-label={`Quitar línea ${idx + 1}`}
                          onClick={() =>
                            setBuilderLines((prev) => (prev.length > 1 ? prev.filter((l) => l.id !== line.id) : prev))
                          }
                          className="p-1 text-[#8C8C96] hover:text-[#08080A] transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7">
                <label htmlFor="doc-obs" className="block text-xs font-medium text-[#52525A] mb-1">
                  Observaciones
                </label>
                <textarea
                  id="doc-obs"
                  rows={3}
                  value={observaciones}
                  onChange={(e) => setObservaciones(e.target.value)}
                  placeholder="Notas comerciales o condiciones fiscales..."
                  className="w-full px-3 py-2 text-sm bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl text-[#08080A] placeholder:text-[#8C8C96] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                />
              </div>

              <div className="lg:col-span-5 bg-[#000000] border border-[#08080A] text-white rounded-2xl p-5 space-y-2 text-sm tabular-nums">
                <div className="flex justify-between text-xs text-[#A1A1AA]">
                  <span>Previsión Calculator ({taxMethod})</span>
                  <span>{companyRegimen}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#A1A1AA]">Neto</span>
                  <span className="font-mono">{liveCalc.neto.toFixed(2)} €</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#A1A1AA]">IVA + Recargo</span>
                  <span className="font-mono">{(liveCalc.totaliva + liveCalc.totalrecargo).toFixed(2)} €</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#A1A1AA]">IRPF</span>
                  <span className="font-mono text-[#A1A1AA]">-{liveCalc.totalirpf.toFixed(2)} €</span>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-[#27272A] text-base font-bold">
                  <span>Total a guardar</span>
                  <span className="font-mono text-[#000000] bg-[#FFFFFF] px-2.5 py-0.5 rounded-lg">
                    {liveCalc.total.toFixed(2)} €
                  </span>
                </div>
                <button
                  type="submit"
                  className="w-full mt-3 px-4 py-2.5 text-xs font-semibold text-[#000000] bg-[#FFFFFF] hover:bg-[#E9E9E9] rounded-xl whitespace-nowrap shrink-0 transition-colors"
                >
                  {isSales ? `Guardar ${docTipo}` : 'Guardar factura de compra'}
                </button>
              </div>
            </div>
          </div>
        </form>
      )}

      {subTab === 'receipts' && (
        <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
          <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC]">
            <h2 className="text-sm font-semibold text-[#08080A]">
              Recibos de {isSales ? 'cobro' : 'pago'}
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#FAFAFC] border-b border-[#E6E6EC] text-[#52525A] font-semibold">
                <tr>
                  <th className="py-2.5 px-3">Documento</th>
                  <th className="py-2.5 px-3">Plazo</th>
                  <th className="py-2.5 px-3">{subjectLabel}</th>
                  <th className="py-2.5 px-3">Vencimiento</th>
                  <th className="py-2.5 px-3 text-right">Importe</th>
                  <th className="py-2.5 px-3">Estado</th>
                  <th className="py-2.5 px-3 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E6EC]">
                {receipts.map((rec) => (
                  <tr key={rec.idrecibo} className="even:bg-[#FAFAFC] hover:bg-[#E9E9E9]/50 transition-colors">
                    <td className="py-2.5 px-3 font-mono font-semibold text-[#08080A]">{rec.codigo_doc}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-[#52525A]">#{rec.numero}</td>
                    <td className="py-2.5 px-3 text-[#08080A]">{rec.nombre_sujeto}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-[#8C8C96]">{rec.vencimiento}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#08080A]">
                      {rec.importe.toFixed(2)} €
                    </td>
                    <td className="py-2.5 px-3">
                      <span className={rec.pagado ? 'text-[#08080A] font-semibold' : 'text-[#8C8C96] font-semibold'}>
                        {rec.pagado ? `Pagado (${rec.fechapago})` : 'Pendiente'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleToggleReceipt(rec.idrecibo)}
                        className="px-3 py-1 text-xs font-semibold bg-[#000000] text-white rounded-lg hover:bg-[#1A1A1E] whitespace-nowrap shrink-0 transition-colors"
                      >
                        {rec.pagado ? 'Reabrir' : isSales ? 'Cobrar' : 'Pagar'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {subTab === 'subjects' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
            <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC]">
              <h2 className="text-sm font-semibold text-[#08080A]">
                Listado de {isSales ? 'clientes y riesgo vivo' : 'proveedores'}
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-[#FAFAFC] border-b border-[#E6E6EC] text-[#52525A] font-semibold">
                  <tr>
                    <th className="py-2.5 px-3">Código</th>
                    <th className="py-2.5 px-3">Nombre</th>
                    <th className="py-2.5 px-3">CIF / NIF</th>
                    <th className="py-2.5 px-3">Régimen</th>
                    {isSales && <th className="py-2.5 px-3 text-right">Riesgo actual / Máx.</th>}
                    {isSales && onOpenClientWorkspace && <th className="py-2.5 px-3 text-right">Expediente</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E6EC]">
                  {subjects.map((s) => {
                    const code = s.codcliente || s.codproveedor || s.cifnif;
                    const overRisk = isSales && (s.riesgoActual || 0) > (s.riesgomax || 0);
                    return (
                      <tr key={code} className="even:bg-[#FAFAFC] hover:bg-[#E9E9E9]/50 transition-colors">
                        <td className="py-2.5 px-3 font-mono font-semibold text-[#08080A]">{code}</td>
                        <td className="py-2.5 px-3 text-[#08080A]">{s.nombre}</td>
                        <td className="py-2.5 px-3 font-mono text-[#8C8C96]">{s.cifnif}</td>
                        <td className="py-2.5 px-3 text-[#8C8C96]">{s.regimeniva}</td>
                        {isSales && (
                          <td
                            className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                              overRisk ? 'text-[#08080A] underline' : 'text-[#52525A]'
                            }`}
                          >
                            {(s.riesgoActual || 0).toFixed(2)} € / {(s.riesgomax || 0).toFixed(0)} €
                          </td>
                        )}
                        {isSales && onOpenClientWorkspace && (
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => onOpenClientWorkspace(code)}
                              className="px-2.5 py-1 text-xs font-medium bg-[#FFFFFF] border border-[#E6E6EC] hover:bg-[#E9E9E9] text-[#08080A] rounded-lg whitespace-nowrap transition-colors"
                            >
                              Ver 360° →
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <form onSubmit={handleSaveSubject} className="lg:col-span-4 bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden text-xs">
            <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC]">
              <h3 className="text-sm font-semibold text-[#08080A]">Nuevo {subjectLabel}</h3>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label htmlFor="sub-name" className="block text-[#52525A] font-medium mb-1">
                  Nombre / Razón Social
                </label>
                <input
                  id="sub-name"
                  type="text"
                  required
                  value={newSubject.nombre}
                  onChange={(e) => setNewSubject((p) => ({ ...p, nombre: e.target.value }))}
                  className="w-full px-3 py-2 border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                />
              </div>
              <div>
                <label htmlFor="sub-cif" className="block text-[#52525A] font-medium mb-1">
                  CIF / NIF{' '}
                  {subjectFiscalValid !== null && (
                    <span className={subjectFiscalValid ? 'text-[#08080A] font-semibold' : 'text-[#8C8C96]'}>
                      ({subjectFiscalValid ? 'Validado' : 'Verificar letra/dígito'})
                    </span>
                  )}
                </label>
                <input
                  id="sub-cif"
                  type="text"
                  required
                  value={newSubject.cifnif}
                  onChange={(e) => setNewSubject((p) => ({ ...p, cifnif: e.target.value }))}
                  className="w-full px-3 py-2 font-mono border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                />
              </div>
              <div>
                <label htmlFor="sub-reg" className="block text-[#52525A] font-medium mb-1">
                  Régimen fiscal
                </label>
                <select
                  id="sub-reg"
                  value={newSubject.regimeniva}
                  onChange={(e) => setNewSubject((p) => ({ ...p, regimeniva: e.target.value as RegimenIVA }))}
                  className="w-full px-3 py-2 border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                >
                  <option value="General">General</option>
                  <option value="Recargo">Recargo de equivalencia</option>
                  <option value="Oro">Oro</option>
                  <option value="Agrario">Agrario (REAGYP)</option>
                </select>
              </div>
              {isSales && (
                <div>
                  <label htmlFor="sub-tar" className="block text-[#52525A] font-medium mb-1">
                    Tarifa asignada
                  </label>
                  <select
                    id="sub-tar"
                    value={newSubject.codtarifa}
                    onChange={(e) => setNewSubject((p) => ({ ...p, codtarifa: e.target.value }))}
                    className="w-full px-3 py-2 border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                  >
                    <option value="">Sin tarifa especial</option>
                    {tarifas.map((t) => (
                      <option key={t.codtarifa} value={t.codtarifa}>
                        {t.codtarifa} · {t.nombre}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <button
                type="submit"
                className="w-full px-4 py-2 text-xs font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl whitespace-nowrap shrink-0 transition-colors"
              >
                Guardar {subjectLabel}
              </button>
            </div>
          </form>
        </div>
      )}

      {subTab === 'tarifas' && isSales && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
            <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC]">
              <h2 className="text-sm font-semibold text-[#08080A]">Tarifas de venta</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-[#FAFAFC] border-b border-[#E6E6EC] text-[#52525A] font-semibold">
                  <tr>
                    <th className="py-2.5 px-3">Código</th>
                    <th className="py-2.5 px-3">Nombre</th>
                    <th className="py-2.5 px-3">Base</th>
                    <th className="py-2.5 px-3 text-right">X% / Y€</th>
                    <th className="py-2.5 px-3">Límites</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E6EC]">
                  {tarifas.map((t) => (
                    <tr key={t.codtarifa} className="even:bg-[#FAFAFC] hover:bg-[#E9E9E9]/50 transition-colors">
                      <td className="py-2.5 px-3 font-mono font-semibold text-[#08080A]">{t.codtarifa}</td>
                      <td className="py-2.5 px-3 text-[#08080A]">{t.nombre}</td>
                      <td className="py-2.5 px-3 font-mono text-[#52525A]">{t.aplicar}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#08080A]">
                        {t.valorx}% / {t.valory}€
                      </td>
                      <td className="py-2.5 px-3 text-[#8C8C96]">
                        {t.maxpvp ? 'MaxPVP ' : ''}
                        {t.mincoste ? 'MinCoste' : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <form onSubmit={handleSaveTarifa} className="lg:col-span-5 bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden text-xs">
            <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC]">
              <h3 className="text-sm font-semibold text-[#08080A]">Nueva tarifa</h3>
            </div>
            <div className="p-5 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tf-cod" className="block text-[#52525A] font-medium mb-1">
                    Código
                  </label>
                  <input
                    id="tf-cod"
                    type="text"
                    required
                    value={newTarifa.codtarifa}
                    onChange={(e) => setNewTarifa((p) => ({ ...p, codtarifa: e.target.value }))}
                    className="w-full px-3 py-2 font-mono border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                  />
                </div>
                <div>
                  <label htmlFor="tf-app" className="block text-[#52525A] font-medium mb-1">
                    Aplicar sobre
                  </label>
                  <select
                    id="tf-app"
                    value={newTarifa.aplicar}
                    onChange={(e) => setNewTarifa((p) => ({ ...p, aplicar: e.target.value as 'coste' | 'pvp' }))}
                    className="w-full px-3 py-2 border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                  >
                    <option value="pvp">Sobre PVP (- X% - Y)</option>
                    <option value="coste">Sobre Coste (+ X% + Y)</option>
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="tf-nom" className="block text-[#52525A] font-medium mb-1">
                  Nombre descriptivo
                </label>
                <input
                  id="tf-nom"
                  type="text"
                  required
                  value={newTarifa.nombre}
                  onChange={(e) => setNewTarifa((p) => ({ ...p, nombre: e.target.value }))}
                  className="w-full px-3 py-2 border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tf-vx" className="block text-[#52525A] font-medium mb-1">
                    Valor X (%)
                  </label>
                  <input
                    id="tf-vx"
                    type="number"
                    value={newTarifa.valorx}
                    onChange={(e) => setNewTarifa((p) => ({ ...p, valorx: Number(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 font-mono tabular-nums border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                  />
                </div>
                <div>
                  <label htmlFor="tf-vy" className="block text-[#52525A] font-medium mb-1">
                    Valor Y (€)
                  </label>
                  <input
                    id="tf-vy"
                    type="number"
                    value={newTarifa.valory}
                    onChange={(e) => setNewTarifa((p) => ({ ...p, valory: Number(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 font-mono tabular-nums border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full px-4 py-2 text-xs font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl whitespace-nowrap shrink-0 transition-colors"
              >
                Guardar tarifa
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal de vista previa con plantilla editorial monocromática */}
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
