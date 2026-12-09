import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api, GroupKaiaStatePayload } from '../../api/client';
import { KaiaProspectLead, KaiaProspectStatus } from '../../core/groupKaiaEngine';
import {
  KAIA_SUB_TABS,
  KaiaSubTab,
  resolveKaiaProjectIdForClient,
} from './kaiaHelpers';
import { KaiaClientesTab } from './KaiaClientesTab';
import { KaiaDocumentacionTab } from './KaiaDocumentacionTab';
import { KaiaGestionTab } from './KaiaGestionTab';
import { KaiaInicioTab } from './KaiaInicioTab';
import { KaiaMapaTab } from './KaiaMapaTab';
import { KaiaPresupuestosTab } from './KaiaPresupuestosTab';

export interface GroupKaiaDeepLink {
  tab: KaiaSubTab;
  projectId?: string;
  clientName?: string;
  leadId?: string;
  nonce: number;
}

export interface ContabilidadDeepLinkTarget {
  tab: 'ventas' | 'domains' | 'clients';
  clientName?: string;
  projectId?: string;
  codcliente?: string;
}

interface GroupKaiaViewProps {
  initialTarget?: GroupKaiaDeepLink | null;
  onOpenExplorer: (virtualPath: string) => void;
  onPreviewFile: (virtualPath: string) => void;
  onDriveMutated: () => Promise<void>;
  onStatusMessage: (msg: string) => void;
  onOpenContabilidad?: (target?: ContabilidadDeepLinkTarget) => void;
}

