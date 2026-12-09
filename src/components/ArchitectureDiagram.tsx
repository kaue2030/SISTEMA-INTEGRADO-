import { useState } from 'react';
import { GitBranch, Server, ShieldAlert, Cpu, Database, Layers } from 'lucide-react';

interface ArchNode {
  id: string;
  label: string;
  subtitle: string;
  layer: 'Portal externo' | 'Front Controller y Kernel' | 'Capa MVC' | 'Motor de negocio y cola';
  files: string[];
  details: string;
  tag: 'HECHO' | 'INFERENCIA' | 'DESCONOCIDO';
}

const ARCH_NODES: ArchNode[] = [
  {
    id: 'portal',
    label: 'Portal facturascripts.com',
    subtitle: 'Apache 2.4.71 (Debian) · HTTP/2',
    layer: 'Portal externo',
    files: ['instalar-hosting.html:1615-2211', 'requisitos-917.html:3061-3068'],
    details: 'Sirve la guía de instalación en 5 pasos, enlaza /DownloadBuild/1/stable, gestiona cookies vía POST /CookieController e integra vídeos <lite-youtube> y afiliados.',
    tag: 'HECHO',
  },
  {
    id: 'kernel',
    label: 'index.php y Core/Kernel.php',
    subtitle: 'Router frontal y arranque',
    layer: 'Front Controller y Kernel',
    files: ['index.php', 'Core/Kernel.php:518-650', 'htaccess-sample'],
    details: 'Carga autoloader de Composer. Si falta config.php fuerza "/" hacia Installer.php (L589); si existe, fusiona rutas predeterminadas (/cron, /deploy, /api, /Files) con MyFiles/routes.json.',
    tag: 'HECHO',
  },
  {
    id: 'installer',
    label: 'Installer.php y Deploy.php',
    subtitle: 'Provisión y Dinamic/',
    layer: 'Front Controller y Kernel',
    files: ['Core/Controller/Installer.php:95-468', 'Core/Controller/Deploy.php:53-71'],
    details: 'Valida extensiones PhpExtensions::REQUIRED, crea BD MySQL/PostgreSQL, escribe config.php (con GTM opt-in) y crea admin/admin. Deploy reconstruye Dinamic/ si no existe.',
    tag: 'HECHO',
  },
  {
    id: 'controllers',
    label: '112 Controladores MVC',
    subtitle: 'Web, API REST y Ficheros',
    layer: 'Capa MVC',
    files: ['Core/Controller/*.php', 'Core/XMLView/*.xml (131)', 'Core/View/**/*.twig (62)'],
    details: '30 admin, 18 ventas, 18 contabilidad, 12 almacén, 11 compras, 2 informes y 21 sin menú (11 endpoints API, Cron, Deploy, Files, Myfiles, Installer, Login).',
    tag: 'HECHO',
  },
  {
    id: 'math',
    label: 'Motor Fiscal y Lógica Core/Lib',
    subtitle: 'Calculator · ModSpain · Riesgo',
    layer: 'Motor de negocio y cola',
    files: [
      'Core/Lib/Calculator.php',
      'Core/Mod/CalculatorModSpain.php',
      'Core/Lib/ReceiptGenerator.php',
      'Core/Lib/CustomerRiskTools.php',
      'Core/Lib/FiscalNumberValidator.php',
    ],
    details: 'Calcula cascadas de descuento, bloques IVA/RE/IRPF, régimen REBU/agencias, autorepercusión AIB/ISP, generación de hasta 100 recibos, riesgo vivo y validación DNI/NIE/CIF.',
    tag: 'HECHO',
  },
  {
    id: 'data',
    label: '120 Modelos, 83 Tablas y WorkQueue',
    subtitle: 'MySQL/MariaDB · PostgreSQL · Cron',
    layer: 'Motor de negocio y cola',
    files: ['Core/Model/*.php', 'Core/Table/*.xml', 'Core/Controller/Cron.php', 'Core/WorkQueue.php'],
    details: 'Persistencia ORM sobre SQL con verificación de tipos/claves foráneas y cola de trabajos asíncrona invocada mediante /cron.',
    tag: 'HECHO',
  },
];

