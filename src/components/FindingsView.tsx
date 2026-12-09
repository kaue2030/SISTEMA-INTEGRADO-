import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { AUDIT_FINDINGS, type FindingSeverity } from '../data/analysisData';

type SeverityFilter = 'Todas' | FindingSeverity;

export default function FindingsView() {
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>('Todas');
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<string>('H-01');

  const counts = useMemo(
    () => ({
      Alta: AUDIT_FINDINGS.filter((f) => f.severity === 'Alta').length,
      Media: AUDIT_FINDINGS.filter((f) => f.severity === 'Media').length,
      Baja: AUDIT_FINDINGS.filter((f) => f.severity === 'Baja').length,
    }),
    []
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return AUDIT_FINDINGS.filter((item) => {
      if (severityFilter !== 'Todas' && item.severity !== severityFilter) return false;
      if (!q) return true;
      return (
        item.id.toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        item.location.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [severityFilter, search]);

  return (
    <div className="bg-[#F9F9F9] border border-[#D5D3D3] rounded-lg p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#E7E5E5]">
        <div>
          <h2 className="text-lg font-semibold text-[#232323]">Hallazgos de auditoría (seguridad, lógica y calidad)</h2>
          <p className="text-xs text-[#6E7174] mt-0.5 tabular-nums">
            Total: {AUDIT_FINDINGS.length} · Alta: {counts.Alta} · Media: {counts.Media} · Baja: {counts.Baja}
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#6E7174] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <label htmlFor="findings-search" className="sr-only">
            Buscar hallazgos
          </label>
          <input
            id="findings-search"
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar por archivo o ID..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-[#D5D3D3] rounded-md bg-white text-[#232323] placeholder:text-[#6E7174]"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E7E5E5] border border-[#D5D3D3] rounded-md w-fit">
        {(['Todas', 'Alta', 'Media', 'Baja'] as SeverityFilter[]).map((sev) => (
          <button
            key={sev}
            type="button"
            onClick={() => setSeverityFilter(sev)}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
              severityFilter === sev ? 'bg-[#111111] text-[#F9F9F9] shadow-sm' : 'text-[#232323] hover:bg-[#F9F9F9]'
            }`}
          >
            {sev === 'Todas' ? `Todas (${AUDIT_FINDINGS.length})` : `${sev} (${counts[sev]})`}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="py-10 text-center">
          <p className="text-sm text-[#6E7174]">No se encontraron hallazgos con los filtros actuales.</p>
          <button
            type="button"
            onClick={() => {
              setSeverityFilter('Todas');
              setSearch('');
            }}
            className="mt-3 px-4 py-2 text-xs font-semibold text-[#F9F9F9] bg-[#111111] rounded-md hover:bg-[#000000] whitespace-nowrap shrink-0"
          >
            Ver todos los hallazgos
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto border border-[#D5D3D3] rounded-lg bg-white">
          <table className="w-full text-left border-collapse text-sm">
            <thead className="bg-[#E7E5E5]/60 border-b border-[#D5D3D3] text-xs font-semibold text-[#6E7174]">
              <tr>
                <th className="py-3 px-4">ID</th>
                <th className="py-3 px-4">Severidad</th>
                <th className="py-3 px-4">Ubicación</th>
                <th className="py-3 px-4">Descripción y evidencia</th>
                <th className="py-3 px-4 text-right">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7E5E5]">
              {filtered.map((item) => {
                const isExpanded = expandedId === item.id;
                const sevClass =
                  item.severity === 'Alta'
                    ? 'text-[#111111] font-bold'
                    : item.severity === 'Media'
                      ? 'text-[#525252]'
                      : 'text-[#6E7174]';
                return (
                  <tr key={item.id} className="align-top even:bg-[#E7E5E5]/25 hover:bg-[#E7E5E5]/65 transition-colors">
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-[#232323] whitespace-nowrap">
                      {item.id}
                    </td>
                    <td className={`py-3 px-4 text-xs font-semibold whitespace-nowrap ${sevClass}`}>
                      {item.severity}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[#232323]">{item.location}</td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#232323]">{item.title}</div>
                      <p className="text-[#6E7174] text-xs mt-1 leading-relaxed">{item.description}</p>
                      {isExpanded && (
                        <div className="mt-3 pt-3 border-t border-[#E7E5E5] space-y-1.5 text-xs">
                          <div>
                            <span className="font-semibold text-[#232323]">Evidencia ({item.tag}): </span>
                            <span className="font-mono text-[#232323]">{item.evidence}</span>
                          </div>
                          <div>
                            <span className="font-semibold text-[#232323]">Mitigación recomendada: </span>
                            <span className="text-[#6E7174]">{item.recommendation}</span>
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? '' : item.id)}
                        className="text-xs font-semibold text-[#111111] hover:underline whitespace-nowrap shrink-0"
                      >
                        {isExpanded ? 'Ocultar' : 'Ver evidencia'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
