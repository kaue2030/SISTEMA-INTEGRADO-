import { ACTION_PLAN, UNKNOWNS_AND_LIMITS } from '../data/analysisData';

export default function LimitsPlanView() {
  return (
    <div className="space-y-6">
      <section className="bg-[#F9F9F9] border border-[#D5D3D3] rounded-lg p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-[#E7E5E5]">
          <h2 className="text-lg font-semibold text-[#232323]">Límites de la inspección y elementos desconocidos</h2>
          <span className="text-xs text-[#6E7174]">DESCONOCIDO · Sin acceso al servidor privado ni datos reales</span>
        </div>

        <div className="divide-y divide-[#E7E5E5] mt-2">
          {UNKNOWNS_AND_LIMITS.map((u) => (
            <div key={u.title} className="py-4 first:pt-2 last:pb-0">
              <div className="text-xs font-semibold text-[#111111]">DESCONOCIDO</div>
              <h3 className="text-sm font-semibold text-[#232323] mt-0.5">{u.title}</h3>
              <p className="text-sm text-[#232323] mt-1.5 leading-relaxed">{u.reason}</p>
              <div className="mt-2 text-xs text-[#6E7174]">
                <span className="font-medium text-[#232323]">Artefactos necesarios para cerrarlo: </span>
                <span className="font-mono">{u.requiredFiles.join(' · ')}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-[#F9F9F9] border border-[#D5D3D3] rounded-lg p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-[#E7E5E5]">
          <h2 className="text-lg font-semibold text-[#232323]">Plan de acción priorizado por impacto y esfuerzo</h2>
          <span className="text-xs text-[#6E7174]">Acciones concretas derivadas de H-01 a H-10</span>
        </div>

        <div className="overflow-x-auto mt-4">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-[#D5D3D3] text-xs font-semibold text-[#6E7174]">
                <th className="py-2.5 pr-4">Orden</th>
                <th className="py-2.5 pr-4">Impacto / Esfuerzo</th>
                <th className="py-2.5 pr-4">Acción</th>
                <th className="py-2.5">Hallazgos</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E7E5E5]">
              {ACTION_PLAN.map((act) => (
                <tr key={act.priority} className="align-top hover:bg-[#E7E5E5]/65 transition-colors">
                  <td className="py-3 pr-4 font-mono text-xs font-semibold text-[#232323] whitespace-nowrap">
                    {act.priority}
                  </td>
                  <td className="py-3 pr-4 text-xs whitespace-nowrap">
                    <span className={act.impact === 'Alto' ? 'font-bold text-[#111111]' : 'font-semibold text-[#232323]'}>
                      Impacto {act.impact}
                    </span>
                    <span aria-hidden="true"> · </span>
                    <span className="text-[#6E7174]">Esfuerzo {act.effort}</span>
                  </td>
                  <td className="py-3 pr-4">
                    <div className="font-semibold text-[#232323]">{act.title}</div>
                    <p className="text-xs text-[#6E7174] mt-1 leading-relaxed">{act.detail}</p>
                  </td>
                  <td className="py-3 font-mono text-xs text-[#111111] whitespace-nowrap">
                    {act.relatedFindings.join(', ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