const MERMAID_SOURCE = `flowchart TD
  U[Navegador / Hosting] -->|GET /instalar-hosting| PORTAL[facturascripts.com Apache 2.4.71]
  PORTAL -->|POST AJAX| COOK[/CookieController]
  PORTAL -->|GET /DownloadBuild/1/stable| ZIP[CORE-2026.72.zip 9.03 MB]
  ZIP -->|Descompresión FTP| IDX[index.php -> Core/Kernel.php]
  IDX -->|Sin config.php| INST[Core/Controller/Installer.php]
  IDX -->|Con config.php| ROUTE[Router + MyFiles/routes.json]
  ROUTE --> CTRL[112 Controladores + 131 XMLView + 62 Twig]
  CTRL --> CALC[Calculator + CalculatorModSpain + ReceiptGenerator]
  CTRL --> MOD[120 Modelos -> 83 Tablas SQL]
  ROUTE --> CRON[/cron -> Cron.php -> WorkQueue]`;

export default function ArchitectureDiagram() {
  const [selectedId, setSelectedId] = useState<string>('kernel');
  const [showMermaid, setShowMermaid] = useState(false);

  const selected = ARCH_NODES.find((n) => n.id === selectedId) ?? ARCH_NODES[0];

  return (
    <div className="space-y-6">
      <div className="bg-[#F9F9F9] border border-[#D5D3D3] rounded-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#E7E5E5]">
          <div>
            <h2 className="text-lg font-semibold text-[#232323]">Topología de Portal y Núcleo CORE 2026.72</h2>
            <p className="text-sm text-[#6E7174] mt-1">
              Selecciona un componente en el mapa para inspeccionar sus archivos fuente y responsabilidades verificadas.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowMermaid((prev) => !prev)}
            className="px-3.5 py-2 text-xs font-medium text-[#232323] bg-[#E7E5E5]/70 hover:bg-[#E7E5E5] border border-[#D5D3D3] rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            {showMermaid ? 'Ver mapa interactivo' : 'Ver código Mermaid'}
          </button>
        </div>

        {showMermaid ? (
          <pre className="mt-5 p-4 bg-[#232323] text-[#F9F9F9] rounded-md text-xs font-mono overflow-x-auto leading-relaxed">
            {MERMAID_SOURCE}
          </pre>
        ) : (
          <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {ARCH_NODES.map((node) => {
                  const isActive = node.id === selectedId;
                  const Icon =
                    node.id === 'portal'
                      ? Server
                      : node.id === 'kernel'
                        ? GitBranch
                        : node.id === 'installer'
                          ? ShieldAlert
                          : node.id === 'controllers'
                            ? Layers
                            : node.id === 'math'
                              ? Cpu
                              : Database;
                  return (
                    <button
                      key={node.id}
                      type="button"
                      onClick={() => setSelectedId(node.id)}
                      className={`text-left p-4 rounded-lg border transition-colors ${
                        isActive
                          ? 'bg-[#232323] text-[#F9F9F9] border-[#232323]'
                          : 'bg-white text-[#232323] border-[#D5D3D3] hover:bg-[#E7E5E5]/35'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-xs font-medium ${isActive ? 'text-[#E7E5E5]' : 'text-[#6E7174]'}`}>
                          {node.layer}
                        </span>
                        <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#F9F9F9]' : 'text-[#6E7174]'}`} />
                      </div>
                      <div className="mt-1.5 text-sm font-semibold">{node.label}</div>
                      <div className={`mt-1 text-xs ${isActive ? 'text-[#E7E5E5]' : 'text-[#6E7174]'}`}>
                        {node.subtitle}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 pt-4 border-t border-[#E7E5E5] flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#6E7174]">
                <span className="font-medium text-[#232323]">Conexión principal:</span>
                <span>Portal /DownloadBuild/1/stable</span>
                <span aria-hidden="true">→</span>
                <span>CORE-2026.72.zip</span>
                <span aria-hidden="true">→</span>
                <span>index.php / Kernel</span>
                <span aria-hidden="true">→</span>
                <span>Installer o 112 Controladores</span>
                <span aria-hidden="true">→</span>
                <span>Core/Lib + SQL</span>
              </div>
            </div>

            <div className="lg:col-span-5 bg-[#E7E5E5]/45 border border-[#D5D3D3] rounded-lg p-5">
              <div className="flex items-center gap-2 text-xs text-[#6E7174]">
                <span className="font-semibold text-[#111111]">{selected.tag}</span>
                <span aria-hidden="true">·</span>
                <span className="text-[#232323]">{selected.layer}</span>
              </div>
              <h3 className="mt-2 text-base font-semibold text-[#232323]">{selected.label}</h3>
              <p className="mt-2 text-sm text-[#232323] leading-relaxed">{selected.details}</p>
              <div className="mt-4 pt-4 border-t border-[#D5D3D3]">
                <div className="text-xs font-medium text-[#6E7174] mb-2">Evidencia en código</div>
                <ul className="space-y-1.5">
                  {selected.files.map((file) => (
                    <li key={file} className="text-xs font-mono text-[#232323]">
                      {file}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
