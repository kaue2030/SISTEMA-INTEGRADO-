# INFORME TÉCNICO MAESTRO — «Contabilidad — Grupo KAIA»

## Guía de implementación completa punto a punto para Google AI Studio

> **Versión del sistema:** 1.1.0 · Core de referencia: FacturaScripts 2026.72 (emulación funcional, no es el código PHP original)
> **Fecha del informe:** 4 de diciembre de 2026
> **Audiencia:** agente de IA (AI Studio / Gemini) o equipo de desarrollo que deba reconstruir el sistema completo desde cero, sin acceso al código original.
> **Regla de oro de este informe:** todo lo que aparece aquí fue verificado directamente contra el código fuente real que funciona en producción (21.553 líneas TypeScript/React/Node + scripts). No hay suposiciones: si algo no está verificado, se indica expresamente como «límite conocido» en la sección 15.

---

## ÍNDICE

1. [Resumen ejecutivo](#1-resumen-ejecutivo)
2. [Inventario real del código](#2-inventario-real-del-código)
3. [Stack técnico con versiones exactas](#3-stack-técnico-con-versiones-exactas)
4. [Arquitectura general](#4-arquitectura-general)
5. [Modos de ejecución y flujos de arranque](#5-modos-de-ejecución-y-flujos-de-arranque)
6. [Modelo de datos completo (DDL de las 26 tablas)](#6-modelo-de-datos-completo)
7. [Datos semilla (seed) exactos](#7-datos-semilla-seed-exactos)
8. [Motor de cálculo fiscal y contable](#8-motor-de-cálculo-fiscal-y-contable)
9. [Flujos de negocio punto a punto](#9-flujos-de-negocio-punto-a-punto)
10. [Contrato completo de la API (47 rutas)](#10-contrato-completo-de-la-api)
11. [Seguridad y autenticación](#11-seguridad-y-autenticación)
12. [Generación de PDFs (factura, informe de mantenimiento, manual)](#12-generación-de-pdfs)
13. [Frontend: estructura, navegación y diseño](#13-frontend-estructura-navegación-y-diseño)
14. [Capa de escritorio Electron para macOS](#14-capa-de-escritorio-electron-para-macos)
15. [Build, empaquetado e instalación](#15-build-empaquetado-e-instalación)
16. [Pruebas automatizadas y validación](#16-pruebas-automatizadas-y-validación)
17. [PLAN DE IMPLEMENTACIÓN PARA AI STUDIO (fases 0 a 11)](#17-plan-de-implementación-para-ai-studio)
18. [Trampas conocidas y cómo evitarlas](#18-trampas-conocidas-y-cómo-evitarlas)
19. [Checklist final de aceptación](#19-checklist-final-de-aceptación)

---

## 1. Resumen ejecutivo

**Qué es.** Una aplicación de escritorio macOS («Contabilidad — Grupo KAIA») que implementa un **ERP completo de facturación, clientes, compras, almacén, contabilidad, dominios/hosting y mantenimiento por bolsas de horas**, funcionando **100 % en local y sin internet**, con toda la persistencia en un único archivo SQLite.

**Cómo está construida.** Tres capas en un solo proyecto:

1. **Frontend SPA** — React 19 + TypeScript + Tailwind CSS v4 (Vite 8), 100 % en español, con estética corporativa fija (paleta `#232323 / #111111 / #6E7174 / #E7E5E5 / #F9F9F9`, tipografías Outfit + JetBrains Mono).
2. **Backend API REST** — Express 4 dentro de `server.ts`, con 47 rutas, autenticación Bearer HMAC, y toda la lógica contable en módulos puros reutilizables (`src/utils/facturascriptsMath.ts`, `src/server/erpService.ts`).
3. **Base de datos SQLite** — 26 tablas, escrita con un **adaptador dual**: `node:sqlite` nativo (Node ≥ 22.5 y Electron ≥ 35) y fallback automático a `node-sqlite3-wasm` (WebAssembly, cero compilación nativa). Archivo único `facturascripts.sqlite` en modo WAL.

**Cómo se despliega.** El mismo código sirve para dos productos:

- **Servidor web/standalone:** `NODE_ENV=production node dist-server/server.cjs` (Express sirve `dist/` + API en el puerto 3000).
- **App nativa macOS:** Electron 40 envuelve el servidor en el mismo proceso, lo escucha en `127.0.0.1:0` (puerto aleatorio), abre una `BrowserWindow` sandboxeada y guarda la BD en `~/Library/Application Support/Contabilidad GroupKaia/MyFiles/`.

**Diferenciadores funcionales que AI Studio debe reproducir sí o sí:**

| # | Función | Dónde vive |
|---|---------|-----------|
| 1 | Cálculo de facturas español completo: IVA por bloques, recargo de equivalencia, IRPF, suplidos, REBU (bienes usados), agencias de viajes, intracomunitario/reverse charge, export/import, método `classic` y `price-adjusted`, redondeo por bucket | `calculateDocument()` |
| 2 | Ciclo documental Presupuesto → Pedido → Albarán → Factura con «stitch», rectificativas serie R y recibos con plazos | `erpService.ts` |
| 3 | Asientos automáticos PGC (430/400/700/600/477/472/4751/572) generados al facturar y al cobrar/pagar recibos | `createAccountingEntryForInvoice()` y `toggle-pay` |
| 4 | Módulo Dominios/Hosting con margen, renovaciones, notificaciones a 30 días, gráficos D3 y facturación 1-clic (venta y compra) | `dominios_hosting` + analítica |
| 5 | Mantenimiento por bolsa de horas: plan por cliente, incidencias, informe mensual PDF, marca de envío y facturación del exceso | `maintenanceHours.ts` + `maintenanceReportPdf.ts` |
| 6 | Expediente 360° por cliente (7 pestañas: resumen, facturas, albaranes, proveedores, dominios, mantenimiento, recibos) | `ClientsWorkspaceView.tsx` |
| 7 | PDFs generados a mano (sin librerías): factura con logo KAIA embebido, informe de mantenimiento y manual del sistema | `src/utils/*Pdf.ts` + `kaiaLogoPdf.ts` |
| 8 | Administración: cron + WorkQueue, usuarios, API Keys + API estilo «v3», backup JSON, borrado operativo/factory con confirmación «BORRAR TODO» | `AdminHostingView.tsx` + rutas `/api/admin/*` |

**Iconografía.** El icono de la app y de la barra lateral es un **emblema propio de contabilidad** (aluminio cepillado + gráfico de barras esmeralda ascendente). **El logotipo corporativo de Grupo KAIA solo se usa dentro de las facturas PDF de clientes.** Esta separación es un requisito explícito del cliente y debe respetarse.

---

## 2. Inventario real del código

### 2.1 Estructura de carpetas

```
contabilidad-groupkaia/
├── server.ts                        # API Express completa + startServer() (≈1.960 líneas)
├── index.html                       # Shell HTML: título, favicon, Google Fonts Outfit+JetBrains Mono
├── package.json                     # Scripts, deps, config electron-builder
├── tsconfig.json                    # ES2022, bundler, react-jsx, paths @/* → ./*
├── vite.config.ts                   # React + Tailwind v4 + copia de src/assets a dist/
├── metadata.json                    # Metadatos del proyecto AI Studio original
├── .env.example                     # FS_ADMIN_PASS, FS_CRON_TOKEN, GEMINI_API_KEY, APP_URL
├── MANUAL_SISTEMA.md                # Manual funcional en Markdown
├── LEEME-INSTALACION-MAC.md         # Guía de instalación en español
├── Instalar-en-Mac.command          # Instalador 1-clic (xattr, ditto, codesign ad-hoc, lsregister, Dock)
├── Compilar-App-Mac.command         # Constructor local de .dmg/.zip
├── .github/workflows/build-mac.yml  # CI que compila .dmg/.zip en macOS real
├── MyFiles/                         # Carpeta de datos en desarrollo (facturascripts.sqlite)
├── build-resources/
│   ├── icon.png                     # Icono maestro macOS 1024px (squircle, sombra)
│   └── icon.icns                    # Icono multi-resolución para electron-builder
├── scripts/
│   └── generate-mac-icons.py        # PIL: genera icon.png + icon.icns + web icon 256px
├── electron/
│   ├── main.cjs                     # Proceso principal: servidor embebido, ventana, menú, backup
│   └── preload.cjs                  # Expone window.kaiaDesktop (platform, arch, versiones)
├── public/assets/
│   ├── app-erp-icon.png             # Icono propio ERP (256px) para sidebar/favicon
│   └── aistudio/…                   # Logotipo KAIA original (SOLO facturas) + imágenes
└── src/
    ├── main.tsx                     # createRoot + <App/>
    ├── index.css                    # @import "tailwindcss" + variables CSS + focus-visible
    ├── App.tsx                      # Shell: bootstrap→instalador→login→wizard→layout ERP
    ├── api/client.ts                # fetch con Bearer, ApiAuthError 401, token en localStorage
    ├── data/
    │   ├── analysisData.ts          # Dossier de ingeniería inversa (112 controladores, hallazgos)
    │   └── systemManualData.ts      # 9 capítulos del manual con pasos y notas técnicas
    ├── server/
    │   ├── db.ts                    # Apertura SQLite + DDL 26 tablas + seeds + meta/log/workqueue
    │   ├── sqliteCompat.ts          # Adaptador node:sqlite ↔ node-sqlite3-wasm
    │   ├── auth.ts                  # scrypt, token HMAC, requireAuth
    │   ├── erpService.ts            # Transacción de documentos, asientos, stitch, riesgo
    │   └── resetData.ts             # Borrado operativo/factory
    ├── utils/
    │   ├── facturascriptsMath.ts    # TODO el motor fiscal (1.095 líneas) + catálogo KAIA
    │   ├── maintenanceHours.ts      # Bolsas de horas mensuales
    │   ├── invoicePdf.ts            # PDF de factura (789 líneas, sin librerías)
    │   ├── maintenanceReportPdf.ts  # PDF informe mensual de horas
    │   ├── systemManualPdf.ts       # PDF del manual del sistema
    │   └── kaiaLogoPdf.ts           # Logo KAIA como imagen Flate embebida (440×91 DeviceGray)
    └── components/
        ├── erp/
        │   ├── InstallerWizardAuth.tsx   # InstallerScreen + LoginScreen + WizardScreen
        │   ├── DashboardView.tsx         # Panel de control con KPIs y alertas
        │   ├── ClientsWorkspaceView.tsx  # Expediente 360° (7 pestañas)
        │   ├── DocumentsModuleView.tsx   # Ventas/Compras (docs, nuevo, recibos, sujetos, tarifas)
        │   ├── DomainsHostingView.tsx    # Dominios/Hosting (4 sub-pestañas + D3)
        │   ├── DomainsD3Charts.tsx       # Donut + barras con d3
        │   ├── MaintenanceHoursView.tsx  # Planes, incidencias, informes PDF, exceso
        │   ├── WarehouseAccountingView.tsx # Almacén (productos/stock) y Contabilidad (diario)
        │   ├── AdminHostingView.tsx      # Cron/Usuarios/API/Backup
        │   ├── InvoiceTemplateModal.tsx  # Vista previa y descarga del PDF de factura
        │   ├── SystemManualView.tsx      # Manual visual con 9 capítulos
        │   └── ManualVisualMockups.tsx   # Mockups SVG de la UI para el manual
        ├── AuditDossierShell.tsx         # Dossier: resumen/inventario/arquitectura/simuladores…
        ├── ArchitectureDiagram.tsx, FlowsView.tsx, FindingsView.tsx…
        └── (CalculatorsView, InventoryView, LimitsPlanView)
```

### 2.2 Métricas

| Métrica | Valor |
|---|---|
| Líneas TS/TSX/CJS totales | **21.553** |
| Ficheros de código | 44 |
| Rutas HTTP | **47** (46 endpoints distintos) |
| Tablas SQLite | **26** |
| Pruebas unitarias | **25** (todas pasan) |
| Verificación TypeScript | `tsc --noEmit` → **0 errores** |
| Tamaño del servidor empaquetado | `dist-server/server.cjs` ≈ **1,88 MB** |
| Bundle JS del frontend | `dist/assets/index-*.js` ≈ **810 kB** (gzip ≈ 203 kB) |

### 2.3 Ficheros más grandes (implica complejidad)

| Fichero | Líneas | Responsabilidad |
|---|---|---|
| `src/components/erp/MaintenanceHoursView.tsx` | 2.099 | UI completa del módulo de horas |
| `src/components/erp/DocumentsModuleView.tsx` | 2.055 | Constructor de documentos, recibos, tarifas |
| `src/server/erpService.ts`* | 510 | Núcleo transaccional de documentos contables |
| `src/components/erp/ClientsWorkspaceView.tsx` | 1.867 | Expediente 360° |
| `src/components/erp/DomainsHostingView.tsx` | 1.762 | Dominios/hosting + facturación |
| `src/utils/facturascriptsMath.ts` | 1.095 | Motor fiscal + validadores + analítica |
| `src/utils/invoicePdf.ts` | 789 | Generador PDF de factura |
| `server.ts` | ≈1.960 | API completa + arranque |

\* `erpService.ts` tiene solo 510 líneas pero es el punto de máxima criticidad del negocio.

---

## 3. Stack técnico con versiones exactas

> **Versiones reales instaladas y verificadas** (`node_modules/*/package.json`). Reproducirlas literalmente evita incompatibilidades (ver §18, trampa #1).

### 3.1 Runtime

| Componente | Versión exigida | Notas |
|---|---|---|
| Node.js | **20.20.2** en el build verificado (compatible ≥ 20) | `node:sqlite` requiere ≥ 22.5; con Node 20 se usa automáticamente el fallback WASM |
| Electron | **40.10.2** | Trae Node 22+ embebido → usa `node:sqlite` nativo |
| TypeScript | **7.0.2** | `tsc --noEmit` como lint |
| tsx | 4.23.15 | Ejecuta pruebas y `npm run dev` |

### 3.2 Frontend

| Paquete | Versión exacta |
|---|---|
| react / react-dom | **19.3.1** |
| vite | **8.4.1** |
| @vitejs/plugin-react | 6.1.1 |
| tailwindcss / @tailwindcss/vite | **4.3.5** |
| lucide-react | 0.546.0 |
| d3 | 7.9.2 (solo `DomainsD3Charts.tsx`) |
| motion | 12.43.0 (declarada; la UI base no depende de ella) |
| autoprefixer | 10.7.1 |

### 3.3 Backend

| Paquete | Versión exacta |
|---|---|
| express | **4.22.3** |
| node-sqlite3-wasm | **0.8.61** (dependencia de producción) |
| esbuild | **0.28.2** (crítico: vite 8.4.1 exige `^0.27 || ^0.28`; con `0.25` falla `ERESOLVE`) |
| dotenv | 17.4.2 |
| @google/genai | 2.32.0 (declarada, sin uso en el ERP final) |

### 3.4 Empaquetado macOS

| Herramienta | Versión | Uso |
|---|---|---|
| electron-builder | **26.18.0** | `--mac zip --x64` / `--arm64` |
| rcodesign (apple-codesign) | 0.29.0 | Firma **ad-hoc de los 12 bundles anidados** al compilar en Linux |
| Python + Pillow | 3.x | `scripts/generate-mac-icons.py` |

### 3.5 Scripts de `package.json`

```json
{
  "dev":            "tsx server.ts",
  "build:web":      "vite build",
  "build:server":   "esbuild server.ts --bundle --platform=node --format=cjs --target=node20 --outfile=dist-server/server.cjs --external:vite --external:node:sqlite --external:node-sqlite3-wasm",
  "build":          "npm run build:web && npm run build:server",
  "start":          "NODE_ENV=production node dist-server/server.cjs",
  "electron:start": "npm run build && electron .",
  "mac:zip":        "npm run build && electron-builder --mac zip --arm64 --x64",
  "mac:dmg":        "npm run build && electron-builder --mac dmg zip --arm64 --x64",
  "icons:mac":      "python3 scripts/generate-mac-icons.py",
  "test":           "tsx --test src/server/resetData.test.ts src/utils/facturascriptsMath.test.ts src/utils/maintenanceHours.test.ts src/utils/systemManualPdf.test.ts",
  "lint":           "tsc --noEmit",
  "clean":          "rm -rf dist dist-server release"
}
```

**Puntos clave sobre el build del servidor:**
- Se empaqueta en **CJS** (`--format=cjs`) para que Electron pueda hacer `require()` del bundle sin ESM loader.
- `--external:node:sqlite` evita que esbuild intente resolver un builtin dinámico.
- `--external:node-sqlite3-wasm` mantiene el fallback fuera del bundle (se resuelve desde `node_modules`, y en la app se desempaqueta del asar con `asarUnpack`).
- `--external:vite` porque en desarrollo se importa dinámicamente y en producción nunca se ejecuta.

---

## 4. Arquitectura general

### 4.1 Diagrama de capas

```
┌───────────────────────────────────────────────────────────────────────┐
│                         SPA React 19 (dist/)                          │
│  App.tsx → [Installer] → [Login] → [Wizard] → Layout ERP (sidebar)    │
│  Vistas: Dashboard · Clients · Sales · Purchases · Domains ·          │
│          Maintenance · Warehouse · Accounting · Admin · Manual        │
│  api/client.ts: fetch('/api/…') + Bearer token (localStorage)         │
└──────────────────────────────┬────────────────────────────────────────┘
                               │ HTTP JSON (mismo origen)
┌──────────────────────────────▼────────────────────────────────────────┐
│                    Express 4 (server.ts, 47 rutas)                    │
│  Middleware: express.json({limit:'2mb'})                              │
│  Seguridad: requireAuth (HMAC Bearer) · IPFilter · API Keys v3        │
│  Dominio:  erpService.ts (documentos, asientos, stitch, riesgo)       │
│  Motor:    facturascriptsMath.ts (IVA/IRPF/REBU/validadores)          │
│            maintenanceHours.ts (bolsas de horas)                      │
│  Estático: express.static(dist) + fallback SPA a index.html           │
└──────────────────────────────┬────────────────────────────────────────┘
                               │ SQL síncrono
┌──────────────────────────────▼────────────────────────────────────────┐
│      sqliteCompat.ts — DatabaseCompat dual engine                     │
│  1º node:sqlite (DatabaseSync, Electron 40 / Node 22.5+)              │
│  2º node-sqlite3-wasm 0.8.61 (fallback puro WASM)                     │
│  Archivo: MyFiles/facturascripts.sqlite · PRAGMA WAL + foreign_keys   │
└───────────────────────────────────────────────────────────────────────┘
```

### 4.2 Principios de diseño que AI Studio debe mantener

1. **Una sola app Express sirve API y frontend.** No hay CORS, no hay proxy, no hay servicios separados. Envío en producción: `express.static(distDir)` + `app.get('*')` → `index.html`. En desarrollo: middleware de Vite en modo `middlewareMode` con `allowedHosts: true`.
2. **SQLite síncrono, una única conexión compartida.** `db` se exporta como singleton desde `db.ts`; todas las rutas lo importan. Las operaciones multi-paso van dentro de `db.exec('BEGIN') … COMMIT/ROLLBACK`.
3. **Lógica pura separada de la UI y de las rutas.** Toda fórmula vive en `src/utils/*` o `src/server/erpService.ts` y puede testearse sin HTTP ni React.
4. **Cálculo de líneas 100 % en servidor.** El frontend solo construye el payload; `calculateDocument()` decide IVA efectivo, recargos, redondeos y totales. Nunca se confía en totales enviados por el cliente.
5. **Importes con redondeo explícito `fsRound(valor, 2)`** en cada frontera (línea, bucket, total, asiento). Jamás `toFixed` sin normalizar.
6. **Fechas como strings ISO `YYYY-MM-DD`** y timestamps completos `toISOString()` en auditoría.
7. **Todo cambio relevante se audita** con `addLog(canal, nivel, mensaje)` en `log_messages`, y los eventos de dominio se encolan en `work_events` (`document.created`, etc.) para el Cron/WorkQueue.
8. **La app funciona sin internet.** No hay CDN obligatoria (las Google Fonts degradan a `system-ui`), ni telemetría. El PDF y los gráficos D3 son locales.

### 4.3 `vite.config.ts` (reproducir exactamente)

```ts
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => ({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'copy-unbundled-src-assets',
      apply: 'build',
      closeBundle(error?: Error): void {
        if (error) return;
        const distDir = path.resolve(__dirname, 'dist');
        const srcAssets = path.resolve(__dirname, 'src/assets');
        const distAssets = path.resolve(distDir, 'src/assets');
        if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
          fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
        }
      },
    },
  ],
  resolve: { alias: { '@': path.resolve(__dirname, '.') } },
  server: {
    allowedHosts: true as const,   // ← el `as const` evita TS2769
    hmr: process.env.DISABLE_HMR !== 'true',
    watch: process.env.DISABLE_HMR === 'true' ? null : {},
  },
}));
```

> El plugin `copy-unbundled-src-assets` existe porque hay componentes que referencian rutas raíz tipo `/src/assets/…` (imágenes generadas). **No eliminarlo.**

---

## 5. Modos de ejecución y flujos de arranque

### 5.1 Variables de entorno (todas)

| Variable | Quién la lee | Efecto |
|---|---|---|
| `PORT` | `server.ts` (DEFAULT_PORT) | Puerto HTTP; por defecto **3000** |
| `FS_HOST` | `server.ts` (DEFAULT_HOST) | Interfaz de escucha; por defecto **0.0.0.0** (usa `127.0.0.1` en Electron) |
| `NODE_ENV` | `startServer()` | `production` → sirve `dist/`; otro valor → middleware Vite |
| `FS_DATA_DIR` | `db.ts` | Carpeta de datos; por defecto `<cwd>/MyFiles` |
| `FS_DIST_DIR` | `startServer()` | Ruta del build del frontend (Electron la fija) |
| `FS_ADMIN_PASS` | `/api/install`, `/api/login` | Contraseña maestra de admin por entorno (opcional) |
| `FS_SESSION_SECRET` | `auth.ts` | Secreto HMAC de sesiones; si falta, aleatorio por proceso (las sesiones no sobreviven reinicios) |
| `FS_CRON_TOKEN` | `/api/cron/run` | Token para cron externo vía cabecera `X-Cron-Token` |
| `FS_DESKTOP_APP` | `/api/bootstrap`, Electron | Marca modo escritorio (`true`) para mostrar la ruta real de la BD |
| `FS_EMBEDDED_ELECTRON` | Electron | Marca servidor embebido |
| `DISABLE_HMR` | `vite.config.ts` | `true` desactiva HMR y file-watching |
| `GEMINI_API_KEY`, `APP_URL` | `.env.example` | Heredadas del proyecto AI Studio; **no las usa el ERP** |

### 5.2 Arranque standalone (servidor/web)

```bash
npm install
npm run build                # dist/ + dist-server/server.cjs
NODE_ENV=production PORT=3000 FS_HOST=0.0.0.0 node dist-server/server.cjs
# → "Contabilidad Grupo KAIA ERP server listening on http://0.0.0.0:3000"
```

### 5.3 Arranque Electron (macOS)

```
app.whenReady()
 ├─ userDataDir = app.getPath('userData')        (~/Library/Application Support/Contabilidad GroupKaia)
 ├─ dataDir     = userDataDir/MyFiles
 ├─ env: NODE_ENV=production, FS_DESKTOP_APP=true, FS_EMBEDDED_ELECTRON=true,
 │       FS_DATA_DIR=dataDir, FS_DIST_DIR=<app>/dist, FS_HOST=127.0.0.1,
 │       FS_SESSION_SECRET=leído/creado en session.secret (chmod 600)
 ├─ require(dist-server/server.cjs).startServer({ port: 0, host: '127.0.0.1', distDir })
 ├─ buildMacApplicationMenu()   (menú español con backup/restore SQLite)
 └─ createMainWindow(`http://127.0.0.1:${port}`)  (sandbox, contextIsolation, sin nodeIntegration)
```

### 5.4 Máquina de estados del cliente (`App.tsx`)

```
GET /api/bootstrap
 ├─ error          → pantalla «Error de conexión con servidor FacturaScripts» + Reintentar
 ├─ !installed     → <InstallerScreen>      (POST /api/install)
 ├─ installed && !token válido → <LoginScreen> (POST /api/login)
 ├─ token ok && !wizardDone   → <WizardScreen> (POST /api/wizard)
 └─ todo ok → Layout ERP con sección activa ('dashboard' por defecto)

401 en cualquier llamada → ApiAuthError → clearAuthToken() → LoginScreen
Reset "factory" desde Admin → limpia token, me=null, forceWizard=false, vuelve a Dashboard
```

### 5.5 `startServer()` (contrato exacto)

```ts
export interface StartServerOptions { port?: number; host?: string; distDir?: string; }
export interface RunningErpServer {
  server: http.Server; port: number; host: string;
  dbPath: string; dataDir: string;
  checkpointDb: () => void;          // PRAGMA wal_checkpoint(TRUNCATE)
  close: () => Promise<void>;        // checkpoint + db.close() + server.close()
}
export async function startServer(options?: StartServerOptions): Promise<RunningErpServer>
```

- El montaje de estáticos es **idempotente** (`staticMounted`): solo la primera llamada monta middlewares.
- Con `port: 0` devuelve el puerto real de `server.address()` (Electron lo usa para construir la URL).
- Al final de `server.ts` hay un auto-arranque cuando se ejecuta como script principal (standalone), no como módulo (Electron).

---

## 6. Modelo de datos completo

### 6.1 Configuración de la conexión (`src/server/db.ts`)

```ts
export const MY_FILES_DIR = process.env.FS_DATA_DIR
  ? path.resolve(process.env.FS_DATA_DIR)
  : path.resolve(process.cwd(), 'MyFiles');
if (!fs.existsSync(MY_FILES_DIR)) fs.mkdirSync(MY_FILES_DIR, { recursive: true });

export const DB_PATH = path.join(MY_FILES_DIR, 'facturascripts.sqlite');
export const db: DatabaseCompat = openSqliteDatabase(DB_PATH);

db.exec(`PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; …DDL…`);
```

**Adaptador dual (`sqliteCompat.ts`)** — interfaz común para ambos motores:

```ts
export interface DatabaseCompat {
  exec(sql: string): void;
  prepare(sql: string): { run(...p): RunResult; get(...p): unknown; all(...p): unknown[] };
  close(): void;
  readonly engineName: string;   // "SQLite nativo (node:sqlite)" | "SQLite local (WASM)"
}
function normalizeParam(v) {                        // se aplica en cada llamada
  if (v === undefined) return null;
  if (typeof v === 'bigint') return Number(v);
  if (typeof v === 'boolean') return v ? 1 : 0;
  return v;
}
```

Orden de resolución: 1) `process.getBuiltinModule('node:sqlite').DatabaseSync` (o `require('node:sqlite')`); 2) si falla, `require('node-sqlite3-wasm').Database`. En WASM cada `prepare()` hace `finalize()` en un `try/finally` tras cada operación (evita fugas de handles).

### 6.2 DDL literal de las 26 tablas

```sql
-- 1) Metadatos clave/valor (estado de instalación, wizard, datos de facturación)
CREATE TABLE IF NOT EXISTS fs_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- 2) Empresa emisora (una sola fila, idempresa = 1)
CREATE TABLE IF NOT EXISTS empresas (
  idempresa INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL, nombrecorto TEXT NOT NULL, cifnif TEXT NOT NULL,
  regimeniva TEXT NOT NULL DEFAULT 'General', codpais TEXT NOT NULL DEFAULT 'ESP',
  coddivisa TEXT NOT NULL DEFAULT 'EUR',
  direccion TEXT NOT NULL DEFAULT '', ciudad TEXT NOT NULL DEFAULT '',
  codpostal TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '',
  telefono TEXT NOT NULL DEFAULT ''
);

-- 3) Usuarios (hash scrypt «salt:hex»)
CREATE TABLE IF NOT EXISTS users (
  nick TEXT PRIMARY KEY, password_hash TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '', admin INTEGER NOT NULL DEFAULT 1,
  enabled INTEGER NOT NULL DEFAULT 1, idempresa INTEGER NOT NULL DEFAULT 1,
  lastactivity TEXT, two_factor_enabled INTEGER NOT NULL DEFAULT 0
);

-- 4) IPFilter: intentos fallidos y bloqueo
CREATE TABLE IF NOT EXISTS ip_filters (
  ip TEXT PRIMARY KEY, attempts INTEGER NOT NULL DEFAULT 0,
  blocked_until INTEGER NOT NULL DEFAULT 0        -- epoch en segundos
);

-- 5) Impuestos (IVA + recargo de equivalencia)
CREATE TABLE IF NOT EXISTS impuestos (
  codimpuesto TEXT PRIMARY KEY, descripcion TEXT NOT NULL,
  iva REAL NOT NULL, recargo REAL NOT NULL DEFAULT 0, tipo INTEGER NOT NULL DEFAULT 1
);

-- 6) Retenciones (IRPF)
CREATE TABLE IF NOT EXISTS retenciones (
  codretencion TEXT PRIMARY KEY, descripcion TEXT NOT NULL, porcentaje REAL NOT NULL
);

-- 7) Series documentales
CREATE TABLE IF NOT EXISTS series (
  codserie TEXT PRIMARY KEY, descripcion TEXT NOT NULL,
  tipo TEXT NOT NULL DEFAULT 'A',     -- 'A' normal | 'R' rectificativa
  siniva INTEGER NOT NULL DEFAULT 0
);

-- 8) Formas de pago con plazos
CREATE TABLE IF NOT EXISTS formaspago (
  codpago TEXT PRIMARY KEY, descripcion TEXT NOT NULL,
  plazos INTEGER NOT NULL DEFAULT 1,
  dias_vencimiento INTEGER NOT NULL DEFAULT 0,
  pagado_defecto INTEGER NOT NULL DEFAULT 0
);

-- 9) Tarifas de cliente
CREATE TABLE IF NOT EXISTS tarifas (
  codtarifa TEXT PRIMARY KEY, nombre TEXT NOT NULL,
  aplicar TEXT NOT NULL DEFAULT 'pvp',   -- 'pvp' | 'coste'
  valorx REAL NOT NULL DEFAULT 0,        -- % sobre coste o descuento sobre PVP
  valory REAL NOT NULL DEFAULT 0,        -- € fijos
  maxpvp INTEGER NOT NULL DEFAULT 1, mincoste INTEGER NOT NULL DEFAULT 1
);

-- 10) Clientes
CREATE TABLE IF NOT EXISTS clientes (
  codcliente TEXT PRIMARY KEY, nombre TEXT NOT NULL, cifnif TEXT NOT NULL,
  regimeniva TEXT NOT NULL DEFAULT 'General',
  codtarifa TEXT DEFAULT '', codpago TEXT NOT NULL DEFAULT 'CONT',
  riesgomax REAL NOT NULL DEFAULT 5000,
  email TEXT NOT NULL DEFAULT '', telefono TEXT NOT NULL DEFAULT '',
  ciudad TEXT NOT NULL DEFAULT '', debaja INTEGER NOT NULL DEFAULT 0
);

-- 11) Proveedores
CREATE TABLE IF NOT EXISTS proveedores (
  codproveedor TEXT PRIMARY KEY, nombre TEXT NOT NULL, cifnif TEXT NOT NULL,
  regimeniva TEXT NOT NULL DEFAULT 'General', codpago TEXT NOT NULL DEFAULT 'TRANS',
  email TEXT NOT NULL DEFAULT '', telefono TEXT NOT NULL DEFAULT '',
  ciudad TEXT NOT NULL DEFAULT ''
);

-- 12) Productos (stock y variante fiscal)
CREATE TABLE IF NOT EXISTS productos (
  idproducto INTEGER PRIMARY KEY AUTOINCREMENT,
  referencia TEXT UNIQUE NOT NULL, descripcion TEXT NOT NULL,
  tipo TEXT NOT NULL DEFAULT 'normal',      -- 'normal' | 'second-hand' | 'travel'
  codimpuesto TEXT NOT NULL DEFAULT 'IVA21',
  coste REAL NOT NULL DEFAULT 0, precio REAL NOT NULL DEFAULT 0,
  margen REAL NOT NULL DEFAULT 0,
  stockfis REAL NOT NULL DEFAULT 0, reservada REAL NOT NULL DEFAULT 0,
  disponible REAL NOT NULL DEFAULT 0,
  nostock INTEGER NOT NULL DEFAULT 0, bloqueado INTEGER NOT NULL DEFAULT 0
);

-- 13) Documentos comerciales (cabecera)
CREATE TABLE IF NOT EXISTS documentos (
  iddoc INTEGER PRIMARY KEY AUTOINCREMENT,
  modulo TEXT NOT NULL,        -- 'sales' | 'purchase'
  tipodoc TEXT NOT NULL,       -- 'Presupuesto' | 'Pedido' | 'Albaran' | 'Factura'
  codigo TEXT UNIQUE NOT NULL, -- p.ej. FAC2026A1, PRE2026A3, PRV2026A2
  numero INTEGER NOT NULL, codserie TEXT NOT NULL DEFAULT 'A',
  fecha TEXT NOT NULL, hora TEXT NOT NULL,
  codsujeto TEXT NOT NULL, nombre_sujeto TEXT NOT NULL,
  cifnif TEXT NOT NULL DEFAULT '', regimen_sujeto TEXT NOT NULL DEFAULT 'General',
  operacion TEXT NOT NULL DEFAULT 'NONE',   -- NONE|INTRA_COMMUNITY|INTRA_COMMUNITY_SERVICES|REVERSE_CHARGE|EXPORT|IMPORT
  codpago TEXT NOT NULL DEFAULT 'CONT',
  dtopor1 REAL NOT NULL DEFAULT 0, dtopor2 REAL NOT NULL DEFAULT 0,
  tax_method TEXT NOT NULL DEFAULT 'classic',  -- 'classic' | 'price-adjusted'
  netosindto REAL NOT NULL DEFAULT 0, neto REAL NOT NULL DEFAULT 0,
  totaliva REAL NOT NULL DEFAULT 0, totalrecargo REAL NOT NULL DEFAULT 0,
  totalirpf REAL NOT NULL DEFAULT 0, totalsuplidos REAL NOT NULL DEFAULT 0,
  totalcoste REAL NOT NULL DEFAULT 0, totalbeneficio REAL NOT NULL DEFAULT 0,
  total REAL NOT NULL DEFAULT 0,
  editable INTEGER NOT NULL DEFAULT 1, pagada INTEGER NOT NULL DEFAULT 0,
  idfactura_rectificada INTEGER, observaciones TEXT NOT NULL DEFAULT '',
  idasiento INTEGER, codcliente_relacionado TEXT NOT NULL DEFAULT ''
);

-- 14) Líneas de documentos
CREATE TABLE IF NOT EXISTS lineas_documentos (
  idlinea INTEGER PRIMARY KEY AUTOINCREMENT,
  iddoc INTEGER NOT NULL REFERENCES documentos(iddoc) ON DELETE CASCADE,
  orden INTEGER NOT NULL DEFAULT 1, referencia TEXT NOT NULL,
  descripcion TEXT NOT NULL, cantidad REAL NOT NULL,
  pvpunitario REAL NOT NULL, coste REAL NOT NULL DEFAULT 0,
  dtopor REAL NOT NULL DEFAULT 0, dtopor2 REAL NOT NULL DEFAULT 0,
  iva REAL NOT NULL DEFAULT 21, recargo REAL NOT NULL DEFAULT 0,
  irpf REAL NOT NULL DEFAULT 0, suplido INTEGER NOT NULL DEFAULT 0,
  product_type TEXT NOT NULL DEFAULT 'normal',
  pvpsindto REAL NOT NULL DEFAULT 0, pvptotal REAL NOT NULL DEFAULT 0
);

-- 15) Recibos (cobros/pagos generados por plazos)
CREATE TABLE IF NOT EXISTS recibos (
  idrecibo INTEGER PRIMARY KEY AUTOINCREMENT,
  modulo TEXT NOT NULL, iddoc INTEGER NOT NULL REFERENCES documentos(iddoc) ON DELETE CASCADE,
  codigo_doc TEXT NOT NULL, numero INTEGER NOT NULL,
  codsujeto TEXT NOT NULL, nombre_sujeto TEXT NOT NULL,
  importe REAL NOT NULL, fecha TEXT NOT NULL, vencimiento TEXT NOT NULL,
  pagado INTEGER NOT NULL DEFAULT 0, fechapago TEXT,
  codpago TEXT NOT NULL DEFAULT 'CONT'
);

-- 16) Subcuentas PGC con saldos agregados
CREATE TABLE IF NOT EXISTS subcuentas (
  codsubcuenta TEXT PRIMARY KEY, descripcion TEXT NOT NULL,
  debe REAL NOT NULL DEFAULT 0, haber REAL NOT NULL DEFAULT 0, saldo REAL NOT NULL DEFAULT 0
);

-- 17) Asientos
CREATE TABLE IF NOT EXISTS asientos (
  idasiento INTEGER PRIMARY KEY AUTOINCREMENT, numero INTEGER NOT NULL,
  fecha TEXT NOT NULL, concepto TEXT NOT NULL, importe REAL NOT NULL DEFAULT 0,
  editable INTEGER NOT NULL DEFAULT 1, doc_codigo TEXT DEFAULT ''
);

-- 18) Partidas (líneas del asiento)
CREATE TABLE IF NOT EXISTS partidas (
  idpartida INTEGER PRIMARY KEY AUTOINCREMENT,
  idasiento INTEGER NOT NULL REFERENCES asientos(idasiento) ON DELETE CASCADE,
  codsubcuenta TEXT NOT NULL, concepto TEXT NOT NULL,
  debe REAL NOT NULL DEFAULT 0, haber REAL NOT NULL DEFAULT 0
);

-- 19) Trabajos Cron del Core
CREATE TABLE IF NOT EXISTS cron_jobs (
  jobname TEXT PRIMARY KEY, pluginname TEXT NOT NULL DEFAULT 'Core',
  every_seconds INTEGER NOT NULL DEFAULT 3600, last_run TEXT,
  enabled INTEGER NOT NULL DEFAULT 1, run_count INTEGER NOT NULL DEFAULT 0
);

-- 20) Cola WorkQueue
CREATE TABLE IF NOT EXISTS work_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, value TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, processed_at TEXT
);

