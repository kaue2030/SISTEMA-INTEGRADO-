import { useState } from 'react';
import { TRACED_FLOWS } from '../data/analysisData';

export default function FlowsView() {
  const [selectedFlowId, setSelectedFlowId] = useState<string>(TRACED_FLOWS[0].id);

  const activeFlow = TRACED_FLOWS.find((f) => f.id === selectedFlowId) ?? TRACED_FLOWS[0];

  return (
    <div className="bg-[#F9F9F9] border border-[#D5D3D3] rounded-lg p-6">
      <div className="pb-4 border-b border-[#E7E5E5]">
        <h2 className="text-lg font-semibold text-[#232323]">Trazado completo de flujos (entrada a salida)</h2>
        <p className="text-sm text-[#6E7174] mt-1">
          Cada uno de los 10 recorridos documenta punto de entrada, archivos participantes con línea exacta y efecto final.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-5 items-start">
        <div className="lg:col-span-5 divide-y divide-[#E7E5E5] border border-[#D5D3D3] rounded-lg overflow-hidden bg-white">
          {TRACED_FLOWS.map((flow) => {
            const isActive = flow.id === activeFlow.id;
            return (
              <button
                key={flow.id}
                type="button"
                onClick={() => setSelectedFlowId(flow.id)}
                className={`w-full text-left px-4 py-3 transition-colors ${
                  isActive ? 'bg-[#232323] text-[#F9F9F9]' : 'bg-white text-[#232323] hover:bg-[#E7E5E5]/35'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span
                    className={`font-mono font-semibold ${
                      isActive ? 'text-[#111111] bg-[#F9F9F9] px-1.5 py-0.5 rounded' : 'text-[#111111]'
                    }`}
                  >
                    {flow.id}
                  </span>
                  <span className={isActive ? 'text-[#E7E5E5]' : 'text-[#6E7174]'}>
                    {flow.tag} · {flow.steps.length} pasos
                  </span>
                </div>
                <div className="mt-1 text-sm font-medium">{flow.title}</div>
              </button>
            );
          })}
        </div>

        <div className="lg:col-span-7 bg-[#E7E5E5]/45 border border-[#D5D3D3] rounded-lg p-5">
          <div className="flex items-center gap-2 text-xs text-[#6E7174]">
            <span className="font-mono font-semibold text-[#111111]">{activeFlow.id}</span>
            <span aria-hidden="true">·</span>
            <span className="font-semibold text-[#232323]">{activeFlow.tag}</span>
          </div>
          <h3 className="text-base font-semibold text-[#232323] mt-1">{activeFlow.title}</h3>
          <p className="text-sm text-[#232323] mt-2 leading-relaxed">{activeFlow.summary}</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4 pt-4 border-t border-[#D5D3D3] text-xs">
            <div>
              <div className="font-semibold text-[#6E7174]">Entrada</div>
              <div className="mt-1 font-mono text-[#232323] break-words">{activeFlow.entry}</div>
            </div>
            <div>
              <div className="font-semibold text-[#6E7174]">Salida / Efecto</div>
              <div className="mt-1 font-mono text-[#232323] break-words">{activeFlow.exit}</div>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-[#D5D3D3]">
            <div className="text-xs font-semibold text-[#6E7174] mb-3">Secuencia de ejecución</div>
            <ol className="space-y-3">
              {activeFlow.steps.map((step, index) => (
                <li key={`${activeFlow.id}-${index}`} className="bg-white border border-[#D5D3D3] rounded-lg p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#232323]">
                      {index + 1}. {step.actor}
                    </span>
                    <span className="font-mono text-[#111111]">{step.file}</span>
                  </div>
                  <p className="text-sm text-[#232323] mt-1.5 leading-relaxed">{step.detail}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </div>
  );
}
