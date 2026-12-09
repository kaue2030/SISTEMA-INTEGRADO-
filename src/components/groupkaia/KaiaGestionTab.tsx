import { ChangeEvent, FormEvent, useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Database,
  Download,
  FileJson,
  FlaskConical,
  FolderOpen,
  RefreshCw,
  Save,
  Settings,
  Upload,
} from 'lucide-react';
import { GroupKaiaImportSummary, GroupKaiaStatePayload } from '../../api/client';
import { KaiaStudioProfile } from '../../core/groupKaiaEngine';
import { PdfCanvasViewer } from '../PdfCanvasViewer';

type HerramientasSubTab = 'import' | 'perfil' | 'guia';

interface KaiaGestionTabProps {
  state: GroupKaiaStatePayload;
  initialSubTab?: HerramientasSubTab;
  onPreviewImport: (payload: unknown) => Promise<GroupKaiaImportSummary>;
  onCommitImport: (payload: unknown) => Promise<GroupKaiaImportSummary>;
  onRestoreBackup: (payload: unknown) => Promise<void>;
  onToggleTestData: (action: 'cargar' | 'quitar') => Promise<void>;
  onSyncDrive: () => Promise<void>;
  onSaveProfile: (profile: Partial<KaiaStudioProfile>) => Promise<void>;
  onOpenExplorer: (virtualPath: string) => void;
}