-- 21) MiniLog de auditoría
CREATE TABLE IF NOT EXISTS log_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT, channel TEXT NOT NULL, level TEXT NOT NULL,
  message TEXT NOT NULL, context TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
);

-- 22) API Keys para API v3
CREATE TABLE IF NOT EXISTS api_keys (
  id INTEGER PRIMARY KEY AUTOINCREMENT, apikey TEXT UNIQUE NOT NULL,
  description TEXT NOT NULL, nick TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL
);

-- 23) Dominios y Hosting (suscripciones por cliente)
CREATE TABLE IF NOT EXISTS dominios_hosting (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  codcliente TEXT NOT NULL, nombre_cliente TEXT NOT NULL,
  tipo TEXT NOT NULL DEFAULT 'Pack',        -- 'Dominio' | 'Hosting' | 'Pack'
  dominio TEXT NOT NULL, proveedor TEXT NOT NULL,
  codproveedor TEXT NOT NULL DEFAULT '', plan_servicio TEXT NOT NULL DEFAULT '',
  fecha_compra TEXT NOT NULL, fecha_renovacion TEXT NOT NULL,
  coste_compra REAL NOT NULL DEFAULT 0, precio_cliente REAL NOT NULL DEFAULT 0,
  periodicidad TEXT NOT NULL DEFAULT 'Anual',  -- 'Mensual' | 'Anual' | 'Bienal'
  titularidad TEXT NOT NULL DEFAULT 'Cliente', -- 'Cliente' | 'Agencia'
  autorenovar INTEGER NOT NULL DEFAULT 1,
  estado TEXT NOT NULL DEFAULT 'Activo',    -- 'Activo'|'Por renovar'|'Suspendido'|'Transferido'
  notas_tecnicas TEXT NOT NULL DEFAULT '',
  codigo_factura_compra TEXT NOT NULL DEFAULT '',
  codigo_factura_venta TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

-- 24) Plan de mantenimiento por cliente (bolsa de horas)
CREATE TABLE IF NOT EXISTS clientes_mantenimiento (
  codcliente TEXT PRIMARY KEY, activo INTEGER NOT NULL DEFAULT 1,
  horas_incluidas REAL NOT NULL DEFAULT 2, tarifa_hora_extra REAL NOT NULL DEFAULT 50,
  cuota_mensual REAL NOT NULL DEFAULT 0, notas_plan TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL
);

