import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, Download, Key, Play, RefreshCw, Trash2, UploadCloud } from 'lucide-react';
import { api, apiRequest } from '../../api/client';

interface AdminOverview {
  company: {
    nombre: string;
    cifnif: string;
    regimeniva: string;
    codpais: string;
    ciudad?: string;
    email?: string;
    telefono?: string;
  };
  invoiceProfile?: {
    bankHolder: string;
    bankName: string;
    bankIban: string;
    bankAlias: string;
    studioWeb: string;
    studioHandle: string;
  };
  taxMethod: string;
  users: { nick: string; email: string; admin: number; enabled: number; lastactivity: string }[];
  cronJobs: { jobname: string; pluginname: string; every_seconds: number; last_run: string; run_count: number }[];
  workEvents: { id: number; name: string; value: string; done: number; created_at: string; processed_at: string | null }[];
  logs: { id: number; channel: string; level: string; message: string; created_at: string }[];
  apiKeys: { id: number; apikey: string; description: string; nick: string; created_at: string }[];
  dataCounts?: {
    clientes: number;
    proveedores: number;
    productos: number;
    documentos: number;
    asientos: number;
    dominios_hosting: number;
    incidencias_mantenimiento: number;
  };
}

export default function AdminHostingView({
  onOpenWizard,
  onOpenManual,
  onProfileSaved,
  onDataReset,
  onDriveMutated,
  onKaiaSynced,
  onStatusMessage,
}: {
  onOpenWizard: () => void;
  onOpenManual?: () => void;
  onProfileSaved?: () => void;
  onDataReset?: (mode: 'operational' | 'factory') => Promise<void> | void;
  onDriveMutated?: () => void | Promise<void>;
  onKaiaSynced?: () => void | Promise<void>;
  onStatusMessage?: (msg: string) => void;
}) {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [tab, setTab] = useState<'cron' | 'users' | 'api' | 'hosting'>('cron');
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [keyDesc, setKeyDesc] = useState('Conector Tienda Online');
  const [userForm, setUserForm] = useState({ nick: '', email: '', password: '', admin: false });
  const [profileForm, setProfileForm] = useState({
    bankHolder: '',
    bankName: '',
    bankIban: '',
    bankAlias: '',
    studioWeb: '',
    studioHandle: '',
    ciudad: '',
    telefono: '',
  });
  const [apiTestRes, setApiTestRes] = useState('');
  const [apiResource, setApiResource] = useState('clientes');
  const [resetMode, setResetMode] = useState<'operational' | 'factory'>('operational');
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');
  const [resetting, setResetting] = useState(false);

  const loadOverview = useCallback(async () => {
    try {
      const res = await apiRequest<AdminOverview>('/api/erp/admin/overview');
      setData(res);
      setProfileForm({
        bankHolder: res.invoiceProfile?.bankHolder || res.company.nombre,
        bankName: res.invoiceProfile?.bankName || '',
        bankIban: res.invoiceProfile?.bankIban || '',
        bankAlias: res.invoiceProfile?.bankAlias || '',
        studioWeb: res.invoiceProfile?.studioWeb || '',
        studioHandle: res.invoiceProfile?.studioHandle || '',
        ciudad: res.company.ciudad || '',
        telefono: res.company.telefono || '',
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error cargando administración.');
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleRunCron = async () => {
    setErrorMsg('');
    try {
      const res = await apiRequest<{ processedEvents: number; executedAt: string }>('/api/erp/cron/run', {
        method: 'POST',
      });
      setStatusMsg(`Cron ejecutado (${res.executedAt}): ${res.processedEvents} eventos WorkQueue procesados.`);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error ejecutando cron.');
    }
  };

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      await apiRequest('/api/erp/admin/users', { method: 'POST', body: JSON.stringify(userForm) });
      setStatusMsg(`Usuario ${userForm.nick} guardado.`);
      setUserForm({ nick: '', email: '', password: '', admin: false });
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error creando usuario.');
    }
  };

  const handleSaveInvoiceProfile = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      await apiRequest('/api/erp/admin/invoice-profile', {
        method: 'POST',
        body: JSON.stringify(profileForm),
      });
      setStatusMsg('Datos bancarios y pie de plantilla de factura guardados.');
      await loadOverview();
      onProfileSaved?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error guardando datos de plantilla.');
    }
  };

  const handleCreateApiKey = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      const res = await apiRequest<{ apikey: string }>('/api/erp/admin/apikeys', {
        method: 'POST',
        body: JSON.stringify({ description: keyDesc }),
      });
      setStatusMsg(`API Key generada: ${res.apikey}`);
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error creando API Key.');
    }
  };

  const handleTestApiV3 = async () => {
    setErrorMsg('');
    try {
      const res = await apiRequest<unknown>(`/api/v3/${apiResource}`);
      setApiTestRes(JSON.stringify(res, null, 2));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error consultando API v3.');
    }
  };

  const handleDownloadBackup = async () => {
    const backup = await apiRequest<unknown>('/api/erp/admin/backup');
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `facturascripts-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSaveBackupToTeleDisco = async () => {
    setErrorMsg('');
    try {
      const res = await api.erp.syncBackupToTeleDisco();
      const msg = `Respaldo JSON archivado en Central Nube (${res.virtualPath}).`;
      setStatusMsg(msg);
      onStatusMessage?.(msg);
      await onDriveMutated?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error guardando respaldo en Central Nube.');
    }
  };

  const handleSyncKaiaToErp = async () => {
    setErrorMsg('');
    try {
      const res = await api.erp.syncKaiaToErp();
      const msg = `Sincronización GroupKaia → Contabilidad: ${res.clientsSynced} clientes, ${res.quotesSynced} presupuestos, ${res.domainsSynced} dominios.`;
      setStatusMsg(msg);
      onStatusMessage?.(msg);
      await onKaiaSynced?.();
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error sincronizando GroupKaia con Contabilidad.');
    }
  };

  const handleConfirmResetData = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setResetting(true);
    try {
      const res = await apiRequest<{
        ok: boolean;
        mode: 'operational' | 'factory';
        deletedCounts: Record<string, number>;
      }>('/api/erp/admin/reset-data', {
        method: 'POST',
        body: JSON.stringify({
          mode: resetMode,
          confirmText: resetConfirmText,
        }),
      });
      setResetModalOpen(false);
      setResetConfirmText('');
      const totalDeleted = Object.values(res.deletedCounts || {}).reduce((acc, n) => acc + Number(n || 0), 0);
      setStatusMsg(
        res.mode === 'factory'
          ? 'Restablecimiento total de fábrica completado.'
          : `Todos los datos operativos han sido borrados (${totalDeleted} registros eliminados).`
      );
      await onDataReset?.(res.mode);
      if (res.mode === 'operational') {
        await loadOverview();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudieron borrar los datos.');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs text-[#8C8C96] font-mono">Administración · Cron, Usuarios, API v3 y Hosting</div>
          <h1 className="text-xl font-bold text-[#08080A] mt-0.5 tracking-tight">Administración del sistema</h1>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E9E9E9] border border-[#E6E6EC] rounded-xl">
          {[
            { id: 'cron', label: 'Cron, Cola y MiniLog' },
            { id: 'users', label: 'Usuarios y Empresa' },
            { id: 'api', label: 'API Keys y v3' },
            { id: 'hosting', label: 'Backup y Borrado de Datos' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                tab === item.id ? 'bg-[#000000] text-white shadow-sm' : 'text-[#52525A] hover:text-[#08080A] hover:bg-[#FFFFFF]'
              }`}
            >
              {item.label}
            </button>
          ))}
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

      {tab === 'cron' && data && (
        <div className="space-y-4">
          <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
            <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[#08080A]">Trabajos Cron y cola WorkQueue</h2>
                <p className="text-xs text-[#52525A] mt-0.5">
                  Tareas programadas, cola de eventos y registro de auditoría del sistema.
                </p>
              </div>
              <button
                type="button"
                onClick={handleRunCron}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl whitespace-nowrap shrink-0 transition-colors"
              >
                <Play className="w-3.5 h-3.5" />
                Ejecutar Cron ahora
              </button>
            </div>

            <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div>
                <h3 className="text-xs font-semibold text-[#52525A] mb-2">Tareas registradas (cron_jobs)</h3>
                <table className="w-full text-left text-xs border border-[#E6E6EC] rounded-xl overflow-hidden bg-[#FFFFFF]">
                  <thead className="bg-[#FAFAFC] border-b border-[#E6E6EC] text-[#52525A] font-semibold">
                    <tr>
                      <th className="py-2 px-3">Trabajo</th>
                      <th className="py-2 px-3 text-right">Ejecuciones</th>
                      <th className="py-2 px-3 text-right">Última vez</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E6E6EC] font-mono tabular-nums">
                    {data.cronJobs.map((cj) => (
                      <tr key={cj.jobname} className="even:bg-[#FAFAFC] hover:bg-[#E9E9E9]/50 transition-colors">
                        <td className="py-2 px-3 font-semibold text-[#08080A]">{cj.jobname}</td>
                        <td className="py-2 px-3 text-right text-[#08080A]">{cj.run_count}</td>
                        <td className="py-2 px-3 text-right text-[#8C8C96]">{cj.last_run.slice(11, 19)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-[#52525A] mb-2">Eventos recientes (work_events)</h3>
                <ul className="divide-y divide-[#E6E6EC] border border-[#E6E6EC] rounded-xl overflow-hidden text-xs bg-[#FFFFFF]">
                  {data.workEvents.slice(0, 6).map((ev) => (
                    <li key={ev.id} className="p-2.5 flex items-center justify-between gap-2 even:bg-[#FAFAFC]">
                      <span className="font-mono text-[#08080A]">{ev.name}</span>
                      <span className={ev.done ? 'text-[#08080A] font-semibold' : 'text-[#8C8C96] font-semibold'}>
                        {ev.done ? 'Procesado' : 'Pendiente'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
            <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC]">
              <h2 className="text-sm font-semibold text-[#08080A]">
                Registro de auditoría MiniLog ({data.logs.length})
              </h2>
            </div>
            <div className="p-5 max-h-72 overflow-y-auto divide-y divide-[#E6E6EC] text-xs">
              {data.logs.map((l) => (
                <div key={l.id} className="py-2 first:pt-0 last:pb-0 flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <span className="font-mono font-semibold text-[#08080A]">[{l.channel}]</span>{' '}
                    <span className="text-[#52525A]">{l.message}</span>
                  </div>
                  <span className="font-mono tabular-nums text-[#8C8C96]">{l.created_at.slice(0, 19)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'users' && data && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-7 bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
            <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-[#08080A]">{data.company.nombre}</h2>
                <p className="text-xs text-[#52525A] font-mono">
                  {data.company.cifnif} · {data.company.regimeniva} · Método {data.taxMethod}
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenWizard}
                className="px-3.5 py-1.5 text-xs font-medium bg-[#FAFAFC] border border-[#E6E6EC] hover:bg-[#E9E9E9] text-[#08080A] rounded-xl whitespace-nowrap shrink-0 transition-colors"
              >
                Reabrir Asistente (Wizard)
              </button>
            </div>

            <div className="p-5">
              <table className="w-full text-left text-xs border border-[#E6E6EC] rounded-xl overflow-hidden bg-[#FFFFFF]">
                <thead className="bg-[#FAFAFC] border-b border-[#E6E6EC] text-[#52525A] font-semibold">
                  <tr>
                    <th className="py-2 px-3">Nick</th>
                    <th className="py-2 px-3">Email</th>
                    <th className="py-2 px-3">Rol</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E6E6EC]">
                  {data.users.map((u) => (
                    <tr key={u.nick} className="even:bg-[#FAFAFC] hover:bg-[#E9E9E9]/50 transition-colors">
                      <td className="py-2 px-3 font-mono font-semibold text-[#08080A]">{u.nick}</td>
                      <td className="py-2 px-3 text-[#8C8C96]">{u.email}</td>
                      <td className="py-2 px-3 text-[#52525A]">{u.admin ? 'Administrador' : 'Operador'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <form onSubmit={handleCreateUser} className="lg:col-span-5 bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden text-xs">
            <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC]">
              <h3 className="text-sm font-semibold text-[#08080A]">Añadir usuario</h3>
            </div>
            <div className="p-5 space-y-3">
              <div>
                <label htmlFor="usr-nick" className="block text-[#52525A] mb-1">
                  Nick
                </label>
                <input
                  id="usr-nick"
                  type="text"
                  required
                  value={userForm.nick}
                  onChange={(e) => setUserForm((p) => ({ ...p, nick: e.target.value }))}
                  className="w-full px-3 py-2 border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                />
              </div>
              <div>
                <label htmlFor="usr-mail" className="block text-[#52525A] mb-1">
                  Email
                </label>
                <input
                  id="usr-mail"
                  type="email"
                  value={userForm.email}
                  onChange={(e) => setUserForm((p) => ({ ...p, email: e.target.value }))}
                  className="w-full px-3 py-2 border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                />
              </div>
              <div>
                <label htmlFor="usr-pass" className="block text-[#52525A] mb-1">
                  Contraseña (mín. 6)
                </label>
                <input
                  id="usr-pass"
                  type="password"
                  required
                  minLength={6}
                  value={userForm.password}
                  onChange={(e) => setUserForm((p) => ({ ...p, password: e.target.value }))}
                  className="w-full px-3 py-2 border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                />
              </div>
              <label className="flex items-center gap-2 text-[#08080A]">
                <input
                  type="checkbox"
                  checked={userForm.admin}
                  onChange={(e) => setUserForm((p) => ({ ...p, admin: e.target.checked }))}
                  className="accent-[#000000]"
                />
                <span>Permisos de administrador</span>
              </label>
              <button
                type="submit"
                className="w-full px-4 py-2 text-xs font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl whitespace-nowrap shrink-0 transition-colors"
              >
                Crear usuario
              </button>
            </div>
          </form>

          <form
            onSubmit={handleSaveInvoiceProfile}
            className="lg:col-span-12 bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden text-xs"
          >
            <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC]">
              <h3 className="text-sm font-semibold text-[#08080A]">
                Plantilla de factura · Datos bancarios y contacto del estudio
              </h3>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label htmlFor="inv-holder" className="block text-[#52525A] mb-1">
                  Titular transferencia
                </label>
                <input
                  id="inv-holder"
                  type="text"
                  value={profileForm.bankHolder}
                  onChange={(e) => setProfileForm((p) => ({ ...p, bankHolder: e.target.value }))}
                  className="w-full px-3 py-2 border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                />
              </div>
              <div>
                <label htmlFor="inv-bank" className="block text-[#52525A] mb-1">
                  Banco / Entidad
                </label>
                <input
                  id="inv-bank"
                  type="text"
                  value={profileForm.bankName}
                  onChange={(e) => setProfileForm((p) => ({ ...p, bankName: e.target.value }))}
                  className="w-full px-3 py-2 border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                />
              </div>
              <div>
                <label htmlFor="inv-iban" className="block text-[#52525A] mb-1">
                  IBAN / Cuenta
                </label>
                <input
                  id="inv-iban"
                  type="text"
                  value={profileForm.bankIban}
                  onChange={(e) => setProfileForm((p) => ({ ...p, bankIban: e.target.value }))}
                  className="w-full px-3 py-2 font-mono border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                />
              </div>
              <div>
                <label htmlFor="inv-alias" className="block text-[#52525A] mb-1">
                  Alias / Referencia
                </label>
                <input
                  id="inv-alias"
                  type="text"
                  value={profileForm.bankAlias}
                  onChange={(e) => setProfileForm((p) => ({ ...p, bankAlias: e.target.value }))}
                  className="w-full px-3 py-2 font-mono border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                />
              </div>
              <div>
                <label htmlFor="inv-web" className="block text-[#52525A] mb-1">
                  Web estudio
                </label>
                <input
                  id="inv-web"
                  type="text"
                  value={profileForm.studioWeb}
                  onChange={(e) => setProfileForm((p) => ({ ...p, studioWeb: e.target.value }))}
                  className="w-full px-3 py-2 font-mono border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                />
              </div>
              <div>
                <label htmlFor="inv-handle" className="block text-[#52525A] mb-1">
                  Usuario / Red
                </label>
                <input
                  id="inv-handle"
                  type="text"
                  value={profileForm.studioHandle}
                  onChange={(e) => setProfileForm((p) => ({ ...p, studioHandle: e.target.value }))}
                  className="w-full px-3 py-2 font-mono border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                />
              </div>
              <div>
                <label htmlFor="inv-city" className="block text-[#52525A] mb-1">
                  Ciudad
                </label>
                <input
                  id="inv-city"
                  type="text"
                  value={profileForm.ciudad}
                  onChange={(e) => setProfileForm((p) => ({ ...p, ciudad: e.target.value }))}
                  className="w-full px-3 py-2 border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                />
              </div>
              <div className="flex items-end">
                <button
                  type="submit"
                  className="w-full px-4 py-2 text-xs font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl whitespace-nowrap shrink-0 transition-colors"
                >
                  Guardar datos plantilla
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {tab === 'api' && data && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-5 bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
            <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC]">
              <h2 className="text-sm font-semibold text-[#08080A]">Claves API REST v3</h2>
            </div>
            <div className="p-5 space-y-4">
              <form onSubmit={handleCreateApiKey} className="flex gap-2">
                <label htmlFor="api-desc" className="sr-only">
                  Descripción API Key
                </label>
                <input
                  id="api-desc"
                  type="text"
                  value={keyDesc}
                  onChange={(e) => setKeyDesc(e.target.value)}
                  className="flex-1 px-3 py-2 text-xs border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl whitespace-nowrap shrink-0 transition-colors"
                >
                  <Key className="w-3.5 h-3.5" />
                  Generar
                </button>
              </form>
              <ul className="divide-y divide-[#E6E6EC] text-xs">
                {data.apiKeys.map((k) => (
                  <li key={k.id} className="py-2">
                    <div className="font-semibold text-[#08080A]">{k.description}</div>
                    <div className="font-mono text-[#8C8C96] break-all">{k.apikey}</div>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="lg:col-span-7 bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
            <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC]">
              <h2 className="text-sm font-semibold text-[#08080A]">Explorador en vivo /api/v3/:recurso</h2>
            </div>
            <div className="p-5 space-y-4">
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label="Recurso API v3"
                  value={apiResource}
                  onChange={(e) => setApiResource(e.target.value)}
                  className="px-3 py-2 text-xs border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                >
                  <option value="clientes">GET /api/v3/clientes</option>
                  <option value="proveedores">GET /api/v3/proveedores</option>
                  <option value="productos">GET /api/v3/productos</option>
                  <option value="facturaclientes">GET /api/v3/facturaclientes</option>
                  <option value="facturaproveedores">GET /api/v3/facturaproveedores</option>
                  <option value="reciboclientes">GET /api/v3/reciboclientes</option>
                  <option value="asientos">GET /api/v3/asientos</option>
                </select>
                <button
                  type="button"
                  onClick={handleTestApiV3}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl whitespace-nowrap shrink-0 transition-colors"
                >
                  Consultar recurso
                </button>
              </div>
              {apiTestRes && (
                <pre className="p-3 bg-[#000000] text-white rounded-xl text-xs font-mono max-h-72 overflow-auto">
                  {apiTestRes}
                </pre>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'hosting' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
            <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC]">
              <h2 className="text-sm font-semibold text-[#08080A]">Copia de seguridad y exportación</h2>
            </div>
            <div className="p-5 space-y-4">
              <p className="text-sm text-[#52525A] leading-relaxed">
                Descarga o archiva en Central Nube una instantánea JSON completa de la base de datos SQLite y sincroniza los registros de GroupKaia.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl whitespace-nowrap shrink-0 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  Descargar backup completo (.json)
                </button>
                <button
                  type="button"
                  onClick={handleSaveBackupToTeleDisco}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#08080A] bg-[#FAFAFC] border border-[#E6E6EC] hover:bg-[#E9E9E9] rounded-xl whitespace-nowrap shrink-0 transition-colors"
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  Guardar respaldo en Central Nube
                </button>
                <button
                  type="button"
                  onClick={handleSyncKaiaToErp}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#08080A] bg-[#FAFAFC] border border-[#E6E6EC] hover:bg-[#E9E9E9] rounded-xl whitespace-nowrap shrink-0 transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Sincronizar GroupKaia → Contabilidad
                </button>
              </div>
            </div>
          </div>

          {onOpenManual && (
            <div className="bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
              <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC]">
                <h2 className="text-sm font-semibold text-[#08080A]">Guía operativa paso a paso</h2>
              </div>
              <div className="p-5 space-y-4">
                <p className="text-sm text-[#52525A] leading-relaxed">
                  Consulta el manual operativo del sistema contable: flujos de clientes 360°, facturación española, renovaciones, horas y cierres.
                </p>
                <button
                  type="button"
                  onClick={onOpenManual}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl whitespace-nowrap shrink-0 transition-colors"
                >
                  Abrir manual paso a paso →
                </button>
              </div>
            </div>
          )}

          <div className="md:col-span-2 bg-[#FFFFFF] border border-[#991B1B]/40 rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
            <div className="px-5 py-3.5 bg-[#FEE2E2]/45 border-b border-[#991B1B]/30 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[#991B1B] shrink-0" />
                <h2 className="text-sm font-semibold text-[#08080A]">Borrar todos los datos (Puesta a cero del sistema)</h2>
              </div>
              <span className="text-[11px] font-mono text-[#991B1B] font-semibold">Acción irreversible</span>
            </div>

            <div className="p-5 space-y-5">
              {data?.dataCounts && (
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-xs">
                  {[
                    { label: 'Clientes', value: data.dataCounts.clientes },
                    { label: 'Proveedores', value: data.dataCounts.proveedores },
                    { label: 'Productos', value: data.dataCounts.productos },
                    { label: 'Documentos', value: data.dataCounts.documentos },
                    { label: 'Asientos', value: data.dataCounts.asientos },
                    { label: 'Dominios', value: data.dataCounts.dominios_hosting },
                    { label: 'Incidencias', value: data.dataCounts.incidencias_mantenimiento },
                  ].map((item) => (
                    <div key={item.label} className="bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl px-3 py-2">
                      <div className="text-[11px] text-[#8C8C96]">{item.label}</div>
                      <div className="font-mono font-bold text-sm text-[#08080A] tabular-nums">{item.value}</div>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <label
                  className={`flex items-start gap-2.5 p-3.5 rounded-xl border cursor-pointer transition-colors ${
                    resetMode === 'operational'
                      ? 'bg-[#FFFFFF] border-[#000000]'
                      : 'bg-[#FAFAFC] border-[#E6E6EC] hover:bg-[#FFFFFF]'
                  }`}
                >
                  <input
                    type="radio"
                    name="resetMode"
                    value="operational"
                    checked={resetMode === 'operational'}
                    onChange={() => setResetMode('operational')}
                    className="mt-0.5 accent-[#000000]"
                  />
                  <div>
                    <div className="font-semibold text-[#08080A]">
                      Vaciar todos los datos operativos (recomendado)
                    </div>
                    <p className="text-[#52525A] mt-0.5 leading-relaxed">
                      Elimina clientes, proveedores, artículos, facturas, presupuestos, albaranes, recibos, asientos, dominios e incidencias. Conserva tu empresa, usuario administrador e impuestos para empezar de cero.
                    </p>
                  </div>
                </label>

                <label
                  className={`flex items-start gap-2.5 p-3.5 rounded-xl border cursor-pointer transition-colors ${
                    resetMode === 'factory'
                      ? 'bg-[#FFFFFF] border-[#991B1B]'
                      : 'bg-[#FAFAFC] border-[#E6E6EC] hover:bg-[#FFFFFF]'
                  }`}
                >
                  <input
                    type="radio"
                    name="resetMode"
                    value="factory"
                    checked={resetMode === 'factory'}
                    onChange={() => setResetMode('factory')}
                    className="mt-0.5 accent-[#991B1B]"
                  />
                  <div>
                    <div className="font-semibold text-[#991B1B]">Restablecimiento total de fábrica</div>
                    <p className="text-[#52525A] mt-0.5 leading-relaxed">
                      Borra absolutamente toda la base de datos, incluyendo empresa, usuarios y claves API, y devuelve el sistema al Instalador inicial.
                    </p>
                  </div>
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#08080A] bg-[#FAFAFC] border border-[#E6E6EC] hover:bg-[#E9E9E9] rounded-xl whitespace-nowrap shrink-0 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  Descargar copia de seguridad antes
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setResetConfirmText('');
                    setErrorMsg('');
                    setResetModalOpen(true);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#991B1B] hover:bg-[#7F1D1D] rounded-xl whitespace-nowrap shrink-0 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Borrar todos los datos
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {resetModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-modal-title"
          className="fixed inset-0 z-50 bg-[#000000]/70 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleConfirmResetData}
            className="w-full max-w-md bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-xl overflow-hidden"
          >
            <div className="px-5 py-3.5 bg-[#991B1B] text-white flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <h2 id="reset-modal-title" className="text-sm font-bold">
                Confirmar borrado completo de datos
              </h2>
            </div>

            <div className="p-5 space-y-4 text-xs text-[#08080A]">
              <p className="leading-relaxed text-[#52525A]">
                {resetMode === 'factory'
                  ? 'Vas a realizar un restablecimiento total de fábrica. Se eliminarán todos los registros, empresa, usuarios y claves API, y volverás al instalador inicial.'
                  : 'Vas a eliminar todos los clientes, proveedores, artículos, facturas, recibos, asientos contables, dominios e incidencias. Tu empresa y usuario permanecerán activos.'}
              </p>

              <div>
                <label htmlFor="reset-confirm-input" className="block font-semibold text-[#08080A] mb-1.5">
                  Escribe <span className="font-mono bg-[#E9E9E9] px-1.5 py-0.5 rounded">BORRAR TODO</span> para confirmar
                </label>
                <input
                  id="reset-confirm-input"
                  type="text"
                  autoFocus
                  value={resetConfirmText}
                  onChange={(e) => setResetConfirmText(e.target.value)}
                  placeholder="BORRAR TODO"
                  className="w-full px-3 py-2 font-mono text-xs bg-[#FAFAFC] border border-[#E6E6EC] rounded-xl text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#E6E6EC]">
                <button
                  type="button"
                  disabled={resetting}
                  onClick={() => {
                    setResetModalOpen(false);
                    setResetConfirmText('');
                  }}
                  className="px-3.5 py-2 text-xs font-medium text-[#08080A] bg-[#FAFAFC] border border-[#E6E6EC] hover:bg-[#E9E9E9] rounded-xl"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={resetting || resetConfirmText.trim().toUpperCase() !== 'BORRAR TODO'}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#991B1B] hover:bg-[#7F1D1D] disabled:opacity-45 disabled:cursor-not-allowed rounded-xl transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {resetting ? 'Borrando datos...' : 'Confirmar borrado definitivo'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
