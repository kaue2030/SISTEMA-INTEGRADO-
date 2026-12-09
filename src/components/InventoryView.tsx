import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import {
  COMPOSER_PACKAGES,
  CONTROLLERS_LIST,
  CORE_COUNTS,
  NODE_PACKAGES,
  PORTAL_SECTIONS,
  REQUIREMENTS_MATRIX,
  type ControllerRecord,
} from '../data/analysisData';

type MenuFilter = 'all' | ControllerRecord['menu'];

const MENU_OPTIONS: { id: MenuFilter; label: string }[] = [
  { id: 'all', label: 'Todos (112)' },
  { id: 'admin', label: 'Admin (30)' },
  { id: 'sin-menu', label: 'Sin menú / API (21)' },
  { id: 'sales', label: 'Ventas (18)' },
  { id: 'accounting', label: 'Contabilidad (18)' },
  { id: 'warehouse', label: 'Almacén (12)' },
  { id: 'purchases', label: 'Compras (11)' },
  { id: 'reports', label: 'Informes (2)' },
];

export default function InventoryView() {
  const [menuFilter, setMenuFilter] = useState<MenuFilter>('all');
  const [query, setQuery] = useState('');

  const filteredControllers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return CONTROLLERS_LIST.filter((c) => {
      if (menuFilter !== 'all' && c.menu !== menuFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.menu.toLowerCase().includes(q)
      );
    });
  }, [menuFilter, query]);

  return (
    <div className="space-y-6">
      <section className="bg-[#F9F9F9] border border-[#D5D3D3] rounded-lg p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-[#E7E5E5]">
          <h2 className="text-lg font-semibold text-[#232323]">Apartados de la guía /instalar-hosting</h2>
          <span className="text-xs text-[#6E7174]">HECHO · instalar-hosting.html (2,215 líneas)</span>
        </div>
        <div className="divide-y divide-[#E7E5E5] mt-2">
          {PORTAL_SECTIONS.map((sec) => (
            <div key={sec.id} className="py-4 first:pt-2 last:pb-0 grid grid-cols-1 lg:grid-cols-12 gap-3">
              <div className="lg:col-span-4">
                <div className="text-xs text-[#6E7174] font-mono tabular-nums">
                  {sec.tag} · {sec.lines}
                </div>
                <h3 className="text-sm font-semibold text-[#232323] mt-0.5">{sec.title}</h3>
              </div>
              <div className="lg:col-span-5 text-sm text-[#232323] leading-relaxed">{sec.mechanism}</div>
              <div className="lg:col-span-3 text-xs font-mono text-[#6E7174] break-words">{sec.targets}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-[#F9F9F9] border border-[#D5D3D3] rounded-lg p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-[#E7E5E5]">
          <h2 className="text-lg font-semibold text-[#232323]">Matriz de requisitos: portal frente a código del núcleo</h2>
          <span className="text-xs text-[#6E7174]">HECHO · Comparativa directa</span>
        </div>
        <div className="overflow-x-auto mt-4">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#D5D3D3] text-xs font-semibold text-[#6E7174]">
                <th className="py-2.5 pr-4">Componente</th>
                <th className="py-2.5 pr-4">Documentación requisitos-917</th>
                <th className="py-2.5 pr-4">Código CORE-2026.72</th>
                <th className="py-2.5 pr-4">Estado</th>
                <th className="py-2.5">Evidencia</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7E5E5]">
              {REQUIREMENTS_MATRIX.map((row) => (
                <tr key={row.component} className="align-top hover:bg-[#E7E5E5]/65 transition-colors">
                  <td className="py-3 pr-4 font-semibold text-[#232323] whitespace-nowrap">{row.component}</td>
                  <td className="py-3 pr-4 text-[#232323]">{row.requisitosDoc}</td>
                  <td className="py-3 pr-4 text-[#232323]">{row.installerOrCoreCode}</td>
                  <td className="py-3 pr-4 whitespace-nowrap">
                    <span
                      className={`text-xs font-semibold ${
                        row.status === 'Discrepancia' ? 'text-[#525252]' : 'text-[#111111]'
                      }`}
                    >
                      {row.status}
                    </span>
                  </td>
                  <td className="py-3 text-xs font-mono text-[#6E7174]">{row.evidence}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="bg-[#F9F9F9] border border-[#D5D3D3] rounded-lg p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-[#E7E5E5]">
          <h2 className="text-lg font-semibold text-[#232323]">Métricas del paquete CORE-2026.72.zip y dependencias</h2>
          <span className="text-xs text-[#6E7174] font-mono tabular-nums">9,028,671 bytes · 30-10-2026</span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-4">
          {CORE_COUNTS.map((item) => (
            <div key={item.label} className="p-3.5 bg-[#E7E5E5]/45 border border-[#D5D3D3] rounded-lg">
              <div className="text-xs text-[#6E7174]">{item.label}</div>
              <div className="text-xl font-bold text-[#232323] tabular-nums mt-1">{item.value}</div>
              <div className="text-xs font-mono text-[#6E7174] mt-0.5 truncate">{item.detail}</div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6 pt-6 border-t border-[#E7E5E5]">
          <div className="lg:col-span-8">
            <h3 className="text-sm font-semibold text-[#232323] mb-3">
              Dependencias PHP Composer ({COMPOSER_PACKAGES.length} paquetes empaquetados en vendor/)
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#D5D3D3] text-[#6E7174] font-semibold">
                    <th className="py-2 pr-3">Paquete</th>
                    <th className="py-2 pr-3">Versión</th>
                    <th className="py-2">Función verificada</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E7E5E5]">
                  {COMPOSER_PACKAGES.map((pkg) => (
                    <tr key={pkg.name} className="hover:bg-[#E7E5E5]/65">
                      <td className="py-2 pr-3 font-mono font-medium text-[#232323] whitespace-nowrap">{pkg.name}</td>
                      <td className="py-2 pr-3 font-mono tabular-nums text-[#6E7174] whitespace-nowrap">{pkg.version}</td>
                      <td className="py-2 text-[#232323]">{pkg.role}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="lg:col-span-4">
            <h3 className="text-sm font-semibold text-[#232323] mb-3">
              Activos frontend en node_modules/ ({NODE_PACKAGES.length})
            </h3>
            <ul className="space-y-1.5 text-xs font-mono text-[#232323] bg-[#E7E5E5]/45 border border-[#D5D3D3] rounded-lg p-4">
              {NODE_PACKAGES.map((np) => (
                <li key={np}>{np}</li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="bg-[#F9F9F9] border border-[#D5D3D3] rounded-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#E7E5E5]">
          <div>
            <h2 className="text-lg font-semibold text-[#232323]">Inventario completo de controladores (112)</h2>
            <p className="text-xs text-[#6E7174] mt-0.5">
              HECHO · Extraídos de Core/Controller/*.php · Mostrando{' '}
              <span className="font-mono tabular-nums font-semibold text-[#232323]">
                {filteredControllers.length}
              </span>{' '}
              de 112
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[#6E7174] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <label htmlFor="controller-search" className="sr-only">
              Buscar controlador
            </label>
            <input
              id="controller-search"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar controlador o título..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-[#D5D3D3] rounded-md bg-white text-[#232323] placeholder:text-[#6E7174]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 mt-4 p-1 bg-[#E7E5E5] border border-[#D5D3D3] rounded-md">
          {MENU_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setMenuFilter(opt.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                menuFilter === opt.id
                  ? 'bg-[#111111] text-[#F9F9F9] shadow-sm'
                  : 'text-[#232323] hover:bg-[#F9F9F9]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {filteredControllers.length === 0 ? (
          <div className="py-10 text-center">
            <p className="text-sm text-[#6E7174]">No hay controladores que coincidan con «{query}».</p>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setMenuFilter('all');
              }}
              className="mt-3 px-4 py-2 text-xs font-semibold text-[#F9F9F9] bg-[#111111] rounded-md hover:bg-[#000000] whitespace-nowrap shrink-0"
            >
              Restablecer filtros
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto mt-4 max-h-96 overflow-y-auto border border-[#D5D3D3] rounded-lg bg-white">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-[#E7E5E5] sticky top-0 border-b border-[#D5D3D3] text-[#232323] font-semibold">
                <tr>
                  <th className="py-2.5 px-3">#</th>
                  <th className="py-2.5 px-3">Controlador</th>
                  <th className="py-2.5 px-3">Menú</th>
                  <th className="py-2.5 px-3">Clave title</th>
                  <th className="py-2.5 px-3">Visible en menú</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E5E5]">
                {filteredControllers.map((ctrl, idx) => (
                  <tr key={ctrl.name} className="even:bg-[#E7E5E5]/25 hover:bg-[#E7E5E5]/65">
                    <td className="py-2 px-3 font-mono tabular-nums text-[#6E7174]">{idx + 1}</td>
                    <td className="py-2 px-3 font-mono font-medium text-[#232323]">{ctrl.name}.php</td>
                    <td className="py-2 px-3 text-[#232323]">{ctrl.menu}</td>
                    <td className="py-2 px-3 font-mono text-[#6E7174]">{ctrl.title}</td>
                    <td className="py-2 px-3 text-[#6E7174]">{ctrl.showonmenu ? 'Sí' : 'Oculto'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