-- 25) Incidencias de mantenimiento
CREATE TABLE IF NOT EXISTS incidencias_mantenimiento (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  codigo TEXT UNIQUE NOT NULL, codcliente TEXT NOT NULL, nombre_cliente TEXT NOT NULL,
  fecha TEXT NOT NULL, hora_inicio TEXT NOT NULL DEFAULT '',
  duracion_horas REAL NOT NULL,
  canal TEXT NOT NULL DEFAULT 'Teléfono',       -- Teléfono|Email|WhatsApp|Remoto|Presencial
  categoria TEXT NOT NULL DEFAULT 'Soporte técnico',
  titulo TEXT NOT NULL, descripcion TEXT NOT NULL DEFAULT '',
  tecnico TEXT NOT NULL DEFAULT 'admin',
  estado TEXT NOT NULL DEFAULT 'Resuelta',      -- Resuelta|En seguimiento|Pendiente
  facturable INTEGER NOT NULL DEFAULT 1, visible_cliente INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);

-- 26) Informes mensuales de mantenimiento (uno por cliente y mes)
CREATE TABLE IF NOT EXISTS informes_mantenimiento (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  codcliente TEXT NOT NULL, mes TEXT NOT NULL,          -- 'YYYY-MM'
  horas_incluidas REAL NOT NULL DEFAULT 0, horas_computables REAL NOT NULL DEFAULT 0,
  horas_excedidas REAL NOT NULL DEFAULT 0, importe_exceso REAL NOT NULL DEFAULT 0,
  estado_envio TEXT NOT NULL DEFAULT 'Borrador',        -- 'Borrador' | 'Enviado'
  fecha_envio TEXT NOT NULL DEFAULT '', codigo_factura_exceso TEXT NOT NULL DEFAULT '',
  observaciones_cierre TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL,
  UNIQUE(codcliente, mes)
);
```

### 6.3 Relaciones lógicas (sin FK declaradas salvo líneas/recibos/partidas)

```
empresas(1) ── users(N, idempresa)
clientes(codcliente) ─┬─ documentos(codsujeto)            [ventas]
                      ├─ documentos(codcliente_relacionado) [compras imputadas al cliente]
                      ├─ recibos(codsujeto)
                      ├─ dominios_hosting(codcliente)
                      ├─ clientes_mantenimiento(codcliente) 1:1
                      ├─ incidencias_mantenimiento(codcliente)
                      └─ informes_mantenimiento(codcliente, mes) 1:1
proveedores(codproveedor) ─── documentos(codsujeto)       [compras]
                            └── dominios_hosting(codproveedor)
documentos(iddoc) ─┬─ lineas_documentos(iddoc)   ON DELETE CASCADE
                   ├─ recibos(iddoc)             ON DELETE CASCADE
                   └─ asientos(idasiento)        referencia débil (columna idasiento)
asientos(idasiento) ── partidas(idasiento)       ON DELETE CASCADE
subcuentas(codsubcuenta) ← agregado de partidas (recalculado por SQL tras cada asiento)
```

**Convención de códigos:** `clientes.codcliente` = `CLI####`; `proveedores.codproveedor` = `PRV####`; auto-generación al alta: `CLI` + últimos 4 dígitos de `Date.now()`; `productos.referencia` en MAYÚSCULAS.

---

## 7. Datos semilla (seed) exactos

Función `seedCoreDefaults()` invocada **solo** desde `POST /api/install`. Todo dentro de una transacción `BEGIN … COMMIT`.

### 7.1 Empresa y usuario admin

```ts
empresas (idempresa=1):
  nombre = companyName (del formulario),
  nombrecorto = companyName.slice(0, 18),
  cifnif = companyCif (mayúsculas), regimeniva = companyRegimen,
  codpais = companyCountry ('ESP'), coddivisa = 'EUR',
  direccion = 'Calle Gran Vía, 42', ciudad = 'Madrid', codpostal = '28013',
  email = adminEmail || 'facturacion@empresa.es', telefono = '910000000'

users:
  nick = adminNick ('admin'), password_hash = scrypt(adminPassword),
  email = adminEmail || 'admin@empresa.es', admin=1, enabled=1,
  idempresa=1, lastactivity=ISO now, two_factor_enabled=0
```

Además se persisten en `fs_meta`: `installed='true'`, `tax_method` (`classic`|`price-adjusted`), `wizard_done='false'`, y opcionalmente `telemetry_optin`.

### 7.2 Catálogos base

