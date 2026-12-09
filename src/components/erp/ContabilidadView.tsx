import { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  Briefcase,
  Calculator,
  Clock,
  FileSpreadsheet,
  Globe,
  HardDrive,
  LayoutDashboard,
  Package,
  RefreshCw,
  Settings,
  ShoppingCart,
  UploadCloud,
  Users,
} from 'lucide-react';
import { api, apiRequest } from '../../api/client';
import type { RegimenIVA, TaxMethod } from '../../utils/facturascriptsMath';
import type { ContabilidadDeepLinkTarget, GroupKaiaDeepLink } from '../groupkaia/GroupKaiaView';
import AdminHostingView from './AdminHostingView';
import ClientsWorkspaceView from './ClientsWorkspaceView';
import DashboardView from './DashboardView';
import DocumentsModuleView from './DocumentsModuleView';
import DomainsHostingView from './DomainsHostingView';
import {
  InstallerScreen,
  LoginScreen,
  WizardScreen,
  type BootstrapState,
} from './InstallerWizardAuth';
import type { ErpCompanyContext, ErpInvoiceProfileContext } from './InvoiceTemplateModal';
import MaintenanceHoursView from './MaintenanceHoursView';
import SystemManualView from './SystemManualView';
import WarehouseAccountingView from './WarehouseAccountingView';

type ErpTab =
  | 'dashboard'
  | 'clients'
  | 'sales'
  | 'purchases'
  | 'domains'
  | 'maintenance'
  | 'accounting'
  | 'warehouse'
  | 'admin'
  | 'manual';

interface ErpBootstrapPayload extends BootstrapState {
  telediscoAuthenticated?: boolean;
}

interface ErpMePayload {
  user: { nick: string; admin: boolean; idempresa: number };
  company: ErpCompanyContext & { direccion?: string };
  invoiceProfile?: ErpInvoiceProfileContext;
  wizardDone: boolean;
  taxMethod: TaxMethod;
  dinamicDeployed: boolean;
}

interface ContabilidadViewProps {
  initialTarget?: (ContabilidadDeepLinkTarget & { nonce: number }) | null;
  onOpenExplorer: (virtualPath: string) => void;
  onPreviewFile?: (virtualPath: string) => void;
  onDriveMutated: () => Promise<void>;
  onStatusMessage: (msg: string) => void;
  onOpenGroupKaia: (target?: GroupKaiaDeepLink) => void;
}

const ERP_TABS: Array<{ id: ErpTab; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Panel', icon: LayoutDashboard },
  { id: 'clients', label: 'Clientes 360°', icon: Users },
  { id: 'sales', label: 'Ventas', icon: FileSpreadsheet },
  { id: 'purchases', label: 'Compras', icon: ShoppingCart },
  { id: 'domains', label: 'Dominios / Hosting', icon: Globe },
  { id: 'maintenance', label: 'Horas / Soporte', icon: Clock },
  { id: 'accounting', label: 'Contabilidad', icon: Calculator },
  { id: 'warehouse', label: 'Almacén', icon: Package },
  { id: 'admin', label: 'Admin', icon: Settings },
  { id: 'manual', label: 'Manual', icon: BookOpen },
];

