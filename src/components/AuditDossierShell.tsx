import { useState } from 'react';
import { ArrowLeft, Download } from 'lucide-react';
import ArchitectureDiagram from './ArchitectureDiagram';
import CalculatorsView from './CalculatorsView';
import FindingsView from './FindingsView';
import FlowsView from './FlowsView';
import InventoryView from './InventoryView';
import LimitsPlanView from './LimitsPlanView';
import { CORE_COUNTS, OVERVIEW_SUMMARY, buildFullMarkdownReport } from '../data/analysisData';

type DossierTab = 'resumen' | 'inventario' | 'arquitectura' | 'calculos' | 'hallazgos' | 'limites';

export default function AuditDossierShell({ onBackToErp }: { onBackToErp: () => void }) {
  const [tab, setTab] = useState<DossierTab>('resumen');

  const handleDownload = () => {
    const blob = new Blob([buildFullMarkdownReport()], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'analisis-facturascripts-instalar-hosting-2026.72.md';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="bg-[#F9F9F9] border border-[#D5D3D3] rounded-lg px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onBackToErp}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#E7E5E5]/65 border border-[#D5D3D3] hover:bg-[#E7E5E5] text-[#232323] rounded-md whitespace-nowrap shrink-0 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Volver al ERP
          </button>
          <h1 className="text-xl font-bold text-[#232323] tracking-tight">
            Dossier Técnico: facturascripts.com/instalar-hosting
          </h1>
        </div>
        <button
          type="button"
          onClick={handleDownload}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#F9F9F9] bg-[#111111] hover:bg-[#000000] rounded-md whitespace-nowrap shrink-0 transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          Descargar informe .md
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F9F9F9] border border-[#D5D3D3] rounded-md w-fit">
        {[
          { id: 'resumen', label: 'Resumen' },
          { id: 'inventario', label: 'Inventario (112)' },
          { id: 'arquitectura', label: 'Arquitectura y flujos' },
          { id: 'calculos', label: 'Simuladores' },
          { id: 'hallazgos', label: 'Hallazgos (10)' },
          { id: 'limites', label: 'Límites y plan' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as DossierTab)}
            className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors ${
              tab === item.id ? 'bg-[#111111] text-[#F9F9F9] shadow-sm' : 'text-[#232323] hover:bg-[#E7E5E5]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'resumen' && (
        <div className="space-y-6">
          <div className="bg-[#F9F9F9] border border-[#D5D3D3] rounded-lg p-6 divide-y divide-[#E7E5E5]">
            {OVERVIEW_SUMMARY.map((item, idx) => (
              <div key={idx} className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row gap-2 sm:gap-4">
                <span className="text-xs font-mono font-semibold text-[#111111] w-28 shrink-0">[{item.tag}]</span>
                <p className="text-sm text-[#232323] leading-relaxed">{item.text}</p>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {CORE_COUNTS.slice(0, 4).map((m) => (
              <div key={m.label} className="bg-[#F9F9F9] border border-[#D5D3D3] rounded-lg p-4">
                <div className="text-xs text-[#6E7174]">{m.label}</div>
                <div className="text-2xl font-bold font-mono tabular-nums mt-1 text-[#232323]">{m.value}</div>
                <div className="text-xs font-mono text-[#6E7174] mt-0.5">{m.detail}</div>
              </div>
            ))}
          </div>
        </div>
      )}
      {tab === 'inventario' && <InventoryView />}
      {tab === 'arquitectura' && (
        <div className="space-y-6">
          <ArchitectureDiagram />
          <FlowsView />
        </div>
      )}
      {tab === 'calculos' && <CalculatorsView />}
      {tab === 'hallazgos' && <FindingsView />}
      {tab === 'limites' && <LimitsPlanView />}
    </div>
  );
}