| Tabla | Filas seed |
|---|---|
| `impuestos` | `IVA21` «IVA 21% General» 21 / 5.2 · `IVA10` «IVA 10% Reducido» 10 / 1.4 · `IVA4` «IVA 4% Superreducido» 4 / 0.5 · `IVA0` «IVA 0% Exento» 0 / 0 |
| `retenciones` | `IRPF15` 15 % · `IRPF7` 7 % · `IRPF19` 19 % |
| `series` | `A` «Serie A · Facturación General» tipo A · `R` «Serie R · Facturas Rectificativas» tipo R |
| `formaspago` | `CONT` Contado (1 plazo, 0 días, pagado por defecto=1) · `TRANS` Transferencia 30 días (1, 30, 0) · `GIRO3` Giro 3 plazos 30/60/90 (3, 30, 0) |
| `tarifas` | `VIP10` «Clientes Preferentes (-10%)» aplicar=pvp, valorx=10, maxpvp=1, mincoste=1 · `MARGEN25` «Mayorista Coste +25%» aplicar=coste, valorx=25, maxpvp=0, mincoste=1 |
| `subcuentas` | `4300000000` Clientes · `4000000000` Proveedores · `7000000000` Ventas de mercaderías y servicios · `6000000000` Compras y aprovisionamientos · `4770000021` H.P. IVA repercutido · `4720000021` H.P. IVA soportado · `4751000000` H.P. acreedora por retenciones IRPF · `5720000000` Bancos e instituciones de crédito (todas a 0) |
| `cron_jobs` | `clean-logs` 86400 s · `update-stock-available` 3600 s · `check-overdue-receipts` 21600 s · `work-queue-dispatch` 300 s (todos `enabled=1`, `run_count=0`) |

### 7.3 Datos de demostración (si `loadDemoData !== false`)

**Clientes**

| Código | Nombre | CIF/NIF | Régimen | Tarifa | Pago | Riesgo máx. | Email | Tel. | Ciudad |
|---|---|---|---|---|---|---|---|---|---|
| CLI0001 | Estudio Arquitectura Norte S.L. | B87654321 | General | — | TRANS | 12000 | cuentas@estudiorte.es | 915442211 | Madrid |
| CLI0002 | Comercial Levante Minorista | 12345678Z | Recargo | VIP10 | CONT | 4000 | compras@levante.es | 963221100 | Valencia |
| CLI0003 | Nordic Cloud GmbH (UE) | DE298374651 | General | — | TRANS | 15000 | ap@nordiccloud.de | +493022110 | Berlín |

**Proveedores:** `PRV0001` Mayorista Hardware Ibérica S.A. (A28123456, Madrid) · `PRV0002` Hetzner Cloud Infrastructure UE (DE812871812, Núremberg).

**Productos**

| Referencia | Descripción | Tipo | Coste | PVP | Margen | Stock físico / reservado |
|---|---|---|---|---|---|---|
| SRV-IMPLANT | Implantación ERP y migración contable | normal | 420 | 950 | 126,19 | sin stock (nostock=1) |
| TPV-TERM | Terminal TPV táctil 15" aluminio | normal | 310 | 540 | 74,19 | 18 / 3 (disponible 15) |
| IMP-TERMICA | Impresora térmica tickets 80 mm USB/LAN | normal | 68 | 125 | 83,82 | 34 / 4 (disponible 30) |
| REBU-PORTATIL | Workstation reacondicionada (REBU 2ª mano) | second-hand | 620 | 890 | 43,55 | 5 / 0 |

**Documentos demo (fechados «hoy» al instalar):**

| Código | Tipo | Cliente/Prov. | Contenido | Total |
|---|---|---|---|---|
| FAC2026A1 | Factura venta | CLI0001 | SRV-IMPLANT 1×950 + TPV-TERM 1×540, IVA 21 % | **1.802,90 €** (neto 1.490,00 + IVA 312,90), recibo TRANS pagado |
| FAC2026A2 | Factura venta | CLI0002 | TPV-TERM 2×540 dto 5 % + IMP-TERMICA 2×125 dto 11,46 %, IVA 21 % + recargo 5,2 % | **1.574,16 €**, 3 recibos GIRO3 (524,72 / 524,72 / 524,71), solo el primero pagado |
| PRV2026A1 | Factura compra | PRV0002 | Servicios cloud UE (AIB) 960 € | 960,00 € con IVA autorrepercutido |
| ALB2026A1 (demo) | Albarán | CLI0001 | línea SRV-IMPLANT | editable, alimenta el riesgo del cliente |

**Asientos demo:** nº1 (FAC2026A1: 430 D 1.802,90 / 700 H 1.490,00 / 477 H 312,90), nº2 (FAC2026A2 con IVA+RE 326,81), nº3 (compra AIB 960 con IVA soportado/repercutido autorrepercutido).

**Dominios demo:** `estudiorte.es` (Pack, Hetzner+DonDominio, coste 48,50 / PVP 145, anual, renovación +1 año) para CLI0001; `levantecomercial.com` (Dominio, DonDominio) para CLI0002.

**Mantenimiento demo:** 6 incidencias repartidas entre clientes, con horas, canales (`Teléfono`, `Email`, `Remoto`…), categorías y estados variados; al menos una con `facturable=0` (cortesía) y una `visible_cliente=0`.

> **Regla:** `loadDemoData=false` crea solo catálogos + empresa + admin (BD «limpia» para producción real).

---

## 8. Motor de cálculo fiscal y contable

> Todo vive en `src/utils/facturascriptsMath.ts` y es **lógica pura** (sin BD, sin HTTP). Las 25 pruebas unitarias blindan estas fórmulas.

### 8.1 Utilidades base

```ts
export function fsRound(value: number, decimals = 2): number {
  const factor = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON * Math.sign(value)) * factor) / factor;
}
// Descuento combinado a nivel documento (equivalente BusinessDocument.php:305-313):
export function getEUDiscount(dtopor1: number, dtopor2: number): number {
  return ((100 - dtopor1) / 100) * ((100 - dtopor2) / 100);
}
```

### 8.2 `calculateDocument(doc)` — el corazón del sistema

**Entrada `CalcDocumentInput`:**
```ts
{
  kind: 'sales' | 'purchase';
  isSpanishCompany: boolean;                  // empresas.codpais === 'ESP'
  companyRegimen: RegimenIVA;
  subjectRegimen: RegimenIVA;
  operacion: 'NONE' | 'INTRA_COMMUNITY' | 'INTRA_COMMUNITY_SERVICES' | 'REVERSE_CHARGE' | 'EXPORT' | 'IMPORT';
  serieTipo: 'A' | 'R';
  dtopor1: number; dtopor2: number;           // descuentos globales %
  tasaconv: number;                           // 1 = EUR
  taxMethod: 'classic' | 'price-adjusted';
  decimals?: number;                          // por defecto 2
  lines: CalcLineInput[];                     // { id, referencia, cantidad, pvpunitario, coste, dtopor, dtopor2,
}                                             //   iva, recargo, irpf, suplido, productType, fixedTax?, excepcioniva? }
```

**Algoritmo por línea (orden exacto):**

1. `pvpsindto = cantidad × pvpunitario`
2. `pvptotal = pvpsindto × (100−dtopor)/100 × (100−dtopor2)/100`
3. **IVA efectivo** si la empresa es española:
   - Exención destino `E3`/`E4` → IVA 0 y recargo 0.
   - `INTRA_COMMUNITY`, `INTRA_COMMUNITY_SERVICES`, `REVERSE_CHARGE`:
     - en **ventas** → IVA 0, recargo 0 (y en compras se conserva el IVA de línea pero recargo 0, para contabilidad);
   - `EXPORT` en ventas → 0; `IMPORT` en compras → 0;
   - Sujeto «Oro» → 0;
   - Compra con sujeto «Agrario» → recargo 0;
   - Compra REBU (empresa `BienesUsados` + línea `second-hand`) → 0;
   - Recargo de equivalencia solo aplica si venta con sujeto `Recargo`, o compra con empresa `Recargo`/sujeto `Recargo`; si no, recargo 0.
4. `lineCoste = cantidad × coste` → suma a `totalcoste`.
5. `pvpTotal = pvptotal × euDiscount` (descuentos de cabecera).
6. Si `pvptotal === 0` → línea ignorada en impuestos.
7. Si `suplido` → suma a `totalsuplidos` y **no** devenga IVA/IRPF.
8. IRPF → `lineIrpf = pvpTotal × irpf/100`, acumulado en bucket por porcentaje.
9. **REBU (venta 2ª mano) y agencia de viajes (solo ventas, empresa `BienesUsados`/`AgenciaViajes` con `productType` correspondiente):**
   - el **coste** va al bucket IVA 0;
   - el **margen** (`pvpTotal − lineCoste`) va al bucket del IVA de la línea y tributa: `IVA = margen × iva/100`.
10. Resto: `neto` y `netosindto` al bucket `(iva|recargo)`; IVA final según método:
    - `classic`: `IVA = pvpTotal × iva/100` (o `cantidad × iva` si `fixedTax`).
    - `price-adjusted`: se recalcula `pvpIva = round(pvpunitario × (100+iva)/100)` y `IVA = round(pvpTotalConIva) − round(pvpTotal)`.
    - Recargo: mismo patrón sobre `effectiveRecargo`.

**Post-proceso de cabecera:**

11. En **compras** intracomunitarias/reverse, tras acumular: `totaliva = 0` y `totalrecargo = 0` en todos los buckets (autoliquidación).
12. **Redondeo por bucket** (`ivaBuckets`) y suma a `neto`, `netosindto`, `totaliva`, `totalrecargo`.
13. **Redondeo de retenciones**: se agrupan por tipo, se redondea cada uno y **la diferencia de céntimos se ajusta en el bucket de mayor importe absoluto** (evita descuadres de 1 céntimo).
14. Totales:
```
totalbeneficio = round(neto − totalcoste)
total          = round(neto + totalsuplidos + totaliva + totalrecargo − totalirpf)
totaleuros     = tasaconv ≠ 0 ? round(total / tasaconv, 5) : 0
```
15. Devuelve además `euDiscount`, `lines[]` (con `docNeto`, `effectiveIva`, `effectiveRecargo`), `ivaBuckets[]`, `retentionBuckets[]`, `irpfMax`.

### 8.3 Tarifas de cliente — `calculateTarifa()`

```
si aplicar = 'coste':  raw = coste + coste×valorx/100 + valory
si aplicar = 'pvp':    raw = precio − precio×valorx/100 − valory
si maxpvp  && final > precio  → final = precio   (clampedBy='maxpvp')
si mincoste&& final < coste   → final = coste    (clampedBy='mincoste')
→ { rawPrice(5 dec), finalPrice(5 dec), clampedBy }
```

### 8.4 Variantes de producto — `calculateVariante()`

```
savedPrecio = margen > 0 ? round(coste × (100+margen)/100, 5) : precio
priceWithTax:
  second-hand → round(savedPrecio + (savedPrecio − coste) × iva/100, 5)   // IVA solo sobre el margen
  normal      → round(savedPrecio × (100+iva)/100, 5)
```

### 8.5 Stock — `calculateStockDisponible()`

```
disponible = max(0, round(stockfis − reservada, 4))
```

### 8.6 Recibos — `generateReceipts(total, plazos, 2)`

```
n = clamp(plazos, 1..100)
si total ≤ 0 → []
parcial = round(total / n, 2)
bucle: mientras restante > 0 (guarda 105 iteraciones):
   importe = restante > 1.5 × parcial ? parcial : restante
   push(round(importe)); restante = round(restante − importe)
→ la suma de recibos coincide EXACTAMENTE con el total (el último absorbe los céntimos)
```

### 8.7 Riesgo vivo del cliente — `computeClientLiveRisk(codcliente)`

```
invoicesRisk     = Σ total facturas venta pagada=0
paidRecOnUnpaid  = Σ importe de recibos pagados de facturas aún impagadas
albRisk          = Σ total albaranes editables
pedRisk          = Σ total pedidos editables
invoicesRiskFinal= invoicesRisk === 0 ? 0 : round(invoicesRisk − paidRecOnUnpaid)
totalRisk        = round(invoicesRiskFinal + albRisk + pedRisk)
```

### 8.8 Validadores españoles

| Validador | Regla |
|---|---|
| `validateSpainDniNie` | 8 dígitos + letra `"TRWAGMYFPDXBNJZSQVHLCKE"[n mod 23]`; NIE X/Y/Z → prefijo 0/1/2 |
| `validateSpainCif` | 9 posiciones; sumA = dígitos en posición 3/5/7; sumB = suma de dígitos de (pos 2/4/6/8 ×2); dc = (10 − (sumA+sumB) mod 10) mod 10; control válido si es el dígito **o** la letra `"JABCDEFGHI"[dc]`; prefijos válidos A B C D E F G H J N P Q R S U V W |
| `validateIban` | normaliza, mueve 4 primeros al final, letras→números (A=10…), mod 97 acumulado === 1 |

### 8.9 Dominios y hosting

```
margenEuro = round(precio_cliente − coste_compra)
margenPct  = precio > 0 ? round(margenEuro/precio × 100, 1) : 0
daysUntilRenewal = round((fecha_renovacion − hoy) / 86400000)
renewalStatus: días<0 → 'Vencido' | ≤30 → 'Proximo' | resto → 'Al dia'
renovación siguiente: Mensual +1 mes · Anual +1 año · Bienal +2 años (UTC)
márgenes: markup% = (precio−coste)/coste×100 · precio = coste + margen€ · precio = coste×(1+pct/100)
```

**Catálogo comercial KAIA (seed vía `POST /api/kaia/seed-catalog`):**

| Código | Servicio | Precio |
|---|---|---|
| WEB-LANDING | Web Simple (Landing), 5–7 días | 390 € |
| WEB-REDISENO | Rediseño / Actualización, 1–2 semanas | 400 € |
| WEB-CORP | Web Corporativa Completa, 2–3 semanas | 750 € |
| WEB-MANT | Mantenimiento Mensual (recurrente) | 39 €/mes |
| EXT-PAG / EXT-IDIOMA / EXT-RESERVAS / EXT-CATALOGO / EXT-SEOLOCAL | Extras modulares | 80 / 150 / 120 / 180 / 120 € |

### 8.10 Bolsas de horas de mantenimiento — `calculateMonthlyMaintenanceSummary()`

```
incidencias del mes = fecha === 'YYYY-MM' o empieza por 'YYYY-MM-'
horasComputables = Σ duración de incidencias facturables
horasCortesia    = Σ duración de incidencias no facturables
horasIncluidas   = plan.activo ? plan.horas_incluidas : 0
horasDentroPlan  = min(computables, incluidas)
horasRestantes   = max(0, incluidas − computables)
horasExcedidas   = max(0, computables − incluidas)
porcentajeConsumo= incluidas>0 ? round(computables/incluidas×100, 1) : (computables>0 ? 100 : 0)
importeExceso    = round(horasExcedidas × tarifa_hora_extra)
importeTotalSug  = round(cuota_mensual + importeExceso)
estadoBolsa: 'Excedida' si excedidas>0 (o sin plan con horas>0) | 'Cerca del límite' si ≥80 %
             | 'Disponible' si queda margen | 'Sin bolsa' si incluidas = 0
```