export function ContabilidadView({
  initialTarget,
  onOpenExplorer,
  onPreviewFile,
  onDriveMutated,
  onStatusMessage,
  onOpenGroupKaia,
}: ContabilidadViewProps) {
  const [bootstrap, setBootstrap] = useState<ErpBootstrapPayload | null>(null);
  const [me, setMe] = useState<ErpMePayload | null>(null);
  const [activeTab, setActiveTab] = useState<ErpTab>('dashboard');
  const [selectedClientCode, setSelectedClientCode] = useState<string | undefined>(undefined);
  const [deepLinkClient, setDeepLinkClient] = useState<{
    projectId?: string;
    clientName?: string;
  } | null>(null);
  const [pendingQuoteClient, setPendingQuoteClient] = useState<{
    codcliente: string;
    nombre: string;
    ciudad?: string;
  } | null>(null);
  const [showWizard, setShowWizard] = useState(false);
  const [syncingKaia, setSyncingKaia] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [bannerMsg, setBannerMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [refreshNonce, setRefreshNonce] = useState(0);

  useEffect(() => {
    if (!initialTarget) return;
    const mappedTab: ErpTab =
      initialTarget.tab === 'ventas' ? 'sales' : initialTarget.tab;
    setActiveTab(mappedTab);
    setSelectedClientCode(initialTarget.codcliente);
    setDeepLinkClient(
      initialTarget.projectId || initialTarget.clientName
        ? { projectId: initialTarget.projectId, clientName: initialTarget.clientName }
        : null
    );
  }, [initialTarget]);

  const loadErpSession = useCallback(async () => {
    setErrorMsg('');
    try {
      const boot = await apiRequest<ErpBootstrapPayload>('/api/erp/bootstrap');
      setBootstrap(boot);
      if (boot.installed) {
        try {
          const meData = await apiRequest<ErpMePayload>('/api/erp/me');
          setMe(meData);
        } catch {
          setMe(null);
        }
      } else {
        setMe(null);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error inicializando módulo de Contabilidad.');
    }
  }, []);

  useEffect(() => {
    void loadErpSession();
  }, [loadErpSession]);

  const handleSyncKaia = async () => {
    setSyncingKaia(true);
    setErrorMsg('');
    try {
      const res = await api.erp.syncKaiaToErp();
      const msg = `Sincronización GroupKaia → Contabilidad completada: ${res.clientsSynced} clientes, ${res.quotesSynced} presupuestos, ${res.domainsSynced} dominios.`;
      setBannerMsg(msg);
      onStatusMessage(msg);
      setRefreshNonce((n) => n + 1);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo sincronizar GroupKaia.');
    } finally {
      setSyncingKaia(false);
    }
  };

  const handleBackupToTeleDisco = async () => {
    setBackingUp(true);
    setErrorMsg('');
    try {
      const res = await api.erp.syncBackupToTeleDisco();
      const msg = `Respaldo contable guardado en Central Nube (${res.virtualPath}).`;
      setBannerMsg(msg);
      onStatusMessage(msg);
      await onDriveMutated();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error generando respaldo en Central Nube.');
    } finally {
      setBackingUp(false);
    }
  };

  if (!bootstrap && !errorMsg) {
    return (
      <div className="rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-8 text-sm text-[#52525A]">
        Cargando Contabilidad · Central GroupKaia...
      </div>
    );
  }

  if (bootstrap && !bootstrap.installed) {
    return (
      <div className="overflow-hidden rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] text-[#08080A]">
        <InstallerScreen
          bootstrap={bootstrap}
          onInstalled={() => {
            void loadErpSession();
          }}
        />
      </div>
    );
  }

  if (bootstrap && !me) {
    return (
      <div className="overflow-hidden rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] text-[#08080A]">
        <LoginScreen
          onLoggedIn={() => {
            void loadErpSession();
          }}
        />
      </div>
    );
  }

  if (!me) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50/70 p-5 text-sm text-red-700">
        <div role="alert">{errorMsg || 'No se pudo conectar con Contabilidad.'}</div>
      </div>
    );
  }

  if (showWizard) {
    return (
      <div className="overflow-hidden rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] text-[#08080A]">
        <WizardScreen
          initialCompany={{
            nombre: me.company.nombre,
            cifnif: me.company.cifnif,
            regimeniva: me.company.regimeniva,
            codpais: me.company.codpais,
            direccion: me.company.direccion || '',
            ciudad: me.company.ciudad || '',
          }}
          initialTaxMethod={me.taxMethod}
          onCompleted={() => {
            setShowWizard(false);
            void loadErpSession();
          }}
        />
      </div>
    );
  }

  const companyRegimen = (me.company.regimeniva || 'General') as RegimenIVA;

  return (
    <div className="space-y-3 text-[#08080A]">
      {/* Top Integrated Header & Central GroupKaia Bridge Controls */}
      <div className="space-y-4 rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-mono text-[11px] text-[#8C8C96]">
              Contabilidad · {me.company.nombre} · CIF {me.company.cifnif} · Régimen {me.company.regimeniva}
            </div>
            <h1 className="mt-0.5 text-[20px] font-semibold tracking-[-0.025em] text-[#000000] sm:text-[22px]">
              Contabilidad y Facturación
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={syncingKaia}
              onClick={() => void handleSyncKaia()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-1.5 text-xs font-medium text-[#08080A] transition-colors hover:bg-[#E9E9E9] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingKaia ? 'animate-spin' : ''}`} />
              <span>{syncingKaia ? 'Sincronizando...' : 'Sincronizar GroupKaia'}</span>
            </button>

            <button
              type="button"
              disabled={backingUp}
              onClick={() => void handleBackupToTeleDisco()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-1.5 text-xs font-medium text-[#08080A] transition-colors hover:bg-[#E9E9E9] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <UploadCloud className="h-3.5 w-3.5" />
              <span>{backingUp ? 'Guardando...' : 'Respaldo Nube'}</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenExplorer('/GroupKaia')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-1.5 text-xs font-medium text-[#08080A] transition-colors hover:bg-[#E9E9E9] whitespace-nowrap shrink-0"
            >
              <HardDrive className="h-3.5 w-3.5" />
              <span>Disco /GroupKaia</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenGroupKaia()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#000000] px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#1C1C20] whitespace-nowrap shrink-0"
            >
              <Briefcase className="h-3.5 w-3.5" />
              <span>Ir a GroupKaia</span>
            </button>
          </div>
        </div>

        <nav aria-label="Módulos de Contabilidad" className="flex flex-wrap items-center gap-1.5 border-t border-[#E6E6EC] pt-3">
          {ERP_TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#000000] text-white'
                    : 'border border-[#E6E6EC] bg-[#FAFAFC] text-[#52525A] hover:bg-[#E9E9E9] hover:text-[#08080A]'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 ${active ? 'text-white' : 'text-[#8C8C96]'}`} />
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {bannerMsg && (
        <div className="rounded-2xl border border-[#D4D4DA] bg-[#DCDCE0] px-4 py-3 text-xs font-medium text-[#08080A]">
          {bannerMsg}
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50/70 px-4 py-3 text-xs font-medium text-red-700">
          {errorMsg}
        </div>
      )}

      <div key={refreshNonce}>
        {activeTab === 'dashboard' && (
          <DashboardView
            onNavigate={(target) => {
              setActiveTab(target);
            }}
          />
        )}

        {activeTab === 'clients' && (
          <ClientsWorkspaceView
            company={me.company}
            invoiceProfile={me.invoiceProfile}
            companyRegimen={companyRegimen}
            companyCountry={me.company.codpais}
            taxMethod={me.taxMethod}
            initialClientCode={selectedClientCode}
            initialClientName={deepLinkClient?.clientName}
            initialProjectId={deepLinkClient?.projectId}
            onDriveMutated={onDriveMutated}
            onOpenExplorer={onOpenExplorer}
            onPreviewFile={onPreviewFile}
            onStatusMessage={onStatusMessage}
            onNewQuoteForClient={(client) => {
              setPendingQuoteClient(client);
              setActiveTab('sales');
            }}
            onOpenKaiaProject={(target) =>
              onOpenGroupKaia({
                tab: 'clientes',
                projectId: target.projectId,
                clientName: target.clientName,
                nonce: Date.now(),
              })
            }
          />
        )}

        {activeTab === 'sales' && (
          <DocumentsModuleView
            modulo="sales"
            company={me.company}
            invoiceProfile={me.invoiceProfile}
            companyRegimen={companyRegimen}
            companyCountry={me.company.codpais}
            taxMethod={me.taxMethod}
            initialClientForQuote={pendingQuoteClient}
            onClearInitialClientForQuote={() => setPendingQuoteClient(null)}
            onOpenClientWorkspace={(codcliente) => {
              setDeepLinkClient(null);
              setSelectedClientCode(codcliente);
              setActiveTab('clients');
            }}
            onOpenProjectFolder={(projectId) =>
              onOpenGroupKaia({
                tab: 'clientes',
                projectId,
                nonce: Date.now(),
              })
            }
            onDriveMutated={onDriveMutated}
            onOpenExplorer={onOpenExplorer}
            onStatusMessage={onStatusMessage}
          />
        )}

        {activeTab === 'purchases' && (
          <DocumentsModuleView
            modulo="purchase"
            company={me.company}
            invoiceProfile={me.invoiceProfile}
            companyRegimen={companyRegimen}
            companyCountry={me.company.codpais}
            taxMethod={me.taxMethod}
            onOpenClientWorkspace={(codcliente) => {
              setDeepLinkClient(null);
              setSelectedClientCode(codcliente);
              setActiveTab('clients');
            }}
            onDriveMutated={onDriveMutated}
            onOpenExplorer={onOpenExplorer}
            onStatusMessage={onStatusMessage}
          />
        )}

        {activeTab === 'domains' && (
          <DomainsHostingView
            company={me.company}
            invoiceProfile={me.invoiceProfile}
            onDriveMutated={onDriveMutated}
            onOpenExplorer={onOpenExplorer}
            onStatusMessage={onStatusMessage}
            onOpenKaiaQuoteBuilder={(client) => {
              setPendingQuoteClient(client || { codcliente: '', nombre: '' });
              setActiveTab('sales');
            }}
          />
        )}

        {activeTab === 'maintenance' && (
          <MaintenanceHoursView
            company={me.company}
            invoiceProfile={me.invoiceProfile}
            currentUserNick={me.user.nick}
            initialClientCode={selectedClientCode}
            onOpenClientWorkspace={(codcliente) => {
              setDeepLinkClient(null);
              setSelectedClientCode(codcliente);
              setActiveTab('clients');
            }}
            onDriveMutated={onDriveMutated}
            onOpenExplorer={onOpenExplorer}
            onStatusMessage={onStatusMessage}
          />
        )}

        {activeTab === 'accounting' && <WarehouseAccountingView mode="accounting" />}

        {activeTab === 'warehouse' && <WarehouseAccountingView mode="warehouse" />}

        {activeTab === 'admin' && (
          <AdminHostingView
            onOpenWizard={() => setShowWizard(true)}
            onOpenManual={() => setActiveTab('manual')}
            onProfileSaved={() => void loadErpSession()}
            onDataReset={async () => {
              await loadErpSession();
              setRefreshNonce((n) => n + 1);
            }}
            onDriveMutated={onDriveMutated}
            onKaiaSynced={() => setRefreshNonce((n) => n + 1)}
            onStatusMessage={onStatusMessage}
          />
        )}

        {activeTab === 'manual' && (
          <SystemManualView
            companyName={me.company.nombre}
            onNavigate={(section) => setActiveTab(section)}
          />
        )}
      </div>
    </div>
  );
}
