import { useMemo, useState, type FormEvent } from 'react';
import { Check, ShieldCheck } from 'lucide-react';
import { apiRequest, setAuthToken } from '../../api/client';
import { validateSpainCif, validateSpainDniNie } from '../../utils/facturascriptsMath';

export interface BootstrapState {
  installed: boolean;
  wizardDone: boolean;
  dinamicDeployed: boolean;
  taxMethod: 'classic' | 'price-adjusted';
  envPassConfigured: boolean;
  environment: {
    runtime: string;
    database: string;
    storagePath: string;
    extensions: string[];
  };
}

interface InstallerProps {
  bootstrap: BootstrapState;
  onInstalled: (payload: { token: string; user: { nick: string; admin: boolean; idempresa: number }; wizardDone: boolean }) => void;
}

export function InstallerScreen({ bootstrap, onInstalled }: InstallerProps) {
  const [companyName, setCompanyName] = useState('Tecnología Ibérica S.L.');
  const [companyCif, setCompanyCif] = useState('B12345674');
  const [companyCountry, setCompanyCountry] = useState('ESP');
  const [companyRegimen, setCompanyRegimen] = useState('General');
  const [taxMethod, setTaxMethod] = useState<'classic' | 'price-adjusted'>('classic');
  const [adminNick, setAdminNick] = useState('admin');
  const [adminEmail, setAdminEmail] = useState('admin@empresa.es');
  const [adminPassword, setAdminPassword] = useState('');
  const [loadDemoData, setLoadDemoData] = useState(true);
  const [telemetryOptIn, setTelemetryOptIn] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const cifValid = useMemo(() => {
    const cif = validateSpainCif(companyCif);
    const dni = validateSpainDniNie(companyCif);
    return cif.valid || dni.valid;
  }, [companyCif]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiRequest<{
        token: string;
        user: { nick: string; admin: boolean; idempresa: number };
        wizardDone: boolean;
      }>('/api/erp/install', {
        method: 'POST',
        body: JSON.stringify({
          companyName,
          companyCif,
          companyCountry,
          companyRegimen,
          taxMethod,
          adminNick,
          adminEmail,
          adminPassword,
          loadDemoData,
          telemetryOptIn,
        }),
      });
      setAuthToken(res.token);
      onInstalled(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar la instalación.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#E9E9E9] flex flex-col justify-center py-10 px-4 sm:px-6">
      <div className="max-w-5xl w-full mx-auto space-y-4">
        <div className="bg-[#000000] text-white border border-[#08080A] rounded-2xl px-6 py-5 flex flex-wrap items-center justify-between gap-3 shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
          <div>
            <div className="text-xs text-[#A1A1AA] font-mono">FacturaScripts ERP · Instalador Inicial</div>
            <h1 className="text-xl sm:text-2xl font-semibold text-white mt-1 tracking-tight">
              Configuración de servidor, base de datos y administrador
            </h1>
          </div>
          <span className="text-xs text-[#A1A1AA] font-mono">{bootstrap.environment.runtime}</span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-4 bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden">
            <div className="px-5 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC]">
              <h2 className="text-xs font-semibold text-[#08080A]">Comprobación de entorno</h2>
            </div>
            <div className="p-5 space-y-4">
              <dl className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <dt className="text-[#52525A]">Motor de ejecución</dt>
                  <dd className="font-mono text-[#08080A] font-semibold">{bootstrap.environment.runtime}</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[#52525A]">Base de datos</dt>
                  <dd className="font-mono text-[#08080A] font-semibold">SQLite nativo</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-[#52525A]">Carpeta MyFiles/</dt>
                  <dd className="font-mono text-[#08080A] font-semibold">Escribible</dd>
                </div>
              </dl>
              <div className="pt-3 border-t border-[#E6E6EC]">
                <div className="text-xs font-medium text-[#52525A] mb-2">Módulos verificados</div>
                <ul className="space-y-1 text-xs text-[#08080A]">
                  {bootstrap.environment.extensions.map((ext) => (
                    <li key={ext} className="flex items-center gap-2 font-mono">
                      <Check className="w-3.5 h-3.5 text-[#000000] shrink-0" />
                      <span>{ext}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          <form
            onSubmit={handleSubmit}
            className="lg:col-span-8 bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl shadow-[0_1px_2px_rgba(0,0,0,0.03)] overflow-hidden"
          >
            <div className="px-6 py-3.5 bg-[#FAFAFC] border-b border-[#E6E6EC]">
              <h2 className="text-xs font-semibold text-[#08080A]">Datos fiscales iniciales y administrador</h2>
            </div>
            <div className="p-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="inst-company" className="block text-xs font-medium text-[#52525A] mb-1">
                  Nombre o Razón Social
                </label>
                <input
                  id="inst-company"
                  type="text"
                  required
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                />
              </div>

              <div>
                <label htmlFor="inst-cif" className="block text-xs font-medium text-[#52525A] mb-1">
                  CIF / NIF ({cifValid ? 'Formato válido' : 'Comprobar dígito de control'})
                </label>
                <input
                  id="inst-cif"
                  type="text"
                  required
                  value={companyCif}
                  onChange={(e) => setCompanyCif(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                />
              </div>

              <div>
                <label htmlFor="inst-country" className="block text-xs font-medium text-[#52525A] mb-1">
                  País fiscal
                </label>
                <select
                  id="inst-country"
                  value={companyCountry}
                  onChange={(e) => setCompanyCountry(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                >
                  <option value="ESP">España (ESP - CalculatorModSpain)</option>
                  <option value="INT">Internacional estándar</option>
                </select>
              </div>

              <div>
                <label htmlFor="inst-regimen" className="block text-xs font-medium text-[#52525A] mb-1">
                  Régimen de IVA empresa
                </label>
                <select
                  id="inst-regimen"
                  value={companyRegimen}
                  onChange={(e) => setCompanyRegimen(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                >
                  <option value="General">General</option>
                  <option value="Recargo">Recargo de equivalencia</option>
                  <option value="BienesUsados">Bienes Usados (REBU)</option>
                  <option value="AgenciaViajes">Agencias de Viajes</option>
                </select>
              </div>

              <div>
                <label htmlFor="inst-taxmethod" className="block text-xs font-medium text-[#52525A] mb-1">
                  Método de cálculo fiscal
                </label>
                <select
                  id="inst-taxmethod"
                  value={taxMethod}
                  onChange={(e) => setTaxMethod(e.target.value as 'classic' | 'price-adjusted')}
                  className="w-full px-3 py-2 text-sm border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                >
                  <option value="classic">classic (base imponible estándar)</option>
                  <option value="price-adjusted">price-adjusted (ajuste PVP con IVA)</option>
                </select>
              </div>

              <div>
                <label htmlFor="inst-nick" className="block text-xs font-medium text-[#52525A] mb-1">
                  Usuario administrador
                </label>
                <input
                  id="inst-nick"
                  type="text"
                  required
                  value={adminNick}
                  onChange={(e) => setAdminNick(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                />
              </div>

              <div>
                <label htmlFor="inst-email" className="block text-xs font-medium text-[#52525A] mb-1">
                  Correo electrónico
                </label>
                <input
                  id="inst-email"
                  type="email"
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                />
              </div>

              <div>
                <label htmlFor="inst-pass" className="block text-xs font-medium text-[#52525A] mb-1">
                  Contraseña administrador (mín. 6 caracteres)
                </label>
                {bootstrap.envPassConfigured ? (
                  <div className="px-3 py-2 text-xs text-[#08080A] bg-[#DCDCE0] border border-[#D4D4DA] rounded-xl">
                    Configurada mediante variable de entorno FS_ADMIN_PASS.
                  </div>
                ) : (
                  <input
                    id="inst-pass"
                    type="password"
                    required
                    minLength={6}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Define tu contraseña inicial"
                    className="w-full px-3 py-2 text-sm border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] placeholder:text-[#8C8C96] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
                  />
                )}
              </div>
            </div>

            <div className="pt-3 border-t border-[#E6E6EC] space-y-2 text-xs text-[#08080A]">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={loadDemoData}
                  onChange={(e) => setLoadDemoData(e.target.checked)}
                  className="accent-[#000000]"
                />
                <span>Cargar catálogo de ejemplo (clientes, proveedores, productos REBU, facturas, recibos y asientos)</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={telemetryOptIn}
                  onChange={(e) => setTelemetryOptIn(e.target.checked)}
                  className="accent-[#000000]"
                />
                <span>Registrar preferencia de telemetría anónima (opt-in explícito, sin envíos externos forzados)</span>
              </label>
            </div>

            {error && (
              <div role="alert" className="p-3.5 text-xs font-medium text-white bg-[#000000] border border-[#08080A] rounded-2xl">
                {error}
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{submitting ? 'Instalando base de datos...' : 'Instalar FacturaScripts'}</span>
              </button>
            </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

interface LoginProps {
  onLoggedIn: (payload: { token: string; user: { nick: string; admin: boolean; idempresa: number }; wizardDone: boolean }) => void;
}

export function LoginScreen({ onLoggedIn }: LoginProps) {
  const [nick, setNick] = useState('admin');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest<{
        token: string;
        user: { nick: string; admin: boolean; idempresa: number };
        wizardDone: boolean;
      }>('/api/erp/login', {
        method: 'POST',
        body: JSON.stringify({ nick, password }),
      });
      setAuthToken(res.token);
      onLoggedIn(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error de autenticación.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#E9E9E9] flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="max-w-md w-full bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.05)]"
      >
        <div className="bg-[#000000] px-6 py-5 text-white">
          <div className="text-xs text-[#A1A1AA] font-mono">FacturaScripts ERP · Gestión Contable</div>
          <h1 className="text-xl font-semibold text-white mt-1 tracking-tight">Iniciar sesión</h1>
          <p className="text-xs text-[#A1A1AA] mt-1">
            Acceso protegido con límite de intentos IPFilter y firma de sesión Bearer.
          </p>
        </div>

        <div className="p-6 space-y-5">
          <div className="space-y-3">
            <div>
              <label htmlFor="login-nick" className="block text-xs font-medium text-[#52525A] mb-1">
                Usuario
              </label>
              <input
                id="login-nick"
                type="text"
                required
                value={nick}
                onChange={(e) => setNick(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
              />
            </div>

            <div>
              <label htmlFor="login-pass" className="block text-xs font-medium text-[#52525A] mb-1">
                Contraseña
              </label>
              <input
                id="login-pass"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
              />
            </div>
          </div>

          {error && (
            <div role="alert" className="p-3.5 text-xs font-medium text-white bg-[#000000] border border-[#08080A] rounded-2xl">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full px-4 py-2.5 text-sm font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            {loading ? 'Verificando...' : 'Entrar al ERP'}
          </button>
        </div>
      </form>
    </div>
  );
}

interface WizardProps {
  initialCompany: {
    nombre: string;
    cifnif: string;
    regimeniva: string;
    codpais: string;
    direccion: string;
    ciudad: string;
  };
  initialTaxMethod: 'classic' | 'price-adjusted';
  onCompleted: () => void;
}

export function WizardScreen({ initialCompany, initialTaxMethod, onCompleted }: WizardProps) {
  const [nombre, setNombre] = useState(initialCompany.nombre);
  const [cifnif, setCifnif] = useState(initialCompany.cifnif);
  const [regimeniva, setRegimeniva] = useState(initialCompany.regimeniva);
  const [codpais, setCodpais] = useState(initialCompany.codpais);
  const [direccion, setDireccion] = useState(initialCompany.direccion);
  const [ciudad, setCiudad] = useState(initialCompany.ciudad);
  const [taxMethod, setTaxMethod] = useState<'classic' | 'price-adjusted'>(initialTaxMethod);
  const [saving, setSaving] = useState(false);

  const handleFinish = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/api/erp/wizard', {
        method: 'POST',
        body: JSON.stringify({ nombre, cifnif, regimeniva, codpais, direccion, ciudad, taxMethod }),
      });
      onCompleted();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#E9E9E9] flex items-center justify-center p-4">
      <form
        onSubmit={handleFinish}
        className="max-w-2xl w-full bg-[#FFFFFF] border border-[#E6E6EC] rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.05)]"
      >
        <div className="bg-[#000000] px-6 py-5 text-white">
          <div className="text-xs text-[#A1A1AA] font-mono">Asistente de configuración · Wizard.php</div>
          <h1 className="text-xl font-semibold text-white mt-1 tracking-tight">Confirma los datos fiscales de tu empresa</h1>
          <p className="text-xs text-[#A1A1AA] mt-1">
            Estos valores determinan la serie por defecto, el motor CalculatorModSpain y el modo de cálculo de IVA.
          </p>
        </div>

        <div className="p-6 space-y-5">

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div>
            <label htmlFor="wiz-name" className="block text-xs font-medium text-[#52525A] mb-1">
              Razón social
            </label>
            <input
              id="wiz-name"
              type="text"
              required
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              className="w-full px-3 py-2 border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
            />
          </div>
          <div>
            <label htmlFor="wiz-cif" className="block text-xs font-medium text-[#52525A] mb-1">
              CIF / NIF
            </label>
            <input
              id="wiz-cif"
              type="text"
              required
              value={cifnif}
              onChange={(e) => setCifnif(e.target.value)}
              className="w-full px-3 py-2 font-mono border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
            />
          </div>
          <div>
            <label htmlFor="wiz-reg" className="block text-xs font-medium text-[#52525A] mb-1">
              Régimen IVA
            </label>
            <select
              id="wiz-reg"
              value={regimeniva}
              onChange={(e) => setRegimeniva(e.target.value)}
              className="w-full px-3 py-2 border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
            >
              <option value="General">General</option>
              <option value="Recargo">Recargo de equivalencia</option>
              <option value="BienesUsados">Bienes Usados (REBU)</option>
              <option value="AgenciaViajes">Agencias de Viajes</option>
            </select>
          </div>
          <div>
            <label htmlFor="wiz-tax" className="block text-xs font-medium text-[#52525A] mb-1">
              Cálculo de impuestos
            </label>
            <select
              id="wiz-tax"
              value={taxMethod}
              onChange={(e) => setTaxMethod(e.target.value as 'classic' | 'price-adjusted')}
              className="w-full px-3 py-2 border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
            >
              <option value="classic">classic</option>
              <option value="price-adjusted">price-adjusted</option>
            </select>
          </div>
          <div>
            <label htmlFor="wiz-dir" className="block text-xs font-medium text-[#52525A] mb-1">
              Dirección fiscal
            </label>
            <input
              id="wiz-dir"
              type="text"
              value={direccion}
              onChange={(e) => setDireccion(e.target.value)}
              className="w-full px-3 py-2 border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
            />
          </div>
          <div>
            <label htmlFor="wiz-city" className="block text-xs font-medium text-[#52525A] mb-1">
              Ciudad
            </label>
            <input
              id="wiz-city"
              type="text"
              value={ciudad}
              onChange={(e) => setCiudad(e.target.value)}
              className="w-full px-3 py-2 border border-[#E6E6EC] rounded-xl bg-[#FAFAFC] text-[#08080A] focus:outline-none focus:border-[#000000] focus:bg-[#FFFFFF]"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-[#000000] hover:bg-[#1A1A1E] rounded-xl whitespace-nowrap shrink-0 transition-colors"
          >
            {saving ? 'Guardando...' : 'Guardar y abrir Panel de Control'}
          </button>
        </div>
        </div>
      </form>
    </div>
  );
}