### 8.11 Asientos automáticos PGC (`createAccountingEntryForInvoice`)

**Venta (factura):**

| Cuenta | Concepto | Debe | Haber |
|---|---|---|---|
| 4300000000 Clientes | nombre del cliente | **total** | — |
| 7000000000 Ventas | «Ventas CODIGO» | — | neto + suplidos |
| 4770000021 IVA repercutido | «IVA repercutido CODIGO» | — | totaliva + totalrecargo |
| 4751000000 IRPF | «Retención IRPF CODIGO» | totalirpf | — |

**Compra (factura):**

| Cuenta | Concepto | Debe | Haber |
|---|---|---|---|
| 6000000000 Compras | «Compras CODIGO» | neto + suplidos | — |
| 4720000021 IVA soportado | «IVA soportado CODIGO» | totaliva | — |
| 472 / 477 (autorrepercusión) | «IVA soportado/repercutido autorepercutido» | auto = Σ bucket×(iva/100) | auto |
| 4751000000 IRPF | retención de compra | — | totalirpf |
| 4000000000 Proveedores | nombre proveedor | — | **total** |

**Cobro de recibo de venta:** 5720000000 Bancos D importe / 4300000000 Clientes H importe.
**Pago de recibo de compra:** 4000000000 Proveedores D importe / 5720000000 Bancos H importe.

Tras insertar partidas se recalcula SIEMPRE:
```sql
UPDATE subcuentas SET
  debe  = COALESCE((SELECT SUM(debe)  FROM partidas WHERE partidas.codsubcuenta = subcuentas.codsubcuenta), 0),
  haber = COALESCE((SELECT SUM(haber) FROM partidas WHERE partidas.codsubcuenta = subcuentas.codsubcuenta), 0),
  saldo = COALESCE((SELECT SUM(debe)-SUM(haber) FROM partidas WHERE partidas.codsubcuenta = subcuentas.codsubcuenta), 0);
```

---

## 9. Flujos de negocio punto a punto

### 9.1 Creación de un documento — `createDocumentTransaction(payload)`

**Validaciones previas (lanza `Error` → HTTP 400):**
1. `modulo ∈ {sales, purchase}`; `tipodoc ∈ {Presupuesto, Pedido, Albaran, Factura}`.
2. En Compras **solo** se admite `Factura`.
3. `codserie ∈ {A, R}`; al menos 1 línea.
4. El sujeto (cliente/proveedor) debe existir.
5. Si `modulo=purchase` y `codclienteRelacionado` → el cliente debe existir.

**Transacción (`BEGIN … COMMIT`), orden exacto:**

1. Leer empresa (`getCompanyRow`) y `tax_method` de `fs_meta`.
2. Leer forma de pago (`plazos`, `dias_vencimiento`, `pagado_defecto`).
3. Construir `CalcLineInput[]` y llamar a `calculateDocument()`.
4. Calcular `numero = MAX(numero)+1` para `(modulo, tipodoc, codserie)` y código:
   `codigo = PREFIX + AAAA + serie + numero`.
   **Prefijos:** ventas `PRE` `PED` `ALB` `FAC`; compras `PPR` `PDP` `ALP` `PRV`.
5. Si es **Factura** → crear asiento PGC (§8.11) y guardar `idasiento`.
6. `INSERT documentos` con todos los totales del motor, `editable = (tipodoc === 'Factura' ? 0 : 1)`, `pagada = pagado_defecto` si es factura.
7. `INSERT lineas_documentos` (orden, importes, `pvpsindto`, `pvptotal` redondeados).
8. **Movimiento de stock** si el producto tiene `nostock=0`:
   - venta Pedido → `reservada += cantidad`;
   - venta Albarán/Factura → `stockfis −= cantidad`;
   - compra Albarán/Factura → `stockfis += cantidad`;
   - `disponible = calculateStockDisponible(fis, reservada)`.
9. Si es Factura con `total > 0` → generar recibos con `generateReceipts(total, plazos)`:
   - `vencimiento = fecha + dias_vencimiento × (idx+1) días`;
   - `pagado = pagado_defecto`; `fechapago = fecha` si pagado.
10. `addLog('audit', 'notice', 'Documento CODIGO (TIPO) creado por TOTAL €')`.
11. `enqueueWorkEvent('document.created', JSON{ codigo, tipodoc, total })`.
12. `COMMIT` → `{ iddoc, codigo, total, receiptsCreated }`. Ante cualquier error: `ROLLBACK` + throw.

### 9.2 «Stitch» (conversión al siguiente paso del ciclo)

`POST /api/documents/:id/stitch { targetTipo }`
1. Copia cabecera (sujeto, serie, operación, pago, descuentos, cliente relacionado) y **todas** las líneas del origen.
2. Crea el nuevo documento con `createDocumentTransaction` (mismo flujo que §9.1, con sus efectos de stock/recibos/asientos).
3. Marca el origen `editable = 0`.
4. Log `DocumentStitcher: ORIGEN convertido en DESTINO`.

### 9.3 Factura rectificativa (serie R)

`POST /api/documents/:id/rectify { motivo }`
- Solo facturas. Crea **Factura, serie R**, con las mismas líneas pero `cantidad = −|cantidad|`, `idfactura_rectificada = iddoc` y observación «Factura rectificativa de ORIGEN. motivo». Totales negativos vía el mismo motor.

### 9.4 Cobro/pago de recibos — `POST /api/receipts/:id/toggle-pay`

1. Invierte `pagado` y fija/limpia `fechapago`.
2. Recalcula `documentos.pagada = 1` cuando **todos** los recibos del documento están pagados.
3. Si pasa a **pagado** → asiento de cobro/pago (§8.11) + recálculo de subcuentas.
4. Log `audit`. Todo en transacción.

### 9.5 Dominios/Hosting

**Alta** (`POST /api/domains-hosting`):
- Valida cliente existente; normaliza tipo (`Dominio|Hosting|Pack`), periodicidad (`Mensual|Anual|Bienal`), estado (`Activo|Por renovar|Suspendido|Transferido`).
- `fecha_renovacion` = la enviada o `computeNextRenewalDate(fecha_compra, periodicidad)`.
- Opcionales al crear: **generar factura de venta** (`generarFacturaVenta && precio>0`, línea `DOM-REG|HOST-EU|DOM-HOST`, IVA 21 %) y/o **factura de compra** (`generarFacturaCompra && coste>0`, línea `DOM-COST|HOST-COST`, con `codclienteRelacionado`).
- Guarda los códigos resultantes en `codigo_factura_venta/compra`.

**Renovar** (`POST /:id/renew`): +1 mes / +1 año / +2 años y estado `Activo`.
**Facturar después** (`POST /:id/invoice { kind: 'sales'|'purchase', codproveedor? }`): ídem 1-clic, escribe el código de factura.
**Eliminar** (`DELETE /:id`) con log.
**Listado** (`GET /api/domains-hosting?codcliente=`): enriquece cada fila con `margenEuro`, `margenPct`, `daysUntilRenewal`, `renewalStatus` y devuelve `totals { activeCount, totalCost, totalClientPrice, totalMargin, dueSoonCount }`.

### 9.6 Mantenimiento por horas

- **Plan** (`PUT /api/maintenance/plans/:codcliente`): `activo`, `horas_incluidas`, `tarifa_hora_extra`, `cuota_mensual`, `notas_plan` (upsert con `updated_at`).
- **Incidencia** (`POST /api/maintenance/incidents`): alta o edición por `id`; valida canal/categoría/estado contra listas permitidas; genera `codigo` único tipo `INC-AAAA-NNNN` (secuencia de 4 dígitos por año, con reintento si colisiona); guarda `created_at/updated_at` y log.
- **Vista mensual** (`GET /api/maintenance/overview?month=YYYY-MM[&codcliente=]`): une clientes + planes + incidencias + informes y devuelve por cliente `{ plan, summary, report }` + totales del mes.
- **Informe PDF** → §12.2. **Marcar enviado** (`/reports/mark-sent`) → upsert en `informes_mantenimiento` (estado `Borrador|Enviado`, `fecha_envio`, observaciones).
- **Facturar exceso** (`/reports/bill-excess { codcliente, mes, includeMonthlyFee }`): líneas `WEB-MANT` (cuota) y/o `HORAS-EXTRA` (cantidad = horas excedidas × tarifa), **crea factura real** y guarda `codigo_factura_exceso`.

### 9.7 Cron + WorkQueue — `POST /api/cron/run`

- Autorización: `X-Cron-Token` = `FS_CRON_TOKEN` **o** Bearer de sesión válida.
- Efecto: `UPDATE cron_jobs SET last_run=now, run_count=run_count+1 WHERE enabled=1`; marca `work_events` pendientes como `done=1, processed_at=now`; log en canal `cron`. Responde `{ ok, executedAt, processedEvents }`.

### 9.8 Borrado de datos — `POST /api/admin/reset-data`

- Requiere `admin` **y** `confirmText === 'BORRAR TODO'` (exacto, comparado en mayúsculas).
- **Modo `operational`:** vacía líneas, recibos, documentos, partidas, asientos, dominios, incidencias, informes, planes, clientes, proveedores, productos, tarifas, work_events, log_messages; pone a 0 los saldos de subcuentas y `run_count`; resetea `sqlite_sequence` de las tablas operativas. Conserva configuración.
- **Modo `factory`:** además borra subcuentas, impuestos, retenciones, series, formaspagos, cron, api_keys, ip_filters, users, empresas, fs_meta y **toda** `sqlite_sequence` → el ERP vuelve al instalador.
- Devuelve `deletedCounts` por tabla y `executedAt`; todo en transacción con `ROLLBACK` en error.

### 9.9 Backup

- **`GET /api/admin/backup`** → JSON completo (empresa, clientes, proveedores, productos, documentos, líneas, recibos, asientos, partidas, dominios, planes, incidencias, informes) con `exportedAt` y `coreVersion:'2026.72'`.
- **Electron:** menú «Archivo → Exportar/Restaurar base SQLite» → checkpoint WAL + copia del `.sqlite` con `dialog`, respaldo automático antes de restaurar y reinicio de la app.

---

## 10. Contrato completo de la API

> **Convenciones:** JSON en `Content-Type: application/json`. Todas las rutas marcadas 🔒 requieren cabecera `Authorization: Bearer <token>`. Error estándar: `{ "error": "mensaje en español" }` con 4xx/5xx. Los importes son números redondeados a 2 decimales.

### 10.1 Instalación, sesión y bootstrap

| Método | Ruta | Auth | Cuerpo / Query | Respuesta |
|---|---|---|---|---|
| GET | `/api/bootstrap` | — | — | `{ installed, wizardDone, dinamicDeployed, taxMethod, envPassConfigured, environment:{ runtime, database, storagePath, extensions[] } }` |
| POST | `/api/install` | — (409 si ya instalado) | `{ companyName, companyCif, companyCountry, companyRegimen, taxMethod, adminNick, adminEmail, adminPassword ≥6, loadDemoData, telemetryOptIn }` | `{ token, user:{nick,admin,idempresa}, wizardDone }` |
| POST | `/api/login` | — (429 si IP bloqueada) | `{ nick, password }` | `{ token, user:{nick,admin,idempresa,email}, wizardDone }` |
| GET | `/api/me` | 🔒 | — | `{ user, company, invoiceProfile, wizardDone, taxMethod, dinamicDeployed }` |
| POST | `/api/wizard` | 🔒 | `{ nombre, cifnif, regimeniva, codpais, direccion, ciudad, taxMethod }` | `{ ok, wizardDone:true, company, taxMethod }` |

`invoiceProfile` = `{ bankHolder, bankName, bankIban, bankAlias, studioWeb, studioHandle }` persistido en `fs_meta` (`invoice_*`).

### 10.2 Dashboard, catálogos y tarifas

| Método | Ruta | Cuerpo / Query | Respuesta |
|---|---|---|---|
| GET | `/api/dashboard` 🔒 | — | `{ company, kpis:{salesTotal,salesCount,purchaseTotal,purchaseCount,pendingReceivables,pendingReceivablesCount,estimatedProfit,salesVsPurchasesPct}, recentDocs[6], lowStock[] (≤5 uds), overdueReceipts[5], expiringDomains[], domainSummary{total,activeHealthyCount,expiringSoonCount,overdueCount}, maintenanceSummary{month,totalIncidents,totalHours,totalBillableHours,clientsExceededCount,totalExcessHours,totalExcessAmount,reportsSentCount,exceededClients[]} }` |
| GET | `/api/catalogs` 🔒 | — | `{ impuestos, retenciones, series, formaspago, tarifas }` |
| POST | `/api/tarifas` 🔒 | `{ codtarifa, nombre, aplicar, valorx, valory, maxpvp, mincoste }` | `201 { ok:true }` (upsert) |
| POST | `/api/tarifas/preview` 🔒 | `{ aplicar, cost, price, valorx, valory, maxpvp, mincoste }` | `{ rawPrice, finalPrice, clampedBy }` |

### 10.3 Clientes, proveedores y productos

| Método | Ruta | Cuerpo / Query | Respuesta |
|---|---|---|---|
| GET | `/api/customers` 🔒 | — | Clientes + `riesgoActual`, `riesgoDetalle{invoicesRisk,deliveryNotesRisk,ordersRisk,totalRisk}` |
| POST | `/api/customers` 🔒 | `{ codcliente?, nombre, cifnif, regimeniva, codtarifa, codpago, riesgomax, email, telefono, ciudad }` | `201 { ok, codcliente, fiscalValidation:{dniNieValid,cifValid} }` (upsert; genera `CLI####`) |
| GET | `/api/suppliers` 🔒 | — | Proveedores |
| POST | `/api/suppliers` 🔒 | `{ codproveedor?, nombre, cifnif, regimeniva, codpago, email, telefono, ciudad }` | `201 { ok, codproveedor }` |
| GET | `/api/products` 🔒 | — | Productos con `iva` del impuesto asociado |
| POST | `/api/products` 🔒 | `{ referencia, descripcion, tipo, codimpuesto, coste, precio, margen, stockfis, reservada, nostock }` | `201 { ok, referencia, precio, priceWithTax, disponible }` (aplica `calculateVariante` + stock) |
| GET | `/api/clients-workspace` 🔒 | — | Clientes + contadores (`invoicesCount`, `albaranesCount`, `pedidosCount`, `presupuestosCount`, `purchasesCount`, `suppliersCount`, `domainsCount`, `totalVentas`, `totalCompras`) |
| GET | `/api/customers/:codcliente/workspace` 🔒 | — | `{ client(+riesgoActual), salesDocs, purchaseDocs, suppliers[], domains[], receipts[], maintenance:{month,planAndSummary,incidents[]} }` |

### 10.4 Documentos y recibos

