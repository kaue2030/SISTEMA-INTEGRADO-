import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiRequest } from '../../api/client';

interface ProductItem {
  idproducto: number;
  referencia: string;
  descripcion: string;
  tipo: 'normal' | 'second-hand';
  codimpuesto: string;
  iva: number;
  coste: number;
  precio: number;
  margen: number;
  stockfis: number;
  reservada: number;
  disponible: number;
  nostock: number;
  priceWithTax: number;
}

interface AccountingData {
  subcuentas: { codsubcuenta: string; descripcion: string; debe: number; haber: number; saldo: number }[];
  asientos: {
    idasiento: number;
    numero: number;
    fecha: string;
    concepto: string;
    importe: number;
    doc_codigo: string;
    partidas: { idpartida: number; codsubcuenta: string; concepto: string; debe: number; haber: number }[];
  }[];
}

interface CatalogData {
  impuestos: { codimpuesto: string; descripcion: string; iva: number; recargo: number }[];
  retenciones: { codretencion: string; descripcion: string; porcentaje: number }[];
  series: { codserie: string; descripcion: string; tipo: string }[];
  formaspago: { codpago: string; descripcion: string; plazos: number; dias_vencimiento: number }[];
}

export default function WarehouseAccountingView({ mode }: { mode: 'warehouse' | 'accounting' }) {
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [accounting, setAccounting] = useState<AccountingData | null>(null);
  const [catalogs, setCatalogs] = useState<CatalogData | null>(null);
  const [accTab, setAccTab] = useState<'asientos' | 'subcuentas' | 'catalogs'>('asientos');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [prodForm, setProdForm] = useState({
    referencia: '',
    descripcion: '',
    tipo: 'normal' as 'normal' | 'second-hand',
    codimpuesto: 'IVA21',
    coste: 50,
    margen: 40,
    precio: 70,
    stockfis: 10,
    reservada: 0,
    nostock: false,
  });

  const loadData = useCallback(async () => {
    try {
      if (mode === 'warehouse') {
        const res = await apiRequest<ProductItem[]>('/api/erp/products');
        setProducts(res);
      } else {
        const [acc, cat] = await Promise.all([
          apiRequest<AccountingData>('/api/erp/accounting'),
          apiRequest<CatalogData>('/api/erp/catalogs'),
        ]);
        setAccounting(acc);
        setCatalogs(cat);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error cargando datos.');
    }
  }, [mode]);

  useEffect(() => {
    setStatusMsg('');
    setErrorMsg('');
    loadData();
  }, [loadData]);

  const handleSaveProduct = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      const res = await apiRequest<{ referencia: string; precio: number; priceWithTax: number; disponible: number }>(
        '/api/erp/products',
        {
          method: 'POST',
          body: JSON.stringify(prodForm),
        }
      );
      setStatusMsg(
        `Producto ${res.referencia} guardado: PVP ${res.precio.toFixed(2)} € (con IVA ${res.priceWithTax.toFixed(2)} €) · Disponible: ${res.disponible}.`
      );
      setProdForm({
        referencia: '',
        descripcion: '',
        tipo: 'normal',
        codimpuesto: 'IVA21',
        coste: 50,
        margen: 40,
        precio: 70,
        stockfis: 10,
        reservada: 0,
        nostock: false,
      });
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error guardando producto.');
    }
  };

  const handleSeedKaiaCatalog = async () => {
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await apiRequest<{ synced: number }>('/api/erp/kaia/seed-catalog', { method: 'POST' });
      setStatusMsg(`${res.synced} tarifas y extras de GroupKaia sincronizados en Almacén y Ventas.`);
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error sincronizando tarifas KAIA.');
    }
  };

  if (mode === 'warehouse') {
    return (
      <div className="space-y-4">
        <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs text-[#8C8C96] font-mono">Módulo Almacén · Catálogo de servicios y stock</div>
            <h1 className="text-xl font-semibold text-[#08080A] mt-0.5 tracking-tight">Productos y control de stock</h1>
          </div>
          <button
            type="button"
            onClick={() => void handleSeedKaiaCatalog()}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl whitespace-nowrap shrink-0 transition-colors"
          >
            Sincronizar tarifas KAIA al catálogo
          </button>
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

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-8 bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
            <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC]">
              <h2 className="text-sm font-semibold text-[#08080A]">
                Catálogo y disponibilidad ({products.length})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-[#FAFAFC] border-b border-[#E6E6EC] text-[#52525A] font-semibold">
                  <tr>
                    <th className="py-2.5 px-3">Referencia</th>
                    <th className="py-2.5 px-3">Descripción</th>
                    <th className="py-2.5 px-3 text-right">Coste</th>
                    <th className="py-2.5 px-3 text-right">PVP Neto</th>
                    <th className="py-2.5 px-3 text-right">PVP + IVA</th>
                    <th className="py-2.5 px-3 text-right">Físico / Res.</th>
                    <th className="py-2.5 px-3 text-right">Disponible</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E6EC]">
                  {products.map((p) => (
                    <tr key={p.idproducto} className="even:bg-[#FAFAFC] hover:bg-[#E9E9E9]/50 transition-colors">
                      <td className="py-2.5 px-3 font-mono font-semibold text-[#08080A]">{p.referencia}</td>
                      <td className="py-2.5 px-3 text-[#08080A]">
                        <div>{p.descripcion}</div>
                        <div className="text-[#8C8C96] font-mono">
                          {p.tipo === 'second-hand' ? 'REBU 2ª mano' : 'Estándar'} · {p.codimpuesto}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#52525A]">
                        {p.coste.toFixed(2)} €
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#08080A]">
                        {p.precio.toFixed(2)} €
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#08080A]">
                        {p.priceWithTax.toFixed(2)} €
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#8C8C96]">
                        {p.nostock ? 'Servicio' : `${p.stockfis} / ${p.reservada}`}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#08080A]">
                        {p.nostock ? '∞' : p.disponible}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <form onSubmit={handleSaveProduct} className="lg:col-span-4 bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden text-xs">
            <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC]">
              <h3 className="text-sm font-semibold text-[#08080A]">Nuevo / Actualizar artículo</h3>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label htmlFor="pr-ref" className="block text-[#52525A] mb-1">
                  Referencia
                </label>
                <input
                  id="pr-ref"
                  type="text"
                  required
                  value={prodForm.referencia}
                  onChange={(e) => setProdForm((p) => ({ ...p, referencia: e.target.value }))}
                  className="w-full px-3 py-2 font-mono border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                />
              </div>
              <div>
                <label htmlFor="pr-desc" className="block text-[#52525A] mb-1">
                  Descripción
                </label>
                <input
                  id="pr-desc"
                  type="text"
                  required
                  value={prodForm.descripcion}
                  onChange={(e) => setProdForm((p) => ({ ...p, descripcion: e.target.value }))}
                  className="w-full px-3 py-2 border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pr-tipo" className="block text-[#52525A] mb-1">
                    Tipo
                  </label>
                  <select
                    id="pr-tipo"
                    value={prodForm.tipo}
                    onChange={(e) => setProdForm((p) => ({ ...p, tipo: e.target.value as 'normal' | 'second-hand' }))}
                    className="w-full px-2.5 py-2 border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                  >
                    <option value="normal">Estándar</option>
                    <option value="second-hand">2ª Mano (REBU)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="pr-tax" className="block text-[#52525A] mb-1">
                    Impuesto
                  </label>
                  <select
                    id="pr-tax"
                    value={prodForm.codimpuesto}
                    onChange={(e) => setProdForm((p) => ({ ...p, codimpuesto: e.target.value }))}
                    className="w-full px-2.5 py-2 border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                  >
                    <option value="IVA21">IVA 21%</option>
                    <option value="IVA10">IVA 10%</option>
                    <option value="IVA4">IVA 4%</option>
                    <option value="IVA0">IVA 0%</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label htmlFor="pr-cost" className="block text-[#52525A] mb-1">
                    Coste €
                  </label>
                  <input
                    id="pr-cost"
                    type="number"
                    step="0.01"
                    value={prodForm.coste}
                    onChange={(e) => setProdForm((p) => ({ ...p, coste: Number(e.target.value) || 0 }))}
                    className="w-full px-2 py-2 font-mono tabular-nums border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                  />
                </div>
                <div>
                  <label htmlFor="pr-marg" className="block text-[#52525A] mb-1">
                    Margen %
                  </label>
                  <input
                    id="pr-marg"
                    type="number"
                    step="0.1"
                    value={prodForm.margen}
                    onChange={(e) => setProdForm((p) => ({ ...p, margen: Number(e.target.value) || 0 }))}
                    className="w-full px-2 py-2 font-mono tabular-nums border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                  />
                </div>
                <div>
                  <label htmlFor="pr-pvp" className="block text-[#52525A] mb-1">
                    PVP manual
                  </label>
                  <input
                    id="pr-pvp"
                    type="number"
                    step="0.01"
                    value={prodForm.precio}
                    onChange={(e) => setProdForm((p) => ({ ...p, precio: Number(e.target.value) || 0 }))}
                    className="w-full px-2 py-2 font-mono tabular-nums border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pr-stk" className="block text-[#52525A] mb-1">
                    Stock físico
                  </label>
                  <input
                    id="pr-stk"
                    type="number"
                    value={prodForm.stockfis}
                    onChange={(e) => setProdForm((p) => ({ ...p, stockfis: Number(e.target.value) || 0 }))}
                    className="w-full px-2.5 py-2 font-mono tabular-nums border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                  />
                </div>
                <div>
                  <label htmlFor="pr-res" className="block text-[#52525A] mb-1">
                    Reservado
                  </label>
                  <input
                    id="pr-res"
                    type="number"
                    value={prodForm.reservada}
                    onChange={(e) => setProdForm((p) => ({ ...p, reservada: Number(e.target.value) || 0 }))}
                    className="w-full px-2.5 py-2 font-mono tabular-nums border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 text-[#08080A]">
                <input
                  type="checkbox"
                  checked={prodForm.nostock}
                  onChange={(e) => setProdForm((p) => ({ ...p, nostock: e.target.checked }))}
                  className="accent-[#000000]"
                />
                <span>Artículo sin control de stock (servicio)</span>
              </label>
              <button
                type="submit"
                className="w-full px-4 py-2.5 text-xs font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl whitespace-nowrap shrink-0 transition-colors"
              >
                Guardar artículo
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs text-[#8C8C96] font-mono">Módulo Contabilidad · Libro Diario y PGC</div>
          <h1 className="text-xl font-semibold text-[#08080A] mt-0.5 tracking-tight">Contabilidad e impuestos</h1>
        </div>
        <div className="flex items-center gap-1 p-1 bg-[#E9E9E9] border border-[#E6E6EC] rounded-xl">
          <button
            type="button"
            onClick={() => setAccTab('asientos')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
              accTab === 'asientos' ? 'bg-[#000000] text-white shadow-sm' : 'text-[#52525A] hover:text-[#08080A] hover:bg-[#FFFFFF]'
            }`}
          >
            Asientos ({accounting?.asientos.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setAccTab('subcuentas')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
              accTab === 'subcuentas' ? 'bg-[#000000] text-white shadow-sm' : 'text-[#52525A] hover:text-[#08080A] hover:bg-[#FFFFFF]'
            }`}
          >
            Subcuentas ({accounting?.subcuentas.length ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setAccTab('catalogs')}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
              accTab === 'catalogs' ? 'bg-[#000000] text-white shadow-sm' : 'text-[#52525A] hover:text-[#08080A] hover:bg-[#FFFFFF]'
            }`}
          >
            Impuestos, Series y Pagos
          </button>
        </div>
      </div>

      {accTab === 'asientos' && accounting && (
        <div className="space-y-4">
          {accounting.asientos.map((seat) => (
            <div key={seat.idasiento} className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
              <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC] flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-mono font-bold text-[#08080A]">Asiento #{seat.numero}</span>
                  <span className="mx-2 text-[#8C8C96]">·</span>
                  <span className="font-mono text-[#52525A]">{seat.fecha}</span>
                  <span className="mx-2 text-[#8C8C96]">·</span>
                  <span className="font-semibold text-[#08080A]">{seat.concepto}</span>
                </div>
                <span className="font-mono tabular-nums font-bold text-[#08080A] bg-[#DCDCE0] px-2.5 py-0.5 rounded-lg border border-[#D4D4DA]">
                  {seat.importe.toFixed(2)} €
                </span>
              </div>
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#FAFAFC] text-[#52525A] border-b border-[#E6E6EC]">
                    <th className="py-2 px-5">Subcuenta</th>
                    <th className="py-2 px-3">Concepto partida</th>
                    <th className="py-2 px-3 text-right">Debe</th>
                    <th className="py-2 px-5 text-right">Haber</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E6EC] font-mono tabular-nums">
                  {seat.partidas.map((pt) => (
                    <tr key={pt.idpartida} className="even:bg-[#FAFAFC] hover:bg-[#E9E9E9]/50 transition-colors">
                      <td className="py-2 px-5 font-semibold text-[#08080A]">{pt.codsubcuenta}</td>
                      <td className="py-2 px-3 font-sans text-[#08080A]">{pt.concepto}</td>
                      <td className="py-2 px-3 text-right text-[#08080A]">{pt.debe > 0 ? `${pt.debe.toFixed(2)} €` : '—'}</td>
                      <td className="py-2 px-5 text-right text-[#08080A]">{pt.haber > 0 ? `${pt.haber.toFixed(2)} €` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      )}

      {accTab === 'subcuentas' && accounting && (
        <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#FAFAFC] border-b border-[#E6E6EC] text-[#52525A] font-semibold">
                <tr>
                  <th className="py-2.5 px-4">Subcuenta</th>
                  <th className="py-2.5 px-3">Descripción PGC</th>
                  <th className="py-2.5 px-3 text-right">Debe</th>
                  <th className="py-2.5 px-3 text-right">Haber</th>
                  <th className="py-2.5 px-4 text-right">Saldo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E6E6EC] font-mono tabular-nums">
                {accounting.subcuentas.map((sub) => (
                  <tr key={sub.codsubcuenta} className="even:bg-[#FAFAFC] hover:bg-[#E9E9E9]/50 transition-colors">
                    <td className="py-2.5 px-4 font-semibold text-[#08080A]">{sub.codsubcuenta}</td>
                    <td className="py-2.5 px-3 font-sans text-[#08080A]">{sub.descripcion}</td>
                    <td className="py-2.5 px-3 text-right text-[#52525A]">{sub.debe.toFixed(2)} €</td>
                    <td className="py-2.5 px-3 text-right text-[#52525A]">{sub.haber.toFixed(2)} €</td>
                    <td className="py-2.5 px-4 text-right font-semibold text-[#08080A]">{sub.saldo.toFixed(2)} €</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {accTab === 'catalogs' && catalogs && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
            <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC]">
              <h2 className="text-sm font-semibold text-[#08080A]">Impuestos</h2>
            </div>
            <div className="p-5">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E6E6EC] text-[#52525A]">
                    <th className="py-2">Código</th>
                    <th className="py-2">Descripción</th>
                    <th className="py-2 text-right">IVA</th>
                    <th className="py-2 text-right">Recargo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E6EC] font-mono tabular-nums">
                  {catalogs.impuestos.map((t) => (
                    <tr key={t.codimpuesto}>
                      <td className="py-2 font-semibold text-[#08080A]">{t.codimpuesto}</td>
                      <td className="py-2 font-sans text-[#08080A]">{t.descripcion}</td>
                      <td className="py-2 text-right text-[#08080A]">{t.iva}%</td>
                      <td className="py-2 text-right text-[#52525A]">{t.recargo}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
            <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC]">
              <h2 className="text-sm font-semibold text-[#08080A]">Retenciones IRPF y Formas de pago</h2>
            </div>
            <div className="p-5 space-y-5">
              <div>
                <h3 className="text-xs font-semibold text-[#52525A] mb-2">Retenciones IRPF</h3>
                <ul className="divide-y divide-[#E6E6EC] text-xs">
                  {catalogs.retenciones.map((r) => (
                    <li key={r.codretencion} className="py-2 flex justify-between text-[#08080A]">
                      <span>{r.descripcion}</span>
                      <span className="font-mono font-semibold tabular-nums">{r.porcentaje}%</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="text-xs font-semibold text-[#52525A] mb-2">Formas de pago y plazos</h3>
                <ul className="divide-y divide-[#E6E6EC] text-xs">
                  {catalogs.formaspago.map((fp) => (
                    <li key={fp.codpago} className="py-2 flex justify-between text-[#08080A]">
                      <span>{fp.descripcion}</span>
                      <span className="font-mono text-[#8C8C96] tabular-nums">
                        {fp.plazos} plazos · {fp.dias_vencimiento}d
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