export function KaiaGestionTab({
  state,
  initialSubTab = 'import',
  onPreviewImport,
  onCommitImport,
  onRestoreBackup,
  onToggleTestData,
  onSyncDrive,
  onSaveProfile,
  onOpenExplorer,
}: KaiaGestionTabProps) {
  const [subTab, setSubTab] = useState<HerramientasSubTab>(initialSubTab);
  const [importRawPayload, setImportRawPayload] = useState<unknown | null>(null);
  const [importFileName, setImportFileName] = useState<string>('');
  const [importPreview, setImportPreview] = useState<GroupKaiaImportSummary | null>(null);
  const [importResultMsg, setImportResultMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Studio profile state
  const [estudio, setEstudio] = useState(state.profile.estudio);
  const [tunombre, setTunombre] = useState(state.profile.tunombre);
  const [tucontacto, setTucontacto] = useState(state.profile.tucontacto);
  const [tarifa, setTarifa] = useState(String(state.profile.tarifa));
  const [iva, setIva] = useState(String(state.profile.iva));
  const [profileSaved, setProfileSaved] = useState(false);

  useEffect(() => {
    setEstudio(state.profile.estudio);
    setTunombre(state.profile.tunombre);
    setTucontacto(state.profile.tucontacto);
    setTarifa(String(state.profile.tarifa));
    setIva(String(state.profile.iva));
  }, [state.profile]);

  const hasTestData =
    state.projects.some((p) => p._test) || state.finances.some((f) => f._test);

  const handleImportFileSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setImportResultMsg(null);
    setBusy(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const summary = await onPreviewImport(parsed);
      setImportRawPayload(parsed);
      setImportFileName(file.name);
      setImportPreview(summary);
    } catch (err) {
      setImportRawPayload(null);
      setImportPreview(null);
      setErrorMsg(
        err instanceof Error ? err.message : 'El archivo JSON no tiene un formato válido.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!importRawPayload) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await onCommitImport(importRawPayload);
      setImportResultMsg(
        `Importación completada: ${res.newCount} negocios nuevos y ${res.updatedCount} actualizados (total: ${res.totalFinal ?? state.leads.length}).`
      );
      setImportRawPayload(null);
      setImportPreview(null);
      setImportFileName('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al aplicar la importación.');
    } finally {
      setBusy(false);
    }
  };

  const handleBackupRestore = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    setImportResultMsg(null);
    setBusy(true);
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      await onRestoreBackup(parsed);
      setImportResultMsg(`Respaldo "${file.name}" restaurado correctamente en Central Nube.`);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo restaurar el respaldo JSON.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleProfileSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setProfileSaved(false);
    setBusy(true);
    try {
      await onSaveProfile({
        estudio: estudio.trim() || 'Estudio Web Madrid',
        tunombre: tunombre.trim() || 'GroupKaia — Diseño y Webs',
        tucontacto: tucontacto.trim(),
        tarifa: Math.max(0, Number(tarifa) || 0),
        iva: Math.min(100, Math.max(0, Number(iva) || 0)),
      });
      setProfileSaved(true);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error al guardar ajustes.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      {/* Sub-tab switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] px-5 py-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
        <div>
          <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-[#08080A]">
            Herramientas de GroupKaia
          </h2>
          <p className="text-[12px] text-[#8C8C96]">
            Importación de leads, perfil emisor de Ficha KAIA, respaldos y guía comercial de Madrid.
          </p>
        </div>

        <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] p-1">
          <button
            type="button"
            onClick={() => setSubTab('import')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium whitespace-nowrap transition-colors ${
              subTab === 'import'
                ? 'bg-[#000000] font-semibold text-white'
                : 'text-[#52525A] hover:text-[#08080A]'
            }`}
          >
            <FileJson className="h-3.5 w-3.5" />
            <span>Importar y Pruebas</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('perfil')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium whitespace-nowrap transition-colors ${
              subTab === 'perfil'
                ? 'bg-[#000000] font-semibold text-white'
                : 'text-[#52525A] hover:text-[#08080A]'
            }`}
          >
            <Settings className="h-3.5 w-3.5" />
            <span>Perfil y Respaldo</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('guia')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[12px] font-medium whitespace-nowrap transition-colors ${
              subTab === 'guia'
                ? 'bg-[#000000] font-semibold text-white'
                : 'text-[#52525A] hover:text-[#08080A]'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>Guía PDF Madrid</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-[#08080A] bg-[#000000] px-4 py-3 text-[13px] font-medium text-white"
        >
          {errorMsg}
        </div>
      )}
      {importResultMsg && (
        <div className="flex items-center gap-2 rounded-2xl border border-[#D4D4DA] bg-[#DCDCE0] px-4 py-3 text-[13px] font-medium text-[#08080A]">
          <CheckCircle2 className="h-4 w-4 text-[#000000]" />
          <span>{importResultMsg}</span>
        </div>
      )}

      {subTab === 'import' && (
        <div className="space-y-3">
          {/* JSON Import with Mandatory Dry-Run Preview */}
          <div className="space-y-3 rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            <div className="flex items-center gap-2">
              <FileJson className="h-4 w-4 text-[#000000]" />
              <h3 className="text-[15px] font-semibold text-[#08080A]">
                Importar negocios (JSON con vista previa)
              </h3>
            </div>
            <p className="text-[12.5px] text-[#52525A]">
              Compatible con el formato KAIA (<code className="rounded bg-[#FAFAFC] px-1 font-mono text-[#08080A]">nombre_local</code>) y formato normalizado. Conserva el estado comercial existente y muestra un resumen antes de aplicar cambios.
            </p>

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3.5 py-2 text-[12.5px] font-medium text-[#08080A] hover:bg-[#E9E9E9]">
              <Upload className="h-4 w-4" />
              <span>Seleccionar archivo JSON</span>
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => void handleImportFileSelect(e)}
              />
            </label>

            {importPreview && (
              <div className="mt-3 space-y-3 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] p-4 text-[12.5px]">
                <div className="font-semibold text-[#08080A]">
                  Vista previa: {importFileName}
                </div>
                <div className="grid grid-cols-2 gap-2 tabular-nums sm:grid-cols-4">
                  <div>
                    <span className="text-[#8C8C96]">Leídos:</span>{' '}
                    <strong className="text-[#08080A]">{importPreview.totalRead}</strong>
                  </div>
                  <div>
                    <span className="text-[#8C8C96]">Nuevos:</span>{' '}
                    <strong className="text-[#000000]">{importPreview.newCount}</strong>
                  </div>
                  <div>
                    <span className="text-[#8C8C96]">Actualizados:</span>{' '}
                    <strong className="text-[#08080A]">{importPreview.updatedCount}</strong>
                  </div>
                  <div>
                    <span className="text-[#8C8C96]">Sin cambios:</span>{' '}
                    <strong className="text-[#52525A]">{importPreview.unchangedCount}</strong>
                  </div>
                </div>

                {importPreview.ambiguousMatches.length > 0 && (
                  <div className="rounded-lg border border-[#D4D4DA] bg-[#FFFFFF] p-2.5 text-[12px] text-[#08080A]">
                    {importPreview.ambiguousMatches.length} coincidencias revisables por teléfono o nombre+zona.
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleConfirmImport()}
                    className="rounded-xl bg-[#000000] px-3.5 py-1.5 text-[12.5px] font-semibold text-white hover:bg-[#1A1A1E] disabled:opacity-50"
                  >
                    Confirmar importación
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setImportRawPayload(null);
                      setImportPreview(null);
                      setImportFileName('');
                    }}
                    className="rounded-xl border border-[#E6E6EC] bg-[#FFFFFF] px-3 py-1.5 text-[12.5px] text-[#52525A] hover:bg-[#E9E9E9]"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Isolated _test Data Box */}
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            <div>
              <div className="flex items-center gap-2">
                <FlaskConical className="h-4 w-4 text-[#000000]" />
                <h3 className="text-[15px] font-semibold text-[#08080A]">
                  Datos de prueba aislados ([PRUEBA])
                </h3>
              </div>
              <p className="mt-1 text-[12.5px] text-[#52525A]">
                Carga un cliente ficticio (<code className="rounded bg-[#FAFAFC] px-1 font-mono text-[#08080A]">Clínica Dental Sonrisa</code>) para probar carpetas y entregas sin mezclar ni afectar tus proyectos reales.
              </p>
            </div>

            <div className="flex items-center gap-2">
              {!hasTestData ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onToggleTestData('cargar')}
                  className="shrink-0 rounded-xl border border-[#D4D4DA] bg-[#DCDCE0] px-3.5 py-2 text-[12.5px] font-semibold text-[#08080A] whitespace-nowrap hover:bg-[#C8C8CE]"
                >
                  Cargar datos de prueba
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onToggleTestData('quitar')}
                  className="shrink-0 rounded-xl bg-[#000000] px-3.5 py-2 text-[12.5px] font-semibold text-white whitespace-nowrap hover:bg-[#1A1A1E]"
                >
                  Quitar datos de prueba
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {subTab === 'perfil' && (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <div className="space-y-3">
            {profileSaved && (
              <div className="flex items-center gap-2 rounded-2xl border border-[#D4D4DA] bg-[#DCDCE0] px-4 py-3 text-[13px] font-medium text-[#08080A]">
                <CheckCircle2 className="h-4 w-4 text-[#000000]" />
                <span>Perfil del estudio guardado y sincronizado con Central Nube.</span>
              </div>
            )}

            <form
              onSubmit={handleProfileSubmit}
              className="space-y-4 rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
            >
              <div>
                <h3 className="text-[16px] font-semibold text-[#08080A]">
                  Perfil del estudio y valores por defecto
                </h3>
                <p className="mt-0.5 text-[12.5px] text-[#8C8C96]">
                  Estos valores se aplican automáticamente en los nuevos presupuestos Ficha KAIA y el saludo inicial.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <label className="block text-[12px] font-medium text-[#52525A] sm:col-span-2">
                  Nombre del estudio
                  <input
                    type="text"
                    value={estudio}
                    onChange={(e) => setEstudio(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13px] text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
                  />
                </label>
                <label className="block text-[12px] font-medium text-[#52525A] sm:col-span-2">
                  Emisor en presupuestos (Nombre — Subtítulo)
                  <input
                    type="text"
                    value={tunombre}
                    onChange={(e) => setTunombre(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13px] text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
                  />
                </label>
                <label className="block text-[12px] font-medium text-[#52525A] sm:col-span-2">
                  Línea de contacto (separada por ·)
                  <input
                    type="text"
                    value={tucontacto}
                    onChange={(e) => setTucontacto(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13px] text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
                  />
                </label>
                <label className="block text-[12px] font-medium text-[#52525A]">
                  Tarifa por hora (€)
                  <input
                    type="number"
                    min={0}
                    value={tarifa}
                    onChange={(e) => setTarifa(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13px] tabular-nums text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
                  />
                </label>
                <label className="block text-[12px] font-medium text-[#52525A]">
                  IVA (%)
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={iva}
                    onChange={(e) => setIva(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3 py-2 text-[13px] tabular-nums text-[#08080A] focus:border-[#000000] focus:bg-[#FFFFFF] focus:outline-none"
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-2 rounded-xl bg-[#000000] px-4 py-2 text-[13px] font-semibold text-white hover:bg-[#1A1A1E] disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                <span>Guardar ajustes</span>
              </button>
            </form>
          </div>

          {/* Full JSON Backup & Restore */}
          <div className="h-fit space-y-3 rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] p-5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-[#000000]" />
              <h3 className="text-[15px] font-semibold text-[#08080A]">
                Respaldo completo y Disco HD
              </h3>
            </div>
            <p className="text-[12.5px] text-[#52525A]">
              Exporta o restaura una copia JSON completa de todos los leads, proyectos, presupuestos y accesos cifrados, o sincroniza las carpetas en Disco HD.
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <a
                href="/api/groupkaia/backup"
                download="groupkaia-backup.json"
                className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#000000] px-3.5 py-2 text-[12.5px] font-semibold text-white whitespace-nowrap hover:bg-[#1A1A1E]"
              >
                <Download className="h-4 w-4" />
                <span>Exportar respaldo JSON</span>
              </a>

              <label className="inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3.5 py-2 text-[12.5px] font-medium text-[#08080A] whitespace-nowrap hover:bg-[#E9E9E9]">
                <Upload className="h-4 w-4" />
                <span>Restaurar respaldo</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => void handleBackupRestore(e)}
                />
              </label>

              <button
                type="button"
                onClick={() => void onSyncDrive()}
                className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3.5 py-2 text-[12.5px] font-medium text-[#08080A] whitespace-nowrap hover:bg-[#E9E9E9]"
              >
                <RefreshCw className="h-4 w-4" />
                <span>Sincronizar Disco HD</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenExplorer('/GroupKaia')}
                className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-[#E6E6EC] bg-[#FAFAFC] px-3.5 py-2 text-[12.5px] font-medium text-[#08080A] whitespace-nowrap hover:bg-[#E9E9E9]"
              >
                <FolderOpen className="h-4 w-4" />
                <span>Abrir /GroupKaia</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {subTab === 'guia' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E6E6EC] bg-[#FFFFFF] px-5 py-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
            <div>
              <h3 className="text-[16px] font-semibold text-[#08080A]">
                Guía de prospección — Comunidad de Madrid
              </h3>
              <p className="text-[12px] text-[#8C8C96]">
                Documento de referencia KAIA_Prospeccion_Comunidad_Madrid_2026-11-25.pdf
              </p>
            </div>
            <a
              href="/api/groupkaia/guide-pdf"
              download="KAIA_Prospeccion_Comunidad_Madrid_2026-11-25.pdf"
              className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#000000] px-3.5 py-2 text-[12.5px] font-semibold text-white whitespace-nowrap hover:bg-[#1A1A1E]"
            >
              <Download className="h-4 w-4" />
              <span>Descargar guía PDF</span>
            </a>
          </div>

          <PdfCanvasViewer
            url="/api/groupkaia/guide-pdf"
            fileName="KAIA_Prospeccion_Comunidad_Madrid_2026-11-25.pdf"
          />
        </div>
      )}
    </div>
  );
}
