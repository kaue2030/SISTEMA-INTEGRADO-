import { useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  calculateCustomerRisk,
  calculateDocument,
  calculateStockDisponible,
  calculateTarifa,
  calculateVariante,
  generateReceipts,
  validateSpainCif,
  validateSpainDniNie,
  type CalcDocumentInput,
  type CalcLineInput,
  type InvoiceOperation,
  type RegimenIVA,
  type TaxMethod,
} from '../utils/facturascriptsMath';

type SimTab = 'document' | 'pricing' | 'receipts' | 'fiscal';

const DEFAULT_LINES: CalcLineInput[] = [
  {
    id: 'l-1',
    referencia: 'SRV-CLOUD',
    cantidad: 2,
    pvpunitario: 100,
    coste: 45,
    dtopor: 10,
    dtopor2: 0,
    iva: 21,
    recargo: 5.2,
    irpf: 15,
    suplido: false,
    productType: 'normal',
  },
  {
    id: 'l-2',
    referencia: 'TASA-REG',
    cantidad: 1,
    pvpunitario: 35,
    coste: 35,
    dtopor: 0,
    dtopor2: 0,
    iva: 21,
    recargo: 0,
    irpf: 15,
    suplido: true,
    productType: 'normal',
  },
];

export default function CalculatorsView() {
  const [activeTab, setActiveTab] = useState<SimTab>('document');

  // 1. Documento comercial (Calculator + CalculatorModSpain)
  const [docInput, setDocInput] = useState<CalcDocumentInput>({
    kind: 'sales',
    isSpanishCompany: true,
    companyRegimen: 'General',
    subjectRegimen: 'General',
    operacion: 'NONE',
    serieTipo: 'A',
    dtopor1: 5,
    dtopor2: 0,
    tasaconv: 1,
    taxMethod: 'classic',
    decimals: 2,
    lines: DEFAULT_LINES,
  });

  const docResult = useMemo(() => calculateDocument(docInput), [docInput]);

  const applyPreset = (preset: 'general' | 'rebu' | 'aib' | 'adjusted') => {
    if (preset === 'general') {
      setDocInput({
        kind: 'sales',
        isSpanishCompany: true,
        companyRegimen: 'General',
        subjectRegimen: 'General',
        operacion: 'NONE',
        serieTipo: 'A',
        dtopor1: 5,
        dtopor2: 0,
        tasaconv: 1,
        taxMethod: 'classic',
        decimals: 2,
        lines: DEFAULT_LINES,
      });
    } else if (preset === 'rebu') {
      setDocInput({
        kind: 'sales',
        isSpanishCompany: true,
        companyRegimen: 'BienesUsados',
        subjectRegimen: 'General',
        operacion: 'NONE',
        serieTipo: 'A',
        dtopor1: 0,
        dtopor2: 0,
        tasaconv: 1,
        taxMethod: 'classic',
        decimals: 2,
        lines: [
          {
            id: 'rebu-1',
            referencia: 'EQUIPO-2MANO',
            cantidad: 1,
            pvpunitario: 1500,
            coste: 1000,
            dtopor: 0,
            dtopor2: 0,
            iva: 21,
            recargo: 0,
            irpf: 0,
            suplido: false,
            productType: 'second-hand',
          },
        ],
      });
    } else if (preset === 'aib') {
      setDocInput({
        kind: 'purchase',
        isSpanishCompany: true,
        companyRegimen: 'General',
        subjectRegimen: 'General',
        operacion: 'INTRA_COMMUNITY',
        serieTipo: 'A',
        dtopor1: 0,
        dtopor2: 0,
        tasaconv: 1,
        taxMethod: 'classic',
        decimals: 2,
        lines: [
          {
            id: 'aib-1',
            referencia: 'SERVIDOR-UE',
            cantidad: 1,
            pvpunitario: 1000,
            coste: 1000,
            dtopor: 0,
            dtopor2: 0,
            iva: 21,
            recargo: 5.2,
            irpf: 0,
            suplido: false,
            productType: 'normal',
          },
        ],
      });
    } else {
      setDocInput({
        kind: 'sales',
        isSpanishCompany: true,
        companyRegimen: 'General',
        subjectRegimen: 'General',
        operacion: 'NONE',
        serieTipo: 'A',
        dtopor1: 0,
        dtopor2: 0,
        tasaconv: 1,
        taxMethod: 'price-adjusted',
        decimals: 2,
        lines: [
          {
            id: 'adj-1',
            referencia: 'PVP-10EUR',
            cantidad: 3,
            pvpunitario: 8.26446,
            coste: 4,
            dtopor: 0,
            dtopor2: 0,
            iva: 21,
            recargo: 0,
            irpf: 0,
            suplido: false,
            productType: 'normal',
          },
        ],
      });
    }
  };

  const updateLine = (id: string, patch: Partial<CalcLineInput>) => {
    setDocInput((prev) => ({
      ...prev,
      lines: prev.lines.map((line) => (line.id === id ? { ...line, ...patch } : line)),
    }));
  };

  const addLine = () => {
    setDocInput((prev) => ({
      ...prev,
      lines: [
        ...prev.lines,
        {
          id: `l-${Date.now()}`,
          referencia: `ITEM-${prev.lines.length + 1}`,
          cantidad: 1,
          pvpunitario: 50,
          coste: 25,
          dtopor: 0,
          dtopor2: 0,
          iva: 21,
          recargo: 0,
          irpf: 0,
          suplido: false,
          productType: 'normal',
        },
      ],
    }));
  };

  const removeLine = (id: string) => {
    setDocInput((prev) => ({
      ...prev,
      lines: prev.lines.length > 1 ? prev.lines.filter((l) => l.id !== id) : prev.lines,
    }));
  };

  // 2. Tarifa, Variante y Stock
  const [tarifaForm, setTarifaForm] = useState({
    aplicar: 'pvp' as 'coste' | 'pvp',
    cost: 80,
    price: 100,
    valorx: 30,
    valory: 0,
    maxpvp: true,
    mincoste: true,
    margen: 35,
    iva: 21,
    productType: 'normal' as 'normal' | 'second-hand',
    stockCantidad: 24,
    stockReservada: 6,
  });

  const tarifaRes = useMemo(() => calculateTarifa(tarifaForm), [tarifaForm]);
  const varianteRes = useMemo(
    () =>
      calculateVariante({
        coste: tarifaForm.cost,
        precio: tarifaForm.price,
        margen: tarifaForm.margen,
        iva: tarifaForm.iva,
        productType: tarifaForm.productType,
      }),
    [tarifaForm]
  );
  const stockDisp = useMemo(
    () => calculateStockDisponible(tarifaForm.stockCantidad, tarifaForm.stockReservada),
    [tarifaForm.stockCantidad, tarifaForm.stockReservada]
  );

  // 3. Recibos y Riesgo
  const [receiptForm, setReceiptForm] = useState({
    outstanding: 100,
    count: 3,
    unpaidInvoices: 1200,
    paidReceipts: 400,
    editableDeliveryNotes: 300,
    editableOrders: 150,
  });

  const receiptsList = useMemo(
    () => generateReceipts(receiptForm.outstanding, receiptForm.count, 2),
    [receiptForm.outstanding, receiptForm.count]
  );
  const riskRes = useMemo(
    () =>
      calculateCustomerRisk({
        unpaidInvoicesTotal: receiptForm.unpaidInvoices,
        paidReceiptsOnUnpaidInvoices: receiptForm.paidReceipts,
        editableDeliveryNotesTotal: receiptForm.editableDeliveryNotes,
        editableOrdersTotal: receiptForm.editableOrders,
      }),
    [receiptForm]
  );

  // 4. Validador Fiscal (DNI/NIE/CIF)
  const [dniInput, setDniInput] = useState('12345678Z');
  const [cifInput, setCifInput] = useState('B12345674');
  const dniRes = useMemo(() => validateSpainDniNie(dniInput), [dniInput]);
  const cifRes = useMemo(() => validateSpainCif(cifInput), [cifInput]);

  return (
    <div className="space-y-6">
      <div className="bg-[#F9F9F9] border border-[#D5D3D3] rounded-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#E7E5E5]">
          <div>
            <h2 className="text-lg font-semibold text-[#232323]">Simuladores de fórmulas y cálculos verificados</h2>
            <p className="text-sm text-[#6E7174] mt-1">
              Ejecución directa en TypeScript de los algoritmos exactos leídos en Core/Lib y Core/Mod/CalculatorModSpain.php.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E7E5E5] border border-[#D5D3D3] rounded-md">
            {[
              { id: 'document', label: 'Documentos e IVA/REBU' },
              { id: 'pricing', label: 'Tarifas, Variante y Stock' },
              { id: 'receipts', label: 'Recibos y Riesgo' },
              { id: 'fiscal', label: 'Validador DNI / NIE / CIF' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as SimTab)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === tab.id ? 'bg-[#111111] text-[#F9F9F9] shadow-sm' : 'text-[#232323] hover:bg-[#F9F9F9]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {activeTab === 'document' && (
          <div className="mt-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-[#6E7174]">Escenarios rápidos:</span>
                <button
                  type="button"
                  onClick={() => applyPreset('general')}
                  className="px-3 py-1.5 text-xs font-medium bg-[#E7E5E5]/70 hover:bg-[#E7E5E5] text-[#232323] border border-[#D5D3D3] rounded-md whitespace-nowrap shrink-0"
                >
                  Venta general + Suplido
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('rebu')}
                  className="px-3 py-1.5 text-xs font-medium bg-[#E7E5E5]/70 hover:bg-[#E7E5E5] text-[#232323] border border-[#D5D3D3] rounded-md whitespace-nowrap shrink-0"
                >
                  REBU Segunda Mano
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('aib')}
                  className="px-3 py-1.5 text-xs font-medium bg-[#E7E5E5]/70 hover:bg-[#E7E5E5] text-[#232323] border border-[#D5D3D3] rounded-md whitespace-nowrap shrink-0"
                >
                  Compra Intracomunitaria AIB
                </button>
                <button
                  type="button"
                  onClick={() => applyPreset('adjusted')}
                  className="px-3 py-1.5 text-xs font-medium bg-[#E7E5E5]/70 hover:bg-[#E7E5E5] text-[#232323] border border-[#D5D3D3] rounded-md whitespace-nowrap shrink-0"
                >
                  Método price-adjusted
                </button>
              </div>
              <button
                type="button"
                onClick={addLine}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#F9F9F9] bg-[#111111] hover:bg-[#000000] rounded-md whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Añadir línea
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 p-4 bg-[#E7E5E5]/45 border border-[#D5D3D3] rounded-lg">
              <div>
                <label htmlFor="doc-kind" className="block text-xs font-medium text-[#232323] mb-1">
                  Documento
                </label>
                <select
                  id="doc-kind"
                  value={docInput.kind}
                  onChange={(e) => setDocInput((p) => ({ ...p, kind: e.target.value as 'sales' | 'purchase' }))}
                  className="w-full px-2.5 py-2 text-xs bg-white border border-[#D5D3D3] rounded-md text-[#232323]"
                >
                  <option value="sales">Venta (Sales)</option>
                  <option value="purchase">Compra (Purchase)</option>
                </select>
              </div>

              <div>
                <label htmlFor="doc-method" className="block text-xs font-medium text-[#232323] mb-1">
                  taxcalculationmethod
                </label>
                <select
                  id="doc-method"
                  value={docInput.taxMethod}
                  onChange={(e) => setDocInput((p) => ({ ...p, taxMethod: e.target.value as TaxMethod }))}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#D5D3D3] rounded-md text-[#232323]"
                >
                  <option value="classic">classic</option>
                  <option value="price-adjusted">price-adjusted</option>
                </select>
              </div>

              <div>
                <label htmlFor="doc-company-reg" className="block text-xs font-medium text-[#232323] mb-1">
                  Régimen empresa
                </label>
                <select
                  id="doc-company-reg"
                  value={docInput.companyRegimen}
                  onChange={(e) => setDocInput((p) => ({ ...p, companyRegimen: e.target.value as RegimenIVA }))}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#D5D3D3] rounded-md text-[#232323]"
                >
                  <option value="General">General</option>
                  <option value="Recargo">Recargo</option>
                  <option value="BienesUsados">BienesUsados (REBU)</option>
                  <option value="AgenciaViajes">AgenciaViajes</option>
                </select>
              </div>

              <div>
                <label htmlFor="doc-subject-reg" className="block text-xs font-medium text-[#232323] mb-1">
                  Régimen tercero
                </label>
                <select
                  id="doc-subject-reg"
                  value={docInput.subjectRegimen}
                  onChange={(e) => setDocInput((p) => ({ ...p, subjectRegimen: e.target.value as RegimenIVA }))}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#D5D3D3] rounded-md text-[#232323]"
                >
                  <option value="General">General</option>
                  <option value="Recargo">Recargo</option>
                  <option value="Oro">Oro</option>
                  <option value="Agrario">Agrario (REAGYP)</option>
                </select>
              </div>

              <div>
                <label htmlFor="doc-op" className="block text-xs font-medium text-[#232323] mb-1">
                  Operación LIVA
                </label>
                <select
                  id="doc-op"
                  value={docInput.operacion}
                  onChange={(e) => setDocInput((p) => ({ ...p, operacion: e.target.value as InvoiceOperation }))}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#D5D3D3] rounded-md text-[#232323]"
                >
                  <option value="NONE">Nacional estándar</option>
                  <option value="INTRA_COMMUNITY">Intracomunitaria (AIB)</option>
                  <option value="INTRA_COMMUNITY_SERVICES">Servicios UE</option>
                  <option value="REVERSE_CHARGE">Inversión Sujeto Pasivo</option>
                  <option value="EXPORT">Exportación</option>
                  <option value="IMPORT">Importación</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="doc-dto1" className="block text-xs font-medium text-[#232323] mb-1">
                    Dto 1 %
                  </label>
                  <input
                    id="doc-dto1"
                    type="number"
                    step="0.5"
                    value={docInput.dtopor1}
                    onChange={(e) => setDocInput((p) => ({ ...p, dtopor1: Number(e.target.value) || 0 }))}
                    className="w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-white border border-[#D5D3D3] rounded-md text-[#232323]"
                  />
                </div>
                <div>
                  <label htmlFor="doc-dto2" className="block text-xs font-medium text-[#232323] mb-1">
                    Dto 2 %
                  </label>
                  <input
                    id="doc-dto2"
                    type="number"
                    step="0.5"
                    value={docInput.dtopor2}
                    onChange={(e) => setDocInput((p) => ({ ...p, dtopor2: Number(e.target.value) || 0 }))}
                    className="w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-white border border-[#D5D3D3] rounded-md text-[#232323]"
                  />
                </div>
              </div>
            </div>

            <div className="overflow-x-auto border border-[#D5D3D3] rounded-lg bg-white">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-[#E7E5E5]/60 border-b border-[#D5D3D3] text-[#6E7174] font-semibold">
                  <tr>
                    <th className="py-2.5 px-3">Ref.</th>
                    <th className="py-2.5 px-2">Cant.</th>
                    <th className="py-2.5 px-2">PVP Unit.</th>
                    <th className="py-2.5 px-2">Coste</th>
                    <th className="py-2.5 px-2">Dto1 %</th>
                    <th className="py-2.5 px-2">IVA %</th>
                    <th className="py-2.5 px-2">RE %</th>
                    <th className="py-2.5 px-2">IRPF %</th>
                    <th className="py-2.5 px-2">Tipo</th>
                    <th className="py-2.5 px-2">Suplido</th>
                    <th className="py-2.5 px-2 text-right">Neto línea</th>
                    <th className="py-2.5 px-2"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7E5E5]">
                  {docInput.lines.map((line, i) => {
                    const computed = docResult.lines[i];
                    return (
                      <tr key={line.id} className="even:bg-[#E7E5E5]/20">
                        <td className="py-2 px-3">
                          <input
                            aria-label={`Referencia línea ${i + 1}`}
                            type="text"
                            value={line.referencia}
                            onChange={(e) => updateLine(line.id, { referencia: e.target.value })}
                            className="w-24 px-2 py-1 font-mono border border-[#D5D3D3] rounded bg-white text-[#232323]"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            aria-label={`Cantidad línea ${i + 1}`}
                            type="number"
                            step="1"
                            value={line.cantidad}
                            onChange={(e) => updateLine(line.id, { cantidad: Number(e.target.value) || 0 })}
                            className="w-14 px-2 py-1 font-mono tabular-nums border border-[#D5D3D3] rounded bg-white text-[#232323]"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            aria-label={`PVP unitario línea ${i + 1}`}
                            type="number"
                            step="0.01"
                            value={line.pvpunitario}
                            onChange={(e) => updateLine(line.id, { pvpunitario: Number(e.target.value) || 0 })}
                            className="w-20 px-2 py-1 font-mono tabular-nums border border-[#D5D3D3] rounded bg-white text-[#232323]"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            aria-label={`Coste línea ${i + 1}`}
                            type="number"
                            step="0.01"
                            value={line.coste}
                            onChange={(e) => updateLine(line.id, { coste: Number(e.target.value) || 0 })}
                            className="w-16 px-2 py-1 font-mono tabular-nums border border-[#D5D3D3] rounded bg-white text-[#232323]"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            aria-label={`Descuento línea ${i + 1}`}
                            type="number"
                            step="1"
                            value={line.dtopor}
                            onChange={(e) => updateLine(line.id, { dtopor: Number(e.target.value) || 0 })}
                            className="w-14 px-2 py-1 font-mono tabular-nums border border-[#D5D3D3] rounded bg-white text-[#232323]"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            aria-label={`IVA línea ${i + 1}`}
                            type="number"
                            step="1"
                            value={line.iva}
                            onChange={(e) => updateLine(line.id, { iva: Number(e.target.value) || 0 })}
                            className="w-14 px-2 py-1 font-mono tabular-nums border border-[#D5D3D3] rounded bg-white text-[#232323]"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            aria-label={`Recargo línea ${i + 1}`}
                            type="number"
                            step="0.1"
                            value={line.recargo}
                            onChange={(e) => updateLine(line.id, { recargo: Number(e.target.value) || 0 })}
                            className="w-14 px-2 py-1 font-mono tabular-nums border border-[#D5D3D3] rounded bg-white text-[#232323]"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <input
                            aria-label={`IRPF línea ${i + 1}`}
                            type="number"
                            step="1"
                            value={line.irpf}
                            onChange={(e) => updateLine(line.id, { irpf: Number(e.target.value) || 0 })}
                            className="w-14 px-2 py-1 font-mono tabular-nums border border-[#D5D3D3] rounded bg-white text-[#232323]"
                          />
                        </td>
                        <td className="py-2 px-2">
                          <select
                            aria-label={`Tipo producto línea ${i + 1}`}
                            value={line.productType}
                            onChange={(e) =>
                              updateLine(line.id, { productType: e.target.value as CalcLineInput['productType'] })
                            }
                            className="px-2 py-1 border border-[#D5D3D3] rounded bg-white text-[#232323]"
                          >
                            <option value="normal">Normal</option>
                            <option value="second-hand">2ª mano</option>
                            <option value="travel">Viajes</option>
                          </select>
                        </td>
                        <td className="py-2 px-2 text-center">
                            <input
                              aria-label={`Suplido línea ${i + 1}`}
                              type="checkbox"
                              checked={line.suplido}
                              onChange={(e) => updateLine(line.id, { suplido: e.target.checked })}
                              className="w-4 h-4 accent-[#111111]"
                            />
                          </td>
                          <td className="py-2 px-2 text-right font-mono tabular-nums font-medium text-[#232323]">
                            {computed ? computed.docNeto.toFixed(2) : '0.00'}
                          </td>
                          <td className="py-2 px-2 text-right">
                            <button
                              type="button"
                              onClick={() => removeLine(line.id)}
                              aria-label={`Eliminar línea ${line.referencia}`}
                              className="p-1 text-[#6E7174] hover:text-[#111111]"
                            >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 bg-[#E7E5E5]/45 border border-[#D5D3D3] rounded-lg p-4">
                <div className="text-xs font-semibold text-[#232323] mb-3">
                  Desglose de bloques IVA (Calculator::accumulate / round)
                </div>
                {docResult.ivaBuckets.length === 0 ? (
                  <p className="text-xs text-[#6E7174]">Sin bloques imponibles (solo suplidos o importe cero).</p>
                ) : (
                  <table className="w-full text-left text-xs font-mono tabular-nums">
                    <thead>
                      <tr className="border-b border-[#D5D3D3] text-[#6E7174]">
                        <th className="py-1.5 pr-3">Clave</th>
                        <th className="py-1.5 pr-3 text-right">Neto</th>
                        <th className="py-1.5 pr-3 text-right">IVA</th>
                        <th className="py-1.5 text-right">Recargo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D5D3D3]">
                      {docResult.ivaBuckets.map((b) => (
                        <tr key={b.key}>
                          <td className="py-2 pr-3 font-semibold text-[#232323]">
                            {b.iva}% | RE {b.recargo}%
                          </td>
                          <td className="py-2 pr-3 text-right text-[#232323]">{b.neto.toFixed(2)} €</td>
                          <td className="py-2 pr-3 text-right text-[#232323]">{b.totaliva.toFixed(2)} €</td>
                          <td className="py-2 text-right text-[#232323]">{b.totalrecargo.toFixed(2)} €</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                <div className="mt-3 pt-3 border-t border-[#D5D3D3] text-xs text-[#232323]">
                  Factor <span className="font-mono">getEUDiscount()</span> ={' '}
                  <span className="font-mono font-semibold text-[#232323] tabular-nums">
                    {docResult.euDiscount.toFixed(4)}
                  </span>{' '}
                  · Fórmula: <span className="font-mono">(1 - dtopor1/100) * (1 - dtopor2/100)</span>
                </div>
              </div>

              <div className="lg:col-span-5 bg-[#232323] text-[#F9F9F9] rounded-lg p-5">
                <div className="text-xs text-[#E7E5E5]">Totales del documento (Calculator.php:260-275)</div>
                <dl className="mt-3 space-y-2 text-sm tabular-nums">
                  <div className="flex justify-between">
                    <dt className="text-[#E7E5E5]">Neto sin dto. global</dt>
                    <dd className="font-mono">{docResult.netosindto.toFixed(2)} €</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#E7E5E5]">Neto imponible</dt>
                    <dd className="font-mono">{docResult.neto.toFixed(2)} €</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#E7E5E5]">Suplidos</dt>
                    <dd className="font-mono">{docResult.totalsuplidos.toFixed(2)} €</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#E7E5E5]">Total IVA</dt>
                    <dd className="font-mono">{docResult.totaliva.toFixed(2)} €</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#E7E5E5]">Recargo equivalencia</dt>
                    <dd className="font-mono">{docResult.totalrecargo.toFixed(2)} €</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#E7E5E5]">Retención IRPF</dt>
                    <dd className="font-mono text-[#E7E5E5]">-{docResult.totalirpf.toFixed(2)} €</dd>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-[#6E7174]/40 text-base font-semibold">
                    <dt>Total documento</dt>
                    <dd className="font-mono text-[#111111] bg-[#F9F9F9] px-2 py-0.5 rounded">
                      {docResult.total.toFixed(2)} €
                    </dd>
                  </div>
                  <div className="flex justify-between text-xs text-[#E7E5E5]">
                    <dt>Beneficio estimado (neto - coste)</dt>
                    <dd className="font-mono">{docResult.totalbeneficio.toFixed(2)} €</dd>
                  </div>
                </dl>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'pricing' && (
          <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 space-y-4 bg-[#E7E5E5]/45 border border-[#D5D3D3] rounded-lg p-5">
              <h3 className="text-sm font-semibold text-[#232323]">Parámetros Tarifa, Variante y Stock</h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label htmlFor="tar-aplicar" className="block text-[#6E7174] mb-1">
                    Modo Tarifa::apply
                  </label>
                  <select
                    id="tar-aplicar"
                    value={tarifaForm.aplicar}
                    onChange={(e) => setTarifaForm((p) => ({ ...p, aplicar: e.target.value as 'coste' | 'pvp' }))}
                    className="w-full px-2.5 py-1.5 bg-white border border-[#D5D3D3] rounded text-[#232323]"
                  >
                    <option value="pvp">Sobre PVP (pvp - X% - Y)</option>
                    <option value="coste">Sobre Coste (coste + X% + Y)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="tar-type" className="block text-[#6E7174] mb-1">
                    Tipo producto (Variante)
                  </label>
                  <select
                    id="tar-type"
                    value={tarifaForm.productType}
                    onChange={(e) =>
                      setTarifaForm((p) => ({ ...p, productType: e.target.value as 'normal' | 'second-hand' }))
                    }
                    className="w-full px-2.5 py-1.5 bg-white border border-[#D5D3D3] rounded text-[#232323]"
                  >
                    <option value="normal">Estándar</option>
                    <option value="second-hand">Segunda mano (REBU)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="tar-cost" className="block text-[#6E7174] mb-1">
                    Coste (€)
                  </label>
                  <input
                    id="tar-cost"
                    type="number"
                    value={tarifaForm.cost}
                    onChange={(e) => setTarifaForm((p) => ({ ...p, cost: Number(e.target.value) || 0 }))}
                    className="w-full px-2.5 py-1.5 font-mono tabular-nums bg-white border border-[#D5D3D3] rounded text-[#232323]"
                  />
                </div>
                <div>
                  <label htmlFor="tar-price" className="block text-[#6E7174] mb-1">
                    PVP base (€)
                  </label>
                  <input
                    id="tar-price"
                    type="number"
                    value={tarifaForm.price}
                    onChange={(e) => setTarifaForm((p) => ({ ...p, price: Number(e.target.value) || 0 }))}
                    className="w-full px-2.5 py-1.5 font-mono tabular-nums bg-white border border-[#D5D3D3] rounded text-[#232323]"
                  />
                </div>
                <div>
                  <label htmlFor="tar-x" className="block text-[#6E7174] mb-1">
                    Valor X (%)
                  </label>
                  <input
                    id="tar-x"
                    type="number"
                    value={tarifaForm.valorx}
                    onChange={(e) => setTarifaForm((p) => ({ ...p, valorx: Number(e.target.value) || 0 }))}
                    className="w-full px-2.5 py-1.5 font-mono tabular-nums bg-white border border-[#D5D3D3] rounded text-[#232323]"
                  />
                </div>
                <div>
                  <label htmlFor="tar-y" className="block text-[#6E7174] mb-1">
                    Valor Y fijo (€)
                  </label>
                  <input
                    id="tar-y"
                    type="number"
                    value={tarifaForm.valory}
                    onChange={(e) => setTarifaForm((p) => ({ ...p, valory: Number(e.target.value) || 0 }))}
                    className="w-full px-2.5 py-1.5 font-mono tabular-nums bg-white border border-[#D5D3D3] rounded text-[#232323]"
                  />
                </div>
                <div>
                  <label htmlFor="var-margen" className="block text-[#6E7174] mb-1">
                    Margen Variante (%)
                  </label>
                  <input
                    id="var-margen"
                    type="number"
                    value={tarifaForm.margen}
                    onChange={(e) => setTarifaForm((p) => ({ ...p, margen: Number(e.target.value) || 0 }))}
                    className="w-full px-2.5 py-1.5 font-mono tabular-nums bg-white border border-[#D5D3D3] rounded text-[#232323]"
                  />
                </div>
                <div>
                  <label htmlFor="var-iva" className="block text-[#6E7174] mb-1">
                    IVA Variante (%)
                  </label>
                  <input
                    id="var-iva"
                    type="number"
                    value={tarifaForm.iva}
                    onChange={(e) => setTarifaForm((p) => ({ ...p, iva: Number(e.target.value) || 0 }))}
                    className="w-full px-2.5 py-1.5 font-mono tabular-nums bg-white border border-[#D5D3D3] rounded text-[#232323]"
                  />
                </div>
                <div>
                  <label htmlFor="stk-cant" className="block text-[#6E7174] mb-1">
                    Stock cantidad
                  </label>
                  <input
                    id="stk-cant"
                    type="number"
                    value={tarifaForm.stockCantidad}
                    onChange={(e) => setTarifaForm((p) => ({ ...p, stockCantidad: Number(e.target.value) || 0 }))}
                    className="w-full px-2.5 py-1.5 font-mono tabular-nums bg-white border border-[#D5D3D3] rounded text-[#232323]"
                  />
                </div>
                <div>
                  <label htmlFor="stk-res" className="block text-[#6E7174] mb-1">
                    Stock reservado
                  </label>
                  <input
                    id="stk-res"
                    type="number"
                    value={tarifaForm.stockReservada}
                    onChange={(e) => setTarifaForm((p) => ({ ...p, stockReservada: Number(e.target.value) || 0 }))}
                    className="w-full px-2.5 py-1.5 font-mono tabular-nums bg-white border border-[#D5D3D3] rounded text-[#232323]"
                  />
                </div>
              </div>
              <div className="flex flex-wrap gap-4 pt-2 text-xs text-[#232323]">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={tarifaForm.maxpvp}
                    onChange={(e) => setTarifaForm((p) => ({ ...p, maxpvp: e.target.checked }))}
                    className="accent-[#111111]"
                  />
                  Tope maxpvp
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={tarifaForm.mincoste}
                    onChange={(e) => setTarifaForm((p) => ({ ...p, mincoste: e.target.checked }))}
                    className="accent-[#111111]"
                  />
                  Suelo mincoste (prioritario sobre maxpvp)
                </label>
              </div>
            </div>

            <div className="lg:col-span-6 space-y-4">
              <div className="p-5 bg-white border border-[#D5D3D3] rounded-lg">
                <div className="text-xs text-[#6E7174]">Core/Model/Tarifa.php:65-95</div>
                <div className="mt-2 flex items-baseline justify-between">
                  <span className="text-sm font-medium text-[#232323]">Precio final de tarifa</span>
                  <span className="text-2xl font-bold font-mono tabular-nums text-[#232323]">
                    {tarifaRes.finalPrice.toFixed(2)} €
                  </span>
                </div>
                <div className="mt-1 text-xs text-[#6E7174] font-mono tabular-nums">
                  Bruto sin acotar: {tarifaRes.rawPrice.toFixed(2)} € · Límite aplicado: {tarifaRes.clampedBy}
                </div>
              </div>

              <div className="p-5 bg-white border border-[#D5D3D3] rounded-lg">
                <div className="text-xs text-[#6E7174]">Core/Model/Variante.php:271-304</div>
                <div className="mt-2 flex items-baseline justify-between">
                  <span className="text-sm font-medium text-[#232323]">Precio guardado por margen</span>
                  <span className="text-lg font-semibold font-mono tabular-nums text-[#232323]">
                    {varianteRes.savedPrecio.toFixed(2)} €
                  </span>
                </div>
                <div className="mt-2 flex items-baseline justify-between">
                  <span className="text-sm font-medium text-[#232323]">PVP con IVA (priceWithTax)</span>
                  <span className="text-xl font-bold font-mono tabular-nums text-[#111111]">
                    {varianteRes.priceWithTax.toFixed(2)} €
                  </span>
                </div>
              </div>

              <div className="p-5 bg-white border border-[#D5D3D3] rounded-lg">
                <div className="text-xs text-[#6E7174]">Core/Model/Stock.php:164</div>
                <div className="mt-2 flex items-baseline justify-between">
                  <span className="text-sm font-medium text-[#232323]">Stock disponible = max(0, cantidad - reservada)</span>
                  <span className="text-xl font-bold font-mono tabular-nums text-[#232323]">{stockDisp} uds.</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'receipts' && (
          <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 p-5 bg-[#E7E5E5]/45 border border-[#D5D3D3] rounded-lg space-y-4">
              <h3 className="text-sm font-semibold text-[#232323]">ReceiptGenerator.php (máx. 100 recibos, umbral 1.5x)</h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label htmlFor="rec-total" className="block text-[#6E7174] mb-1">
                    Importe pendiente (€)
                  </label>
                  <input
                    id="rec-total"
                    type="number"
                    step="0.01"
                    value={receiptForm.outstanding}
                    onChange={(e) => setReceiptForm((p) => ({ ...p, outstanding: Number(e.target.value) || 0 }))}
                    className="w-full px-2.5 py-1.5 font-mono tabular-nums bg-white border border-[#D5D3D3] rounded text-[#232323]"
                  />
                </div>
                <div>
                  <label htmlFor="rec-count" className="block text-[#6E7174] mb-1">
                    Número de plazos (1–100)
                  </label>
                  <input
                    id="rec-count"
                    type="number"
                    min="1"
                    max="100"
                    value={receiptForm.count}
                    onChange={(e) => setReceiptForm((p) => ({ ...p, count: Number(e.target.value) || 1 }))}
                    className="w-full px-2.5 py-1.5 font-mono tabular-nums bg-white border border-[#D5D3D3] rounded text-[#232323]"
                  />
                </div>
              </div>
              <div className="pt-2 border-t border-[#D5D3D3]">
                <div className="text-xs text-[#6E7174] mb-2">
                  Recibos generados ({receiptsList.length}):
                </div>
                <div className="flex flex-wrap gap-2">
                  {receiptsList.map((val, idx) => (
                    <span
                      key={idx}
                      className="px-2.5 py-1 bg-white border border-[#D5D3D3] rounded text-xs font-mono tabular-nums text-[#232323]"
                    >
                      #{idx + 1}: {val.toFixed(2)} €
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="lg:col-span-6 p-5 bg-[#E7E5E5]/45 border border-[#D5D3D3] rounded-lg space-y-4">
              <h3 className="text-sm font-semibold text-[#232323]">CustomerRiskTools::getCurrent()</h3>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label htmlFor="rsk-inv" className="block text-[#6E7174] mb-1">
                    Facturas no pagadas (€)
                  </label>
                  <input
                    id="rsk-inv"
                    type="number"
                    value={receiptForm.unpaidInvoices}
                    onChange={(e) => setReceiptForm((p) => ({ ...p, unpaidInvoices: Number(e.target.value) || 0 }))}
                    className="w-full px-2.5 py-1.5 font-mono tabular-nums bg-white border border-[#D5D3D3] rounded text-[#232323]"
                  />
                </div>
                <div>
                  <label htmlFor="rsk-rec" className="block text-[#6E7174] mb-1">
                    Recibos ya pagados (€)
                  </label>
                  <input
                    id="rsk-rec"
                    type="number"
                    value={receiptForm.paidReceipts}
                    onChange={(e) => setReceiptForm((p) => ({ ...p, paidReceipts: Number(e.target.value) || 0 }))}
                    className="w-full px-2.5 py-1.5 font-mono tabular-nums bg-white border border-[#D5D3D3] rounded text-[#232323]"
                  />
                </div>
                <div>
                  <label htmlFor="rsk-alb" className="block text-[#6E7174] mb-1">
                    Albaranes editables (€)
                  </label>
                  <input
                    id="rsk-alb"
                    type="number"
                    value={receiptForm.editableDeliveryNotes}
                    onChange={(e) =>
                      setReceiptForm((p) => ({ ...p, editableDeliveryNotes: Number(e.target.value) || 0 }))
                    }
                    className="w-full px-2.5 py-1.5 font-mono tabular-nums bg-white border border-[#D5D3D3] rounded text-[#232323]"
                  />
                </div>
                <div>
                  <label htmlFor="rsk-ped" className="block text-[#6E7174] mb-1">
                    Pedidos editables (€)
                  </label>
                  <input
                    id="rsk-ped"
                    type="number"
                    value={receiptForm.editableOrders}
                    onChange={(e) => setReceiptForm((p) => ({ ...p, editableOrders: Number(e.target.value) || 0 }))}
                    className="w-full px-2.5 py-1.5 font-mono tabular-nums bg-white border border-[#D5D3D3] rounded text-[#232323]"
                  />
                </div>
              </div>
              <div className="pt-3 border-t border-[#D5D3D3] flex items-baseline justify-between">
                <span className="text-xs text-[#6E7174]">
                  Riesgo en facturas: <span className="font-mono text-[#232323]">{riskRes.invoicesRisk.toFixed(2)} €</span>
                </span>
                <span className="text-lg font-bold font-mono tabular-nums text-[#232323]">
                  Riesgo total: {riskRes.totalRisk.toFixed(2)} €
                </span>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'fiscal' && (
          <div className="mt-5 grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="p-5 bg-[#E7E5E5]/45 border border-[#D5D3D3] rounded-lg space-y-3">
              <div className="text-xs text-[#6E7174]">Core/Lib/FiscalNumberValidator.php:115-148</div>
              <label htmlFor="dni-input" className="block text-sm font-semibold text-[#232323]">
                Validador DNI / NIE (módulo 23)
              </label>
              <input
                id="dni-input"
                type="text"
                value={dniInput}
                onChange={(e) => setDniInput(e.target.value)}
                placeholder="Ej. 12345678Z o X1234567L"
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D5D3D3] rounded-md text-[#232323]"
              />
              <div className={`text-sm font-medium ${dniRes.valid ? 'text-[#111111]' : 'text-[#525252]'}`}>
                {dniRes.valid ? 'Válido' : 'Inválido'} · {dniRes.reason}
              </div>
              <div className="text-xs font-mono text-[#6E7174]">Normalizado: {dniRes.normalized || '—'}</div>
            </div>

            <div className="p-5 bg-[#E7E5E5]/45 border border-[#D5D3D3] rounded-lg space-y-3">
              <div className="text-xs text-[#6E7174]">Core/Lib/FiscalNumberValidator.php:87-113</div>
              <label htmlFor="cif-input" className="block text-sm font-semibold text-[#232323]">
                Validador CIF España (módulo 10)
              </label>
              <input
                id="cif-input"
                type="text"
                value={cifInput}
                onChange={(e) => setCifInput(e.target.value)}
                placeholder="Ej. B12345674"
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-[#D5D3D3] rounded-md text-[#232323]"
              />
              <div className={`text-sm font-medium ${cifRes.valid ? 'text-[#111111]' : 'text-[#525252]'}`}>
                {cifRes.valid ? 'Válido' : 'Inválido'} · {cifRes.reason}
              </div>
              <div className="text-xs font-mono text-[#6E7174]">Normalizado: {cifRes.normalized || '—'}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