export function GroupKaiaView({
  initialTarget,
  onOpenExplorer,
  onPreviewFile,
  onDriveMutated,
  onStatusMessage,
  onOpenContabilidad,
}: GroupKaiaViewProps) {
  const [kaiaState, setKaiaState] = useState<GroupKaiaStatePayload | null>(null);
  const [activeTab, setActiveTab] = useState<KaiaSubTab>(initialTarget?.tab || 'inicio');
  const [loading, setLoading] = useState(true);
  const [syncingDrive, setSyncingDrive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    initialTarget?.projectId || null
  );
  const [quotePrefill, setQuotePrefill] = useState<{
    potencialId?: string | null;
    projectId?: string | null;
    cliente?: string;
    sector?: string;
    objetivo?: string;
    nonce: number;
  } | null>(null);

  const loadState = useCallback(async () => {
    setError(null);
    try {
      const next = await api.groupKaia.getState();
      setKaiaState(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar GroupKaia.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadState();
  }, [loadState]);

  useEffect(() => {
    if (!initialTarget) return;
    setActiveTab(initialTarget.tab);
    if (initialTarget.leadId) setSelectedLeadId(initialTarget.leadId);
    if (kaiaState && (initialTarget.projectId || initialTarget.clientName)) {
      const resolvedId = resolveKaiaProjectIdForClient(kaiaState.projects, {
        kaia_project_id: initialTarget.projectId,
        nombre: initialTarget.clientName,
      });
      if (resolvedId) setSelectedProjectId(resolvedId);
    } else if (initialTarget.projectId) {
      setSelectedProjectId(initialTarget.projectId);
    }
  }, [initialTarget, kaiaState]);

  const handleSyncDrive = async () => {
    setSyncingDrive(true);
    try {
      const res = await api.groupKaia.syncDrive();
      setKaiaState(res.state);
      await onDriveMutated();
      onStatusMessage('Carpetas de GroupKaia sincronizadas con Disco HD.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al sincronizar con Disco HD.');
    } finally {
      setSyncingDrive(false);
    }
  };

  const handleUpdateLeadStatus = async (leadId: string, status: KaiaProspectStatus) => {
    const res = await api.groupKaia.updateLeadStatus(leadId, status);
    setKaiaState(res.state);
    onStatusMessage(`Estado de ${res.lead.nombre} actualizado.`);
  };

  const handleCreateQuoteFromLead = (lead: KaiaProspectLead) => {
    setQuotePrefill({
      potencialId: lead.id,
      cliente: lead.nombre,
      sector: lead.sector,
      objetivo: lead.observacion || '',
      nonce: Date.now(),
    });
    setActiveTab('presupuestos');
  };

  if (loading && !kaiaState) {
    return (
      <div className="rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-8 text-[13.5px] text-[#52525A]">
        Cargando suite GroupKaia...
      </div>
    );
  }

  if (!kaiaState) {
    return (
      <div className="space-y-3 rounded-2xl border border-red-200 bg-red-50/70 p-6">
        <div className="text-[14px] font-medium text-red-700">
          {error || 'No se pudo cargar el módulo GroupKaia.'}
        </div>
        <button
          type="button"
          onClick={() => void loadState()}
          className="inline-flex items-center gap-2 rounded-xl bg-[#000000] px-3.5 py-2 text-[12.5px] font-semibold text-white hover:bg-[#1C1C20]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Reintentar</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3 text-[#08080A]">
      {/* GroupKaia Top Sub-Navigation Bar */}
      <div className="kaia-no-print flex flex-col gap-2.5 rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] px-4 py-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center justify-between gap-2.5 shrink-0">
          <div className="leading-tight">
            <div className="text-[14px] font-semibold tracking-[-0.015em] text-[#000000]">
              Suite GroupKaia
            </div>
            <div className="text-[11px] text-[#8C8C96]">
              Prospección · Presupuestos · Clientes · Documentación
            </div>
          </div>
        </div>

        <nav
          aria-label="Secciones de GroupKaia"
          className="flex w-full items-center gap-1 overflow-x-auto border-t border-[#E6E6EC] pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:w-auto md:flex-1 md:justify-end md:border-t-0 md:pt-0"
        >
          {KAIA_SUB_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-xl px-3.5 py-1.5 text-[12.5px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#000000] text-white font-semibold'
                    : 'text-[#52525A] hover:bg-[#E9E9E9] hover:text-[#08080A]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </div>

      {error && (
        <div
          role="alert"
          className="kaia-no-print rounded-2xl border border-red-200 bg-red-50/70 px-4 py-3 text-[13px] text-red-700"
        >
          {error}
        </div>
      )}

      {/* Active Sub-View */}
      {activeTab === 'inicio' && (
        <KaiaInicioTab
          state={kaiaState}
          syncingDrive={syncingDrive}
          onNavigateTab={setActiveTab}
          onSyncDrive={handleSyncDrive}
          onOpenExplorer={onOpenExplorer}
          onOpenContabilidad={onOpenContabilidad}
        />
      )}

      {activeTab === 'mapa' && (
        <KaiaMapaTab
          leads={kaiaState.leads}
          selectedLeadId={selectedLeadId}
          onSelectLead={setSelectedLeadId}
          onUpdateLeadStatus={handleUpdateLeadStatus}
          onCreateQuoteFromLead={handleCreateQuoteFromLead}
        />
      )}

      {activeTab === 'presupuestos' && (
        <KaiaPresupuestosTab
          theme="light"
          profile={kaiaState.profile}
          quoteCounter={kaiaState.quoteCounter}
          quotes={kaiaState.quotes}
          prefill={quotePrefill}
          onSaveQuote={async (quoteInput, codcliente) => {
            const res = await api.groupKaia.saveQuoteProject(quoteInput, codcliente);
            setKaiaState(res.state);
            setSelectedProjectId(res.project.id);
            await onDriveMutated();
            onStatusMessage(
              `Presupuesto ${res.quote.num}${res.erpDoc?.codigo ? ` (${res.erpDoc.codigo})` : ''} guardado en ${res.project.virtualFolderPath}.`
            );
            return {
              project: res.project,
              quote: res.quote,
              updatedExisting: res.updatedExisting,
              erpDoc: res.erpDoc,
            };
          }}
          onOpenProjectFolder={(projectId) => {
            setSelectedProjectId(projectId);
            setActiveTab('clientes');
          }}
          onOpenExplorer={onOpenExplorer}
          onOpenContabilidad={
            onOpenContabilidad
              ? () => onOpenContabilidad({ tab: 'ventas' })
              : undefined
          }
        />
      )}

      {activeTab === 'clientes' && (
        <KaiaClientesTab
          state={kaiaState}
          selectedProjectId={selectedProjectId}
          onSelectProject={setSelectedProjectId}
          onSyncDrive={handleSyncDrive}
          onAttachFile={async (projectId, payload) => {
            const res = await api.groupKaia.attachProjectFile(projectId, payload);
            setKaiaState(res.state);
            await onDriveMutated();
            onStatusMessage(`Archivo ${payload.fileName} guardado en ${payload.virtualPath}.`);
          }}
          onDeleteFile={async (projectId, payload) => {
            const res = await api.groupKaia.deleteProjectFile(projectId, payload);
            setKaiaState(res.state);
            await onDriveMutated();
            onStatusMessage(`${payload.fileName} movido a la papelera de Central Nube.`);
          }}
          onUpdateFinance={async (clienteId, patch) => {
            const res = await api.groupKaia.updateFinance(clienteId, patch);
            setKaiaState(res.state);
            onStatusMessage('Credenciales guardadas cifradas en Central Nube.');
          }}
          onOpenExplorer={onOpenExplorer}
          onPreviewFile={onPreviewFile}
          onOpenClientAccounting={
            onOpenContabilidad
              ? (project) =>
                  onOpenContabilidad({
                    tab: 'clients',
                    projectId: project.id,
                    clientName: project.nombre,
                  })
              : undefined
          }
          onOpenNewQuote={() => setActiveTab('presupuestos')}
        />
      )}

      {activeTab === 'documentacion' && (
        <KaiaDocumentacionTab
          driveLetter={kaiaState.connection.driveLetter}
          onOpenExplorer={onOpenExplorer}
          onPreviewFile={onPreviewFile}
          onDriveMutated={onDriveMutated}
          onStatusMessage={onStatusMessage}
        />
      )}

      {activeTab === 'herramientas' && (
        <KaiaGestionTab
          state={kaiaState}
          onPreviewImport={(payload) => api.groupKaia.previewImport(payload)}
          onCommitImport={async (payload) => {
            const res = await api.groupKaia.commitImport(payload);
            if (res.state) setKaiaState(res.state);
            onStatusMessage(
              `Importación GroupKaia: ${res.newCount} nuevos, ${res.updatedCount} actualizados.`
            );
            return res;
          }}
          onRestoreBackup={async (payload) => {
            const res = await api.groupKaia.restoreBackup(payload);
            setKaiaState(res.state);
            await onDriveMutated();
            onStatusMessage('Respaldo GroupKaia restaurado en Central Nube.');
          }}
          onToggleTestData={async (action) => {
            const res = await api.groupKaia.toggleTestData(action);
            setKaiaState(res.state);
            await onDriveMutated();
            onStatusMessage(
              res.testActive
                ? 'Datos de prueba GroupKaia cargados en carpeta aislada.'
                : 'Datos de prueba GroupKaia eliminados.'
            );
          }}
          onSyncDrive={handleSyncDrive}
          onSaveProfile={async (profile) => {
            const res = await api.groupKaia.saveProfile(profile);
            setKaiaState(res.state);
            onStatusMessage('Ajustes de estudio GroupKaia guardados.');
          }}
          onOpenExplorer={onOpenExplorer}
        />
      )}
    </div>
  );
}