| Método | Ruta | Cuerpo / Query | Respuesta |
|---|---|---|---|
| GET | `/api/documents` 🔒 | `?modulo=&tipodoc=&codigo=` | Documentos enriquecidos (`lines[]`, `receipts[]`, `paymentDesc`, `nombre_cliente_relacionado`) |
| GET | `/api/documents/by-code/:codigo` 🔒 | — | Documento enriquecido o 404 |
| POST | `/api/documents` 🔒 | `CreateDocPayload` (§9.1) | `201 { iddoc, codigo, total, receiptsCreated }` |
| POST | `/api/documents/:id/stitch` 🔒 | `{ targetTipo }` | `201 { iddoc, codigo }` |
| POST | `/api/documents/:id/rectify` 🔒 | `{ motivo }` | `201 { iddoc, codigo, total, receiptsCreated }` |
| POST | `/api/documents/:id/link-client` 🔒 | `{ codcliente }` (solo compras) | `{ ok, codcliente_relacionado }` |
| GET | `/api/receipts` 🔒 | `?modulo=` | Recibos |
| POST | `/api/receipts/:id/toggle-pay` 🔒 | — | `{ ok, pagado }` (asiento de cobro/pago) |

`CreateDocPayload` exacto:
```ts
{ modulo:'sales'|'purchase', tipodoc:'Presupuesto'|'Pedido'|'Albaran'|'Factura',
  codserie:'A'|'R', codsujeto:string, operacion:'NONE'|'INTRA_COMMUNITY'|
  'INTRA_COMMUNITY_SERVICES'|'REVERSE_CHARGE'|'EXPORT'|'IMPORT',
  codpago?:string, dtopor1?:number, dtopor2?:number,
  idfacturaRectificada?:number, codclienteRelacionado?:string, observaciones?:string,
  lines:[{ referencia, descripcion, cantidad, pvpunitario, coste?, dtopor?, dtopor2?,
           iva?, recargo?, irpf?, suplido?, productType? }] }
```

### 10.5 Contabilidad

| Método | Ruta | Auth | Respuesta |
|---|---|---|---|
| GET | `/api/accounting` | 🔒 | `{ subcuentas[], asientos[{ …asiento, partidas[] }] }` |

### 10.6 Dominios y hosting

| Método | Ruta | Cuerpo | Respuesta |
|---|---|---|---|
| GET | `/api/domains-hosting` 🔒 | `?codcliente=` | `{ items[](+margenEuro,margenPct,daysUntilRenewal,renewalStatus), totals{activeCount,totalCost,totalClientPrice,totalMargin,dueSoonCount} }` |
| POST | `/api/domains-hosting` 🔒 | `{ codcliente, tipo, dominio, proveedor, codproveedor, plan_servicio, fecha_compra, fecha_renovacion, coste_compra, precio_cliente, periodicidad, titularidad, autorenovar, estado, notas_tecnicas, generarFacturaVenta, generarFacturaCompra }` | `201 { ok, id, …codigos de factura }` |
| POST | `/api/domains-hosting/:id/renew` 🔒 | — | `{ ok, fecha_renovacion }` |
| POST | `/api/domains-hosting/:id/invoice` 🔒 | `{ kind:'sales'|'purchase', codproveedor? }` | `201 { ok, codigo }` |
| DELETE | `/api/domains-hosting/:id` 🔒 | — | `{ ok:true }` |

### 10.7 Mantenimiento

| Método | Ruta | Cuerpo / Query | Respuesta |
|---|---|---|---|
| GET | `/api/maintenance/overview` 🔒 | `?month=YYYY-MM&codcliente=` | `{ month, totals{…}, clientsSummary[{codcliente,nombre,cifnif,email,telefono,ciudad,plan,summary,report}], incidents[] }` |
| PUT | `/api/maintenance/plans/:codcliente` 🔒 | `{ activo, horas_incluidas, tarifa_hora_extra, cuota_mensual, notas_plan }` | `{ ok, codcliente }` |
| POST | `/api/maintenance/incidents` 🔒 | `{ id?, codcliente, fecha, hora_inicio, duracion_horas, canal, categoria, titulo, descripcion, tecnico, estado, facturable, visible_cliente }` | Crear → `201 { ok, id, codigo }` · Editar (con `id`) → `200 { ok, id, codigo }` |
| DELETE | `/api/maintenance/incidents/:id` 🔒 | — | `{ ok:true }` |
| POST | `/api/maintenance/reports/mark-sent` 🔒 | `{ codcliente, mes, estado_envio:'Borrador'|'Enviado', observaciones_cierre }` | `{ ok, estado_envio, fecha_envio }` |
| POST | `/api/maintenance/reports/bill-excess` 🔒 | `{ codcliente, mes, includeMonthlyFee }` | `201 { ok, codigo }` (factura real) |

### 10.8 Administración, cron y API v3

| Método | Ruta | Auth | Cuerpo | Respuesta |
|---|---|---|---|---|
| GET | `/api/admin/overview` 🔒 | Bearer | — | `{ company, invoiceProfile, taxMethod, users[], cronJobs[], workEvents[20], logs[40], apiKeys[], dataCounts{clientes,proveedores,productos,documentos,asientos,dominios_hosting,incidencias_mantenimiento} }` |
| POST | `/api/admin/invoice-profile` 🔒 | admin | `{ bankHolder, bankName, bankIban, bankAlias, studioWeb, studioHandle, ciudad?, telefono?, email? }` | `{ ok, invoiceProfile, company }` |
| POST | `/api/admin/users` 🔒 | admin | `{ nick, email, password≥6, admin }` | `201 { ok:true }` |
| POST | `/api/admin/apikeys` 🔒 | Bearer | `{ description }` | `201 { apikey:'fs_<32hex>', description }` |
| POST | `/api/cron/run` | `X-Cron-Token` o Bearer | — | `{ ok, executedAt, processedEvents }` |
| GET | `/api/admin/backup` 🔒 | Bearer | — | JSON completo de la BD |
| POST | `/api/admin/reset-data` 🔒 | admin + `confirmText:'BORRAR TODO'` | `{ mode:'operational'|'factory' }` | `{ ok, mode, deletedCounts{…}, executedAt }` |
| POST | `/api/kaia/seed-catalog` 🔒 | Bearer | — | `{ ok, synced:9 }` (upsert del catálogo KAIA en productos, `nostock=1`) |
| GET | `/api/v3/:resource` | `Token` (API Key) o Bearer | — | Array de filas. Recursos: `clientes`, `proveedores`, `productos`, `facturaclientes`, `facturaproveedores`, `reciboclientes`, `asientos` |

### 10.9 Códigos de estado usados

| Código | Cuándo |
|---|---|
| 200 / 201 | Éxito / recurso creado (altas y conversiones) |
| 400 | Validación de negocio (campos obligatorios, menos de 6 caracteres, documentos sin líneas, serie inválida, confirmación incorrecta) |
| 401 | Sin Bearer, token expirado/inválido, credenciales incorrectas, API v3 sin clave |
| 403 | Acción solo-admin (modificar perfil de facturación, crear usuarios, borrar datos) |
| 404 | Entidad inexistente (cliente, documento, dominio, incidencia, recurso v3) |
| 409 | Reinstalación cuando ya está instalado |
| 429 | IP bloqueada temporalmente (5 fallos → 60 s) |
| 500 | Error interno en transacciones (con ROLLBACK) |

---

## 11. Seguridad y autenticación

### 11.1 Hash de contraseñas (scrypt)

```ts
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;                  // se guarda «salt:hexKey»
}
export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, hexKey] = storedHash.split(':');
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hexKey, 'hex');
  return derived.length === storedBuf.length && crypto.timingSafeEqual(derived, storedBuf);
}
```

### 11.2 Token de sesión (JWT-like propio, HMAC-SHA256)

```ts
const SESSION_SECRET = process.env.FS_SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;   // 12 horas

payload = { nick, admin, idempresa, exp: Date.now() + TTL }
encoded = base64url(JSON.stringify(payload))
sig     = base64url(HMAC_SHA256(encoded, SESSION_SECRET))
token   = `${encoded}.${sig}`
```

`verifySessionToken()`: recalcula HMAC, compara con `timingSafeEqual`, decodifica, comprueba `nick` y `exp`. Cualquier fallo → `null` → 401.

`requireAuth`: exige `Authorization: Bearer <token>`; adjunta `req.user = payload`.

### 11.3 IPFilter (login)

- Tabla `ip_filters(ip, attempts, blocked_until)`.
- Cada fallo incrementa `attempts`; al llegar a **5** → `blocked_until = now + 60 s` (época en segundos).
- Con IP bloqueada → **429** con segundos restantes.
- Login correcto → `DELETE FROM ip_filters WHERE ip = ?` y actualiza `users.lastactivity`.
- Modo especial: si `FS_ADMIN_PASS` existe y coincide con la contraseña y el usuario es `admin`, el login es válido aunque el hash no coincida.

### 11.4 Superficie de ataque y contramedidas

| Riesgo | Mitigación implementada |
|---|---|
| SQL injection | 100 % sentencias preparadas con `?`; las tablas dinámicas (`clientes`/`proveedores`) se eligen por ternario sobre valores fijos, nunca por input |
| Fuerza bruta | IPFilter (5→60 s) + scrypt lento |
| Reinstalación maliciosa | `/api/install` responde 409 si `installed=true` |
| Borrado accidental | Doble confirmación textual «BORRAR TODO» + rol admin |
| XSS en Electron | `contextIsolation:true`, `nodeIntegration:false`, `sandbox:true`, navegación externa solo vía `shell.openExternal` |
| Sesiones tras reinicio (Electron) | `FS_SESSION_SECRET` persistido en `userData/session.secret` con permisos `0600` |
| Integridad de BD | `PRAGMA foreign_keys=ON` + transacciones + checkpoint WAL al cerrar |

---

## 12. Generación de PDFs

> Los tres PDFs se escriben **a mano byte a byte** (sin pdf-lib ni jsPDF), con fuentes base Helvetica / Helvetica-Bold en codificación **WinAnsi**, tamaños A4 (595×842 pt) y compresión Flate donde se necesita (logo). Ventaja: cero dependencias y control total del diseño. Inconveniente: cualquier carácter fuera de WinAnsi debe transliterarse.

### 12.1 Factura — `buildInvoicePdfBytes(doc)` (`invoicePdf.ts`, 789 líneas)

- **Entrada** `PdfDocumentInput`: datos de empresa (`companyName, companyCif, companyRegimen, companyPhone…`), `invoiceProfile` (IBAN, banco, web, handle), documento (código, fecha, sujeto, líneas, totales), recibos.
- **Resumen** `computeInvoiceTemplateSummary(doc)`: agrupa por IVA, calcula base/IVA/IRPF, totales, número de recibos, etc.
- **Layout:** cabecera en 3 columnas → datos emisor/receptor → tabla de líneas con columnas de cantidad, descripción, precio, dto., IVA, importe → bloque de totales → bloque de pago (IBAN) → pie con leyenda.
- **Logo KAIA:** objeto XObject imagen `KAIA_LOGO_WIDTH=440 × KAIA_LOGO_HEIGHT=91`, `ColorSpace /DeviceGray`, `BitsPerComponent 8`, `Filter [/ASCIIHexDecode /FlateDecode]`, stream = constante `KAIA_LOGO_HEX_FLATE` de `kaiaLogoPdf.ts` (hex de un PNG/PBM comprimido). **El logo de Grupo KAIA aparece SOLO aquí.**
- **Utilidades internas:** `toWinAnsiBytes`, `escapePdfText` (escapa `\ ( )`), `truncateText`, `estimatePdfTextWidth` (anchos Helvetica aproximados), `stringToLatin1Bytes`.
- **Descarga:** `downloadDocumentPdf(doc)` crea Blob y `<a download>`.
- **Vista previa:** `InvoiceTemplateModal.tsx` renderiza un HTML equivalente con la misma jerarquía visual antes de descargar.

### 12.2 Informe mensual de mantenimiento — `buildMaintenanceReportPdfBytes(input)`

- Entrada: cliente, mes, `summary` (horas incluidas/computables/excedidas, importes, estado de bolsa) y **solo incidencias `visible_cliente=1`**.
- Tres tarjetas: Cliente · Bolsa de horas · Exceso/Facturación (verde si quedan horas, ámbar/rojo si excede).
- Tabla de incidencias con fecha, título, canal, categoría, horas (`formatHoursToHm`, p. ej. «1 h 45 m») y estado.
- `downloadMaintenanceReportPdf(input)` para descarga.

### 12.3 Manual del sistema — `buildSystemManualPdfBytes(companyName)`

- Genera el PDF del «Manual del Sistema» (capítulos, botones, pasos) con portada corporativa; `downloadSystemManualPdf(companyName)`.
- Alimentado por `src/data/systemManualData.ts` (9 capítulos: inicio, dashboard, clientes, ventas, compras, dominios, mantenimiento, contabilidad, administración), cada uno con `purpose`, `keyRules`, `steps[{stepNumber,title,action,result,uiButtons}]` y `technicalNotes{endpoints[],tables[],outputs}`.

---

## 13. Frontend: estructura, navegación y diseño

### 13.1 Shell y navegación (`App.tsx`)

**Secciones del menú lateral (en este orden):**

| id | Etiqueta | Icono lucide | Componente |
|---|---|---|---|
| `dashboard` | Panel de control | LayoutDashboard | `DashboardView` |
| `clients` | Clientes | Users | `ClientsWorkspaceView` |
| `sales` | Ventas | Receipt | `DocumentsModuleView modulo="sales"` |
| `purchases` | Compras | ShoppingCart | `DocumentsModuleView modulo="purchase"` |
| `domains` | Dominios y Hosting | Globe | `DomainsHostingView` |
| `maintenance` | Incidencias y Horas | Clock | `MaintenanceHoursView` |
| `accounting` | Contabilidad | BookOpen | `WarehouseAccountingView mode="accounting"` |
| `admin` | Administración | Settings | `AdminHostingView` |
| `manual` | Manual del Sistema | BookText | `SystemManualView` |
| _(oculta)_ `warehouse` | Almacén | — | `WarehouseAccountingView mode="warehouse"` |
| _(oculta)_ `dossier` | Dossier de ingeniería inversa | — | `AuditDossierShell` (accesible desde Admin) |

**Elementos del shell:** sidebar fijo 260 px `#232323` con badge «Ejercicio fiscal 2026» + nombre de empresa; pie del sidebar con CIF y «nick · taxMethod»; cajón móvil `lg:hidden`; header blanco sticky con migas «Empresa / Sección» y botón «Cerrar sesión»; `<main>` `max-w-7xl`; footer «FacturaScripts ERP · Gestión Contable y Facturación · Persistencia SQLite en MyFiles/».

**Persistencia de sesión (`src/api/client.ts`):** token en `localStorage['kaia_erp_auth_token_v1']` con espejo en memoria; `apiRequest<T>()` añade `Authorization` y `Content-Type`, parsea JSON con tolerancia a texto plano, y lanza `ApiAuthError` (con `status`) en 401 para forzar logout global.

### 13.2 Diseño (tokens exactos)

```css
:root {
  --font-display: 'Outfit', system-ui, sans-serif;
  --font-sans:    'Outfit', system-ui, sans-serif;
  --font-mono:    'JetBrains Mono', ui-monospace, monospace;
  --palette-dark:   #232323;   /* sidebar, texto principal */
  --palette-accent: #111111;   /* botones primarios, foco */
  --palette-steel:  #6E7174;   /* texto secundario */
  --palette-stone:  #E7E5E5;   /* fondo de la app */
  --palette-light:  #F9F9F9;   /* tarjetas y paneles */
}
```
- Bordes de tarjeta `#D5D3D3`, radios `rounded-md`/`rounded-lg`, tarjetas `bg-[#F9F9F9] border border-[#D5D3D3]`.
- Cifras siempre con `tabular-nums`; código y códigos de documento en `font-mono`.
- Foco accesible: `outline: 2px solid #111111; outline-offset: 2px` en todos los controles; `prefers-reduced-motion` desactiva animaciones.
- Tipografía vía Google Fonts con `display=swap`; sin red degrada a `system-ui` (la app sigue siendo usable).

### 13.3 Vistas clave y sus pestañas internas

| Vista | Pestañas / subvistas | Notas de comportamiento |
|---|---|---|
| `DashboardView` | KPIs (ventas, compras, pendiente de cobro, beneficio estimado), barras comparativas, documentos recientes, stock bajo, recibos vencidos, dominios por caducar, resumen de mantenimiento con clientes excedidos | Atajos de navegación a módulos |
| `DocumentsModuleView` | `docs` · `new` · `receipts` · `subjects` · `tarifas` | Filtros por tipo (Todos/Presupuesto/Pedido/Albarán/Factura), agrupación por cliente, buscador; constructor con líneas dinámicas, operación, serie, descuentos; generación de PDF; botones «Convertir a…» (stitch) y «Rectificar»; toggle de cobro por recibo; alta rápida de proveedor en Compras (paso 1 proveedor → paso 2 detalles) |
| `ClientsWorkspaceView` | `overview` · `invoices` · `albaranes` · `suppliers` · `domains` · `maintenance` · `receipts` | Riesgo en vivo, totales ventas/compras, accesos a crear venta o imputar factura de proveedor, registrar horas |
| `DomainsHostingView` | `dashboard` (D3 + alertas 30 días) · `registry` · `kaia-pricing` (cotizador catálogo KAIA) · `kaia-audit` | Donut por estado/categoría y barras por tipo; filtros que alimentan la tabla de suscripciones; renovación y facturación 1-clic |
| `MaintenanceHoursView` | Resumen mensual, planes por cliente, incidencias (alta/edición), informes (PDF, marcar enviado), facturación de exceso | Progreso de bolsa con umbral de alerta 80 %; horas en formato «Xh Ym» |
| `WarehouseAccountingView` | `warehouse`: productos con variantes y stock; `accounting`: libro diario con asientos y partidas + saldos por subcuenta | Mismo componente con prop `mode` |
| `AdminHostingView` | `cron` (trabajos + WorkQueue + MiniLog + «Ejecutar Cron ahora») · `users` (usuarios y empresa + perfil de facturación) · `api` (API Keys + probador v3) · `hosting` (backup JSON y borrado de datos con modal de confirmación) | Acceso también a Wizard y Dossier |
| `SystemManualView` | 9 capítulos con botones simulados (`ManualVisualMockups`) + descarga PDF | `onNavigate` salta a la sección real |
| `AuditDossierShell` | `resumen` · `inventario (112)` · `arquitectura` · `calculos` (simuladores) · `hallazgos (10)` · `limites` | Documenta la ingeniería inversa del Core original |

### 13.4 Sistema de iconos de la app

1. **Emblema maestro** generado con IA → `build-resources/custom-app-logo-raw.png` (no versionado en el zip final).
2. `scripts/generate-mac-icons.py` (Pillow):
   - Recorta al centro (68 %) y monta el **squircle macOS HIG**: lienzo 1024×1024, cuerpo 824×824, radio `0.225 × 824`, sombra suave desplazada `+1,2 %`.
   - Exporta `build-resources/icon.png` (1024) y **`icon.icns` multi-resolución** (16…1024 con variantes @2x) con cabecera ICNS correcta.
   - Exporta `public/assets/app-erp-icon.png` (256×256) para sidebar y favicon.
3. `index.html`: `<link rel="icon" href="/assets/app-erp-icon.png">`.
4. **Separación de marcas obligatoria:** el logo Grupo KAIA (`public/assets/aistudio/Logotipo_minimalista_KAIA_Grupo__1__905d9ec3.png` + `kaiaLogoPdf.ts`) se usa **solo** en `InvoiceTemplateModal` y en el PDF de factura.

---

## 14. Capa de escritorio Electron para macOS

### 14.1 `electron/main.cjs` (432 líneas) — responsabilidades

| Bloque | Comportamiento exacto |
|---|---|
| Identidad | `app.setName('Contabilidad GroupKaia')`; `APP_DISPLAY_NAME='Contabilidad — Grupo KAIA'` |
| Instancia única | `app.requestSingleInstanceLock()`; si falla → `app.quit()`; en `second-instance` restaura y enfoca la ventana |
| Estado de ventana | `window-state.json` en `userData`; mínimo 1024×680; guarda `getNormalBounds()` + `isMaximized` al cerrar |
| Secreto de sesión | `session.secret` (≥32 chars) con `mode 0600`; si no existe se genera con `crypto.randomBytes(32)` |
| Backup SQLite | Menú → `checkpointDb()` → `dialog.showSaveDialog` (nombre `Contabilidad-GroupKaia-Backup-AAAA-MM-DD.sqlite`, carpeta Descargas) → `fs.copyFileSync` → diálogo con «Mostrar en Finder» |
| Restaurar SQLite | Selección de archivo → confirmación (aviso de respaldo previo) → copia de seguridad automática de la BD actual → reemplazo → `app.relaunch()` |
| Menú macOS | Menú de aplicación estándar en español + «Archivo» (Exportar/Restaurar BD, Abrir carpeta de datos, Mostrar BD en Finder) + «Edición/Ver/Ventana/Ayuda» estándar; se construye en `buildMacApplicationMenu()` |
| Ventana | `BrowserWindow` con `preload.cjs`, `contextIsolation:true`, `nodeIntegration:false`, `sandbox:true`, `spellcheck:true`, `backgroundColor:'#E7E5E5'`, icono `build-resources/icon.png` |
| Navegación | `setWindowOpenHandler` y `will-navigate`: la URL local `http://127.0.0.1:PORT` se permite; `http/https/mailto` → `shell.openExternal`; el resto se deniega |
| Ciclo de vida | `whenReady` → arrancar servidor embebido → menú → ventana; `activate` recrea ventana si no hay ninguna; `before-quit` → `checkpoint` + `close()` del servidor + `app.quit()` (con flag `isQuitting` para no bloquearse) |
| Errores fatales | `dialog.showErrorBox` con mensaje + stack y cierre limpio |

### 14.2 `electron/preload.cjs`

```js
const { contextBridge } = require('electron');
contextBridge.exposeInMainWorld('kaiaDesktop', {
  isMacApp: process.platform === 'darwin',
  platform: process.platform,
  arch: process.arch,
  appVersion: '1.1.0',
  electronVersion: process.versions.electron,
});
```
> La UI no depende de este puente: si `window.kaiaDesktop` no existe (modo web), todo funciona igual. El backup/restore real vive en el menú nativo, no en el DOM.

### 14.3 Rutas de datos en macOS

```
~/Library/Application Support/Contabilidad GroupKaia/
├── MyFiles/facturascripts.sqlite (+ -wal, -shm)
├── session.secret
└── window-state.json
```

---

## 15. Build, empaquetado e instalación

### 15.1 Configuración `electron-builder` (en `package.json`)

```json
"build": {
  "appId": "com.groupkaia.contabilidad",
  "productName": "Contabilidad GroupKaia",
  "copyright": "Copyright © 2026 Grupo KAIA",
  "npmRebuild": false,
  "directories": { "output": "release", "buildResources": "build-resources" },
  "files": ["electron/**/*", "dist/**/*", "dist-server/**/*",
            "build-resources/icon.png", "package.json"],
  "asarUnpack": ["node_modules/node-sqlite3-wasm/**/*"],
  "mac": {
    "category": "public.app-category.finance",
    "icon": "build-resources/icon.icns",
    "identity": null, "hardenedRuntime": false, "darkModeSupport": true,
    "minimumSystemVersion": "11.0",
    "target": [
      { "target": "dmg", "arch": ["arm64", "x64"] },
      { "target": "zip", "arch": ["arm64", "x64"] }
    ]
  },
  "dmg": {
    "title": "Instalar Contabilidad — Grupo KAIA",
    "icon": "build-resources/icon.icns",
    "window": { "width": 540, "height": 380 },
    "contents": [ { "x": 140, "y": 190 }, { "x": 400, "y": 190, "type": "link", "path": "/Applications" } ]
  }
}
```

Detalles que importan:
- `npmRebuild:false` → no intentar compilar nativos (no hay ninguno).
- `asarUnpack` de `node-sqlite3-wasm` → el WASM se puede leer desde disco fuera del asar.
- `identity:null` + `hardenedRuntime:false` → builds sin certificado Apple; se firma ad-hoc después.
- `minimumSystemVersion:11.0`, **pero** el binario Electron 40 real declara `minos=12.0.0` (ver §18).

### 15.2 Build de la app Intel (MacBook Pro 2017) — receta reproducible

```bash
npm ci && npm run build
npx electron-builder --mac zip --x64 --config.directories.output=/tmp/mac-intel
# Firma ad-hoc de los 12 bundles anidados (necesario al compilar en Linux):
rcodesign sign --code-signature-flags runtime "…/Contabilidad GroupKaia.app/Contents/MacOS/…" …
# Empaquetado preservando symlinks del Framework:
cd /tmp/mac-intel && zip -r -y -9 Contabilidad-GroupKaia-Mac-Intel.zip "Contabilidad GroupKaia.app" Instalar-en-Mac.command LEEME-INSTALACION-MAC.md
```

**Verificación Mach-O obligatoria antes de entregar:**
```
cputype = 0x1000007   → CPU_TYPE_X86_64 (Intel)     ✅ para MacBook 2017
cputype = 0x100000c   → CPU_TYPE_ARM64  (Apple Silicon) ❌ no arranca en Intel
LC_BUILD_VERSION minos = 12.0.0  → funciona en macOS Ventura 13.7.8
```

### 15.3 Instalación en el Mac del cliente

**`Instalar-en-Mac.command`** (1-clic, idempotente):
1. Verifica que `Contabilidad GroupKaia.app` esté junto al script.
2. `xattr -cr` para eliminar la cuarentena de Gatekeeper.
3. `ditto` (preserva atributos y symlinks) → `/Applications/Contabilidad GroupKaia.app`.
4. Re-firma local ad-hoc, `touch` + `lsregister -f` + `killall Dock` (refresca el icono en Finder/Dock en Ventura).
5. `open` de la app. Mensaje final con la ruta de datos.

**Alternativa manual si Gatekeeper bloquea:**
```bash
xattr -cr "/Applications/Contabilidad GroupKaia.app" && open "/Applications/Contabilidad GroupKaia.app"
```

### 15.4 GitHub Actions (`.github/workflows/build-mac.yml`)

- Runner `macos-latest`, Node 22 con caché npm.
- Pasos: checkout → `npm install` → `npm run lint && npm test` → `npm run mac:dmg` (`CSC_IDENTITY_AUTO_DISCOVERY=false`) → firma ad-hoc `codesign --force --deep --sign -` sobre cada `.app` → subida de artefactos `release/*.dmg`, `release/*.zip`, `Instalar-en-Mac.command`.

### 15.5 Publicación web (standalone)

`NODE_ENV=production PORT=3000 FS_HOST=0.0.0.0 node dist-server/server.cjs`. Si se sirve tras un proxy, `vite.config.ts` ya permite `allowedHosts:true` en desarrollo; en producción Express no aplica lista de hosts.

---

## 16. Pruebas automatizadas y validación

### 16.1 Suite (25 pruebas, 4 ficheros, `node --test` vía tsx)

| Fichero | Qué blinda |
|---|---|
| `src/utils/facturascriptsMath.test.ts` (688 líneas) | Motor fiscal completo: IVA por buckets, recargos, IRPF, suplidos, REBU, agencia de viajes, intracomunitario, export/import, price-adjusted, redondeos de retención, tarifas, variantes, stock, recibos, riesgo, DNI/NIE, CIF, IBAN, analítica de dominios |
| `src/server/resetData.test.ts` (108) | Borrado `operational` vs `factory`, conteos devueltos, conservación/eliminación de configuración |
| `src/utils/maintenanceHours.test.ts` (232) | Sumas mensuales, umbral 80 %, excedidas, cortesía, formatos «Xh Ym» y etiquetas de mes |
| `src/utils/systemManualPdf.test.ts` (29) | Que el PDF del manual se genera con cabecera `%PDF` válida y longitud razonable |

**Comandos y criterio de aceptación:**
```bash
npm run lint   # tsc --noEmit → exit 0, 0 errores
npm test       # 25/25 pass, 0 fail
npm run build  # dist/index.html + dist/assets + dist-server/server.cjs
```

### 16.2 Validación funcional rápida (smoke test manual)

1. `GET /api/bootstrap` → `installed:false` en BD limpia.
2. `POST /api/install` con demo → devuelve token.
3. `GET /api/dashboard` con Bearer → KPIs > 0 (hay demo).
4. `GET /api/accounting` → 3+ asientos con partidas cuadradas (Σ debe = Σ haber).
5. Crear factura `POST /api/documents` → 201 + recibos según `formaspago`.
6. Cobrar recibo → asiento 572/430 generado y factura marcada `pagada`.
7. `GET /api/maintenance/overview?month=YYYY-MM` → clientes con bolsas calculadas.
8. Descargar PDF de factura → contiene el logo KAIA y los importes correctos.

---

## 17. PLAN DE IMPLEMENTACIÓN PARA AI STUDIO

> 12 fases secuenciales. Cada fase termina con un **criterio de aceptación verificable**. Un agente de IA debe poder ejecutarlas en orden sin ambigüedad.

### FASE 0 — Preparación del proyecto (30 min)
1. Crear proyecto TypeScript con la estructura de §2.1.
2. Fijar versiones de §3 en `package.json` (**esbuild `^0.28.2` obligatorio**).
3. Crear `tsconfig.json` (ES2022, `moduleResolution:'bundler'`, `jsx:'react-jsx'`, `paths @/*`, `noEmit`).
4. Crear `vite.config.ts` de §4.3.
5. **Aceptación:** `npm install` sin `ERESOLVE`; `npx tsc --noEmit` compila con 0 errores.

### FASE 1 — Capa SQLite (`sqliteCompat.ts` + `db.ts`)
1. Implementar `DatabaseCompat` y la resolución dual (nativo → WASM).
2. Escribir **el DDL completo de §6.2** tal cual (26 tablas + PRAGMAs WAL y foreign_keys).
3. Implementar `getMeta/setMeta`, `isInstalled`, `addLog`, `enqueueWorkEvent`, `checkpointDatabase`, `closeDatabase`.
4. Implementar `seedCoreDefaults()` con **todos** los seeds de §7.
5. **Aceptación:** arrancar en un directorio vacío crea `MyFiles/facturascripts.sqlite` con 26 tablas y los catálogos; `PRAGMA integrity_check` → ok.

### FASE 2 — Motor fiscal puro (`facturascriptsMath.ts`)
1. `fsRound`, `getEUDiscount`.
2. `calculateDocument` con el orden exacto de §8.2 (buckets, REBU/viajes, price-adjusted, redondeo de retenciones).
3. `calculateTarifa`, `calculateVariante`, `calculateStockDisponible`, `generateReceipts`, `calculateCustomerRisk`, `calcDashboardPercentage`.
4. `validateSpainDniNie`, `validateSpainCif`, `validateIban`.
5. Bloque dominios: `calculateDomainHostingSummary`, márgenes, `computeNextRenewalDate`, `buildDomainHostingAnalytics`, catálogo KAIA + `calculateKaiaQuoteTotal`.
6. `maintenanceHours.ts` completo (§8.10).
7. **Aceptación:** replicar la suite de pruebas con casos: factura 950+540@21 % = 1.802,90; recargo 5,2 %; REBU tributa solo margen; 3 plazos suman exacto; DNI/CIF de ejemplo válidos.

### FASE 3 — Autenticación (`auth.ts`)
1. scrypt salted, tokens HMAC 12 h, `requireAuth`.
2. IPFilter en login (5 → 60 s).
3. **Aceptación:** token manipulado → 401; 5 fallos → 429; login correcto limpia `ip_filters`.

### FASE 4 — Servicio de documentos (`erpService.ts`)
1. `getCompanyRow`, `computeClientLiveRisk`.
2. `createDocumentTransaction` con el orden de §9.1 (validaciones → cálculo → asiento → cabecera → líneas → stock → recibos → log → WorkQueue, todo en transacción).
3. `createAccountingEntryForInvoice` con el cuadro PGC de §8.11 (incluye autorrepercusión AIB).
4. `stitchDocumentToNextStage`, rectificativa y link-client a nivel servicio/ruta.
5. `resetData.ts` con modos operational/factory.
6. **Aceptación:** crear factura + cobrar recibo deja partidas cuadradas y `subcuentas.saldo` coherente; rectificativa en R con importes negativos.

### FASE 5 — API Express (`server.ts`)
1. `express.json({limit:'2mb'})` y **las 47 rutas de §10** en el mismo orden lógico.
2. `enrichDocuments()` (líneas + recibos + nombre pago + cliente relacionado).
3. `buildMaintenanceOverview()` y `getInvoiceProfile()`.
4. `/api/v3/:resource` con lista blanca de recursos y doble auth (Token API Key o Bearer).
5. `startServer()` idempotente (§5.5) con montaje Vite en dev y `dist/` en prod + auto-arranque como script.
6. **Aceptación:** recorrer el smoke test §16.2 completo por HTTP.

### FASE 6 — Generadores de PDF
1. Utilidades WinAnsi/escape/anchos.
2. `invoicePdf.ts` con el logo KAIA embebido (`kaiaLogoPdf.ts`).
3. `maintenanceReportPdf.ts` (solo incidencias visibles al cliente).
4. `systemManualPdf.ts` alimentado por `systemManualData.ts`.
5. **Aceptación:** los tres PDFs abren en macOS Preview; la factura muestra logo, IBAN y totales; el informe respeta las horas.

### FASE 7 — Frontend: shell y autenticación
1. `index.css` con tokens de §13.2; `index.html` (título, favicon propio, fuentes).
2. `api/client.ts` con token persistente + `ApiAuthError`.
3. `App.tsx` con la máquina de estados de §5.4 y el layout de §13.1.
4. `InstallerWizardAuth.tsx`: Installer (validación CIF en vivo), Login (IPFilter visible), Wizard (empresa/domicilio).
5. **Aceptación:** flujo completo instalación → login → wizard → dashboard en navegador limpio; 401 en cualquier punto devuelve al login.

### FASE 8 — Frontend: módulos ERP
1. `DashboardView` con todos los bloques de §13.3.
2. `DocumentsModuleView` (5 sub-pestañas, constructor, stitch, rectificativa, recibos, tarifas, alta proveedor).
3. `ClientsWorkspaceView` (7 pestañas + riesgo en vivo).
4. `WarehouseAccountingView` (2 modos).
5. `DomainsHostingView` + `DomainsD3Charts` (4 sub-pestañas, alertas 30 días, facturación 1-clic, cotizador KAIA).
6. `MaintenanceHoursView` (planes, incidencias, PDF, envío, exceso).
7. `AdminHostingView` (4 pestañas: cron, usuarios+empresa, API keys+v3, backup/reset).
8. `SystemManualView` + mockups; `AuditDossierShell` con sus 6 pestañas.
9. **Aceptación:** cada vista carga datos reales de la API, ninguna muestra errores de consola, y las acciones críticas (crear, convertir, cobrar, renovar, facturar exceso) persisten en SQLite.

### FASE 9 — Electron macOS
1. `electron/main.cjs` con todos los bloques de §14.1 y `preload.cjs`.
2. Configuración `build` de §15.1.
3. Iconos: generar `icon.png` + `icon.icns` + `app-erp-icon.png` con `scripts/generate-mac-icons.py` (squircle HIG de §13.4).
4. **Aceptación:** `npm run electron:start` abre la app, el menú exporta/restaura SQLite, al cerrar hace checkpoint y la BD queda en `~/Library/Application Support/Contabilidad GroupKaia/MyFiles/`.

### FASE 10 — Empaquetado y firma
1. `npx electron-builder --mac zip --x64` (y `--arm64` si se desea).
2. Firma ad-hoc de todos los bundles (`rcodesign` en Linux o `codesign` en macOS).
3. `zip -r -y -9` preservando symlinks + `Instalar-en-Mac.command`.
4. Verificar `cputype` y `minos` (§15.2).
5. **Aceptación:** la app arranca en un Mac Intel con macOS 12+ sin avisos de «dañada»; el icono aparece en Dock/Launchpad.

### FASE 11 — Endurecimiento y QA
1. Ejecutar `npm run lint && npm test && npm run build` en limpio.
2. Recorrer el checklist de §19.
3. Probar backup → reset factory → reinstall → restore (round-trip completo).
4. **Aceptación:** cero errores de tipos, 25/25 tests, smoke test §16.2 en verde y round-trip de datos sin pérdida.

---

## 18. Trampas conocidas y cómo evitarlas

> Errores reales encontrados durante la construcción de este sistema. Cada uno costó un ciclo de depuración; AI Studio debe evitarlos de entrada.

| # | Síntoma | Causa | Solución |
|---|---|---|---|
| 1 | `npm install` falla con `ERESOLVE` | vite 8.4.1 exige `esbuild ^0.27 || ^0.28` y el proyecto pedía `^0.25` | Fijar `esbuild: ^0.28.2` |
| 2 | `TS2769` en `vite.config.ts` con `allowedHosts:true` | Widening del literal en `defineConfig(() => ({…}))` | Escribir `true as const` |
| 3 | Aviso `"import.meta" is not available with "cjs"` al empaquetar | `sqliteCompat.ts` usa `createRequire(import.meta.url)` y el bundle es CJS | Es inocuo: en CJS existe `require` y la rama WASM lo usa directamente |
| 4 | `Cannot find module 'node:sqlite'` en Node 20 | `node:sqlite` existe desde Node 22.5 | El adaptador cae automáticamente a `node-sqlite3-wasm`; no forzar el builtin |
| 5 | Electron no arranca en Linux sandbox (`libnspr4.so`) | Faltan bibliotecas GUI de escritorio | Compilar el `.app` sin ejecutarlo; probar la UI por navegador |
| 6 | La app `.app` «no se puede abrir» en el Mac del cliente | Build `arm64` (`cputype=0x100000c`) en un Mac Intel (2017) | Compilar `--x64` y **verificar `cputype=0x1000007`** antes de entregar |
| 7 | `Contabilidad GroupKaia.app` crashea al abrir con «Killed: 9» | Firma inválida/ausente en bundles anidados | Firma ad-hoc de TODOS los `Frameworks/…` + binario principal (`rcodesign`/`codesign --deep`) |
| 8 | El `.app` descomprimido pierde el Framework | `zip` sin `-y` rompe los symlinks `Versions/Current` | Siempre `zip -r -y -9` |
| 9 | `dist/index.html` «not found» en Electron | `FS_DIST_DIR`/`distDir` mal resuelto | Pasar `distDir` absoluto desde `main.cjs`; en standalone se usa `process.cwd()/dist` |
| 10 | Sesiones que caducan en cada reinicio (Electron) | `FS_SESSION_SECRET` aleatorio por proceso | Persistir `session.secret` 0600 y exportarlo antes de `require(serverBundle)` |
| 11 | Riesgo de doble instancia corrompiendo la BD | Dos procesos abren el mismo SQLite/WAL | `requestSingleInstanceLock()` en `main.cjs` |
| 12 | Importes con descuadres de 1 céntimo | `toFixed` y sumas de floats sin redondeo por bucket | Usar `fsRound` en cada frontera y el ajuste de retención al bucket mayor |
| 13 | Recibos que no suman el total | División directa `total/plazos` | `generateReceipts` con último importe residual |
| 14 | Icono antiguo en Dock tras reinstalar en Ventura | Caché de LaunchServices | `touch` + `lsregister -f` + `killall Dock` en el instalador |
| 15 | El logo corporativo aparece en la barra lateral | Se reutilizó el asset de marca | Sidebar/favicon → `app-erp-icon.png`; logo KAIA **solo** en facturas |
| 16 | `node-sqlite3-wasm` no carga dentro del `.asar` | El `.wasm` no puede leerse virtualizado | `asarUnpack: ["node_modules/node-sqlite3-wasm/**/*"]` |
| 17 | El servidor de vista previa rechaza el host del sandbox | Lista de hosts de Vite | `server.allowedHosts: true as const` |
| 18 | `startServer` duplica middlewares al llamarse dos veces | Montaje no idempotente | Flag `staticMounted` como en §5.5 |

---

## 19. Checklist final de aceptación

### Código y calidad
- [ ] `npm run lint` → 0 errores TypeScript.
- [ ] `npm test` → 25/25 pruebas en verde.
- [ ] `npm run build` → `dist/index.html`, `dist/assets/*`, `dist-server/server.cjs` presentes.
- [ ] Sin dependencias nativas que compilar (`npmRebuild:false` funciona).

### Datos
- [ ] BD nueva con 26 tablas, PRAGMA WAL activo y `foreign_keys` ON.
- [ ] Seeds completos: 4 impuestos, 3 retenciones, 2 series, 3 formas de pago, 2 tarifas, 8 subcuentas PGC, 4 cron jobs.
- [ ] Demo (3 clientes, 2 proveedores, 4 productos, facturas con recibos, 3+ asientos cuadrados, dominios, 6 incidencias).
- [ ] `Σ debe = Σ haber` en todos los asientos tras facturar y cobrar.
- [ ] Reset `operational` conserva configuración; `factory` devuelve al instalador.

### Seguridad
- [ ] Sin Bearer → 401 en todas las rutas 🔒.
- [ ] Token caducado/manipulado → 401.
- [ ] 5 fallos de login → 429 durante 60 s.
- [ ] `/api/install` → 409 si ya está instalado.
- [ ] Reset exige admin + «BORRAR TODO».

### Funcional (smoke test §16.2)
- [ ] Instalación → login → wizard → dashboard.
- [ ] Factura venta con IVA 21 % (950+540 → 1.802,90) y recibos por plazos exactos.
- [ ] Factura con recargo de equivalencia (CLI0002) con IVA+RE en 477.
- [ ] REBU tributa solo el margen; compra intracomunitaria con IVA autorrepercutido.
- [ ] Stitch Presupuesto→Pedido→Albarán→Factura marca `editable=0` en origen.
- [ ] Rectificativa serie R con importes negativos y vínculo `idfactura_rectificada`.
- [ ] Cobro de recibo genera asiento 572/430 y marca `pagada` al liquidar todo.
- [ ] Dominio: alta con factura venta+compra, renovación +1 año, alerta ≤30 días, margen correcto.
- [ ] Mantenimiento: plan 2 h/50 €/h, exceso facturado genera `HORAS-EXTRA`, informe PDF solo con incidencias visibles.
- [ ] API v3 con API Key `fs_…` devuelve clientes/facturas; sin clave → 401.
- [ ] Backup JSON completo y restauración Electron sin pérdida.

### macOS
- [ ] Icono propio (squircle aluminio + barras esmeralda) en app, Dock, Launchpad, sidebar y favicon.
- [ ] Logo KAIA **solo** en facturas PDF.
- [ ] `.app` Intel `cputype=0x1000007`, `minos=12.0.0`, firmado ad-hoc.
- [ ] Instalador 1-clic funciona y refresca el icono (Ventura 13.7.8).
- [ ] Datos en `~/Library/Application Support/Contabilidad GroupKaia/MyFiles/`.
- [ ] Menú macOS: exportar/restaurar SQLite, abrir carpeta de datos, checkpoint al salir.

---

## Apéndice A — Palabras clave para el prompt de AI Studio

> Si AI Studio trabaja desde un único prompt, usar este bloque como semilla:

```
Construye un ERP de escritorio macOS «Contabilidad — Grupo KAIA» con:
- React 19.3.1 + Vite 8.4.1 + Tailwind 4.3.5 + TypeScript 7 (SPA en español,
  paleta #232323/#111111/#6E7174/#E7E5E5/#F9F9F9, Outfit + JetBrains Mono).
- Express 4.22.3 con 47 rutas JSON y autenticación Bearer HMAC-SHA256 (12 h),
  hash scrypt, IPFilter 5 intentos → 60 s, API keys fs_* para /api/v3.
- SQLite con adaptador dual node:sqlite → node-sqlite3-wasm 0.8.61 y 26 tablas
  (facturascripts.sqlite, WAL, foreign_keys).
- Motor fiscal español completo (IVA por buckets, recargo equivalencia, IRPF,
  suplidos, REBU, agencias de viajes, intracomunitario/reverse charge/export/import,
  classic vs price-adjusted, redondeo de retenciones) y asientos PGC automáticos
  (430/400/700/600/477/472/4751/572).
- Ciclo Presupuesto→Pedido→Albarán→Factura con stitch, rectificativas serie R,
  recibos por plazos y cobro con asiento.
- Módulos Dominios/Hosting (margen, renovaciones, alertas 30 días, D3) y
  Mantenimiento por bolsas de horas (informes PDF, facturación de exceso).
- PDFs propios (factura con logo KAIA embebido Flate 440×91, informe de horas,
  manual) sin librerías externas.
- Electron 40.10.2: servidor embebido en 127.0.0.1:0, ventana sandbox,
  menú español, backup/restore SQLite, datos en Application Support.
- Empresa: Vitest→node:test 25 pruebas (0 fallos), tsc 0 errores, build
  esbuild --format=cjs con esbuild ^0.28.2.
- Icono propio de contabilidad (aluminio cepillado + barras esmeralda); el
  logotipo corporativo KAIA se usa SOLO en las facturas de clientes.
```

---

*Fin del informe. Generado a partir del código fuente verificado de la versión 1.1.0 — 21.553 líneas, 44 ficheros, 47 rutas y 26 tablas.*
