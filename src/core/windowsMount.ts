import { execFileSync, spawn, ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface WindowsMountDependencies {
  platform: NodeJS.Platform;
  isWindows: boolean;
  rcloneInstalled: boolean;
  rclonePath: string | null;
  rcloneNote: string;
  winFspInstalled: boolean;
  winFspNote: string;
  nativeMountSupported: boolean;
}

export interface RcloneConfigParams {
  port: number;
  username: string;
  obscuredPassword: string;
  remoteName?: string;
}

export interface RcloneMountArgsParams {
  configPath: string;
  driveLetter: string;
  cacheDir: string;
  cacheMaxSizeGb: number;
  remoteName?: string;
  volumeName?: string;
}

export interface WindowsMountScriptParams {
  port: number;
  driveLetter: string;
  username: string;
  obscuredPassword: string;
  cacheMaxSizeGb: number;
  cacheDir?: string | null;
}

export function normalizeDriveLetter(raw: string): string {
  const clean = String(raw || 'T')
    .trim()
    .toUpperCase()
    .replace(/[:\\/]+$/g, '');
  if (!/^[D-Z]$/.test(clean)) {
    throw new Error('Letra de unidade inválida. Escolha entre D e Z.');
  }
  return clean;
}

export function sanitizeSafeIdentifier(raw: string, fallback = 'teledisco'): string {
  const cleaned = String(raw || '').trim();
  if (!/^[a-zA-Z0-9._-]+$/.test(cleaned)) {
    return fallback;
  }
  return cleaned;
}

export function sanitizeObscuredPass(raw: string): string {
  const cleaned = String(raw || '').trim();
  if (!/^[A-Za-z0-9_-]+$/.test(cleaned)) {
    throw new Error('Senha WebDAV ofuscada inválida.');
  }
  return cleaned;
}

export function isWindowsAbsoluteDrivePath(raw?: string | null): boolean {
  if (!raw) return false;
  return /^[A-Za-z]:[\\/]/.test(raw.trim());
}

export function sanitizeWindowsCacheDir(raw: string | null | undefined, driveLetter: string): string {
  const letter = normalizeDriveLetter(driveLetter);
  const candidate = String(raw || '').trim().replace(/[\r\n"'`$;&|<>]/g, '');
  if (!isWindowsAbsoluteDrivePath(candidate)) {
    return '%LOCALAPPDATA%\\TeleDisco\\cache';
  }
  if (candidate.toUpperCase().startsWith(`${letter}:`)) {
    throw new Error(
      `A pasta de cache não pode ficar dentro da própria unidade virtual (${letter}:\\).`
    );
  }
  return candidate;
}

export function buildRcloneConfig(params: RcloneConfigParams): string {
  const port = Math.trunc(params.port);
  if (!Number.isFinite(port) || port < 1 || port > 65535) {
    throw new Error('Porta HTTP inválida para configuração rclone.');
  }
  const remoteName = sanitizeSafeIdentifier(params.remoteName || 'teledisco', 'teledisco');
  const username = sanitizeSafeIdentifier(params.username, 'teledisco');
  const obscuredPass = sanitizeObscuredPass(params.obscuredPassword);

  return [
    `[${remoteName}]`,
    'type = webdav',
    `url = http://127.0.0.1:${port}/webdav/`,
    'vendor = other',
    `user = ${username}`,
    `pass = ${obscuredPass}`,
    '',
  ].join('\n');
}

export function buildRcloneMountArgs(params: RcloneMountArgsParams): string[] {
  const letter = normalizeDriveLetter(params.driveLetter);
  const remoteName = sanitizeSafeIdentifier(params.remoteName || 'teledisco', 'teledisco');
  const rawCacheTrimmed = String(params.cacheDir || '').trim();
  const resolvedConfigPath = path.resolve(params.configPath);
  const resolvedCacheDir = path.resolve(rawCacheTrimmed);

  if (
    rawCacheTrimmed.toUpperCase().startsWith(`${letter}:`) ||
    resolvedCacheDir.toUpperCase().startsWith(`${letter}:`)
  ) {
    throw new Error(
      `A pasta de cache não pode ficar dentro da própria unidade virtual (${letter}:\\).`
    );
  }

  const maxGb = Math.max(1, Math.min(500, Math.round(params.cacheMaxSizeGb || 10)));
  const volName = String(params.volumeName || 'TeleDisco (1 PB)').replace(/[\r\n]/g, ' ').trim();

  return [
    'mount',
    `${remoteName}:`,
    `${letter}:`,
    '--config',
    resolvedConfigPath,
    '--vfs-cache-mode',
    'full',
    '--vfs-cache-max-size',
    `${maxGb}G`,
    '--cache-dir',
    resolvedCacheDir,
    '--volname',
    volName,
    '--dir-cache-time',
    '15s',
    '--poll-interval',
    '15s',
    '--vfs-read-chunk-size',
    '16M',
    '--vfs-read-chunk-size-limit',
    '128M',
    '--network-mode',
    '--no-console',
  ];
}

export function buildWindowsMountPowerShellScript(params: WindowsMountScriptParams): string {
  const port = Math.trunc(params.port);
  if (!Number.isFinite(port) || port < 1 || port > 65535) {
    throw new Error('Porta HTTP inválida.');
  }
  const letter = normalizeDriveLetter(params.driveLetter);
  const username = sanitizeSafeIdentifier(params.username, 'teledisco');
  const obscuredPass = sanitizeObscuredPass(params.obscuredPassword);
  const maxGb = Math.max(1, Math.min(500, Math.round(params.cacheMaxSizeGb || 10)));
  const winCacheRaw = sanitizeWindowsCacheDir(params.cacheDir, letter);
  const psCacheExpr =
    winCacheRaw === '%LOCALAPPDATA%\\TeleDisco\\cache'
      ? 'Join-Path $env:LOCALAPPDATA "TeleDisco\\cache"'
      : `'${winCacheRaw.replace(/'/g, "''")}'`;

  const rcloneConf = buildRcloneConfig({
    port,
    username,
    obscuredPassword: obscuredPass,
  }).trimEnd();

  return [
    '$ErrorActionPreference = "Stop"',
    'Write-Host "=== TeleDisco — Montagem da Unidade Virtual no Windows Explorer ===" -ForegroundColor Cyan',
    '',
    '# 1. Verificar WinFsp',
    '$winFspDlls = @(',
    '  "${env:ProgramFiles(x86)}\\WinFsp\\bin\\winfsp-x64.dll",',
    '  "$env:ProgramFiles\\WinFsp\\bin\\winfsp-x64.dll"',
    ')',
    '$hasWinFsp = $winFspDlls | Where-Object { Test-Path $_ } | Select-Object -First 1',
    'if (-not $hasWinFsp) {',
    '  Write-Host "WinFsp nao encontrado. Instalando via winget..." -ForegroundColor Yellow',
    '  winget install --id WinFsp.WinFsp --accept-package-agreements --accept-source-agreements',
    '}',
    '',
    '# 2. Verificar rclone',
    '$rcloneCmd = Get-Command rclone -ErrorAction SilentlyContinue',
    'if (-not $rcloneCmd) {',
    '  $fallbackRclone = @("$env:LOCALAPPDATA\\Microsoft\\WinGet\\Links\\rclone.exe", "C:\\rclone\\rclone.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1',
    '  if (-not $fallbackRclone) {',
    '    Write-Host "rclone nao encontrado. Instalando via winget..." -ForegroundColor Yellow',
    '    winget install --id Rclone.Rclone --accept-package-agreements --accept-source-agreements',
    '    $env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")',
    '    $rcloneCmd = Get-Command rclone -ErrorAction SilentlyContinue',
    '  } else {',
    '    $rcloneExe = $fallbackRclone',
    '  }',
    '} else {',
    '  $rcloneExe = $rcloneCmd.Source',
    '}',
    'if (-not $rcloneExe) { $rcloneExe = "rclone" }',
    '',
    '# 3. Verificar se o servidor TeleDisco local esta ativo',
    `try {`,
    `  $null = Invoke-WebRequest -Uri "http://127.0.0.1:${port}/api/state" -UseBasicParsing -TimeoutSec 3`,
    `} catch {`,
    `  Write-Warning "Servidor TeleDisco nao respondeu em http://127.0.0.1:${port}. Inicie o TeleDisco neste PC primeiro."`,
    `}`,
    '',
    '# 4. Gravar configuracao segura do rclone',
    '$baseDir = Join-Path $env:LOCALAPPDATA "TeleDisco"',
    '$cacheDir = ' + psCacheExpr,
    'New-Item -ItemType Directory -Force -Path $baseDir | Out-Null',
    'New-Item -ItemType Directory -Force -Path $cacheDir | Out-Null',
    '$configPath = Join-Path $baseDir "rclone.conf"',
    "$configContent = @'",
    rcloneConf,
    "'@",
    'Set-Content -Path $configPath -Value $configContent -Encoding ASCII',
    '',
    `# 5. Montar unidade ${letter}:\\ no Windows Explorer`,
    `Write-Host "Montando TeleDisco em ${letter}:\\ ... (Feche esta janela ou pressione Ctrl+C para desmontar)" -ForegroundColor Green`,
    `& $rcloneExe mount teledisco: "${letter}:" --config $configPath --vfs-cache-mode full --vfs-cache-max-size ${maxGb}G --cache-dir $cacheDir --volname "TeleDisco (1 PB)" --dir-cache-time 15s --poll-interval 15s --vfs-read-chunk-size 16M --vfs-read-chunk-size-limit 128M --network-mode`,
    '',
  ].join('\r\n');
}

export function buildWindowsLauncherBatchScript(params: {
  port: number;
  driveLetter: string;
}): string {
  const port = Math.trunc(params.port);
  if (!Number.isFinite(port) || port < 1 || port > 65535) {
    throw new Error('Porta HTTP inválida.');
  }
  const letter = normalizeDriveLetter(params.driveLetter);

  return [
    '@echo off',
    'setlocal',
    'title TeleDisco Windows Launcher',
    'echo === Iniciando TeleDisco + Unidade Virtual (' + letter + ':\\) ===',
    'cd /d "%~dp0"',
    'if exist "package.json" (',
    '  echo Verificando servidor local TeleDisco na porta ' + port + '...',
    '  powershell -NoProfile -Command "try { Invoke-WebRequest -Uri http://127.0.0.1:' +
      port +
      '/api/state -UseBasicParsing -TimeoutSec 2 | Out-Null; exit 0 } catch { exit 1 }"',
    '  if errorlevel 1 (',
    '    start "TeleDisco Server" cmd /c "npm start || npx tsx server.ts"',
    '    timeout /t 4 /nobreak >nul',
    '  )',
    ')',
    'if exist "montar-teledisco-windows.ps1" (',
    '  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0montar-teledisco-windows.ps1"',
    ') else (',
    '  echo Baixe o arquivo montar-teledisco-windows.ps1 na aba Disco HD do TeleDisco e coloque na mesma pasta.',
    '  pause',
    ')',
    '',
  ].join('\r\n');
}

function findRcloneExecutable(platform: NodeJS.Platform): string | null {
  const envPath = process.env.RCLONE_PATH?.trim();
  if (envPath && fs.existsSync(envPath)) {
    return envPath;
  }

  const candidates: string[] =
    platform === 'win32'
      ? [
          path.join(process.cwd(), 'bin', 'rclone.exe'),
          'C:\\rclone\\rclone.exe',
          path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links', 'rclone.exe'),
          path.join(process.env.LOCALAPPDATA || '', 'TeleDisco', 'rclone.exe'),
          path.join(process.env.ProgramFiles || 'C:\\Program Files', 'rclone', 'rclone.exe'),
        ]
      : [
          path.join(process.cwd(), 'bin', 'rclone'),
          '/usr/bin/rclone',
          '/usr/local/bin/rclone',
        ];

  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }

  try {
    const cmd = platform === 'win32' ? 'where' : 'which';
    const out = execFileSync(cmd, ['rclone'], {
      shell: false,
      stdio: ['ignore', 'pipe', 'ignore'],
      encoding: 'utf8',
      timeout: 2000,
    });
    const firstLine = out.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
    if (firstLine && fs.existsSync(firstLine)) {
      return firstLine;
    }
  } catch {
    // rclone not found on PATH
  }

  return null;
}

function checkWinFspInstalled(platform: NodeJS.Platform): boolean {
  if (platform !== 'win32') return false;

  const dllPaths = [
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'WinFsp', 'bin', 'winfsp-x64.dll'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'WinFsp', 'bin', 'winfsp-x64.dll'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'WinFsp', 'bin', 'winfsp-x86.dll'),
  ];
  if (dllPaths.some((p) => fs.existsSync(p))) {
    return true;
  }

  try {
    execFileSync('reg', ['query', 'HKLM\\SOFTWARE\\WinFsp'], {
      shell: false,
      stdio: ['ignore', 'ignore', 'ignore'],
      timeout: 2000,
    });
    return true;
  } catch {
    return false;
  }
}

export function detectWindowsMountDependencies(
  platform: NodeJS.Platform = process.platform
): WindowsMountDependencies {
  const isWindows = platform === 'win32';
  const rclonePath = findRcloneExecutable(platform);
  const rcloneInstalled = Boolean(rclonePath);
  const winFspInstalled = checkWinFspInstalled(platform);
  const nativeMountSupported = isWindows && rcloneInstalled && winFspInstalled;

  const winFspNote = !isWindows
    ? 'Exclusivo do Windows (driver para criar unidade T:\\). Use o script Windows quando rodar este servidor no seu PC.'
    : winFspInstalled
    ? 'Driver WinFsp detectado e pronto para montar letras de unidade no Windows Explorer.'
    : 'WinFsp não detectado no Windows. Instale via winget (WinFsp.WinFsp) ou use o script montador.';

  const rcloneNote = !isWindows
    ? rcloneInstalled
      ? `rclone detectado em ${rclonePath} (servidor WebDAV pronto; letra T:\\ requer execução local no Windows).`
      : 'Servidor WebDAV pronto; no Windows PC, baixe o montador automático para conectar rclone + WinFsp.'
    : rcloneInstalled
    ? `rclone detectado (${rclonePath}) e pronto para montagem automática no Windows Explorer.`
    : 'rclone.exe não encontrado no PATH. Instale via winget (Rclone.Rclone) ou use o script montador.';

  return {
    platform,
    isWindows,
    rcloneInstalled,
    rclonePath,
    rcloneNote,
    winFspInstalled,
    winFspNote,
    nativeMountSupported,
  };
}

export class WindowsNativeMountManager {
  private child: ChildProcess | null = null;
  private mountedLetter: string | null = null;
  private lastError: string | null = null;

  getStatus(): {
    active: boolean;
    pid: number | null;
    driveLetter: string | null;
    error: string | null;
  } {
    const active = Boolean(this.child && this.child.exitCode === null && !this.child.killed);
    return {
      active,
      pid: active && this.child?.pid ? this.child.pid : null,
      driveLetter: active ? this.mountedLetter : null,
      error: this.lastError,
    };
  }

  startMount(params: {
    rclonePath: string;
    configDir: string;
    port: number;
    username: string;
    obscuredPassword: string;
    driveLetter: string;
    cacheDir?: string | null;
    cacheMaxSizeGb: number;
    onLog?: (level: 'info' | 'warning' | 'error', msg: string) => void;
  }): { ok: boolean; pid: number | null; error?: string } {
    this.stopMount();

    const letter = normalizeDriveLetter(params.driveLetter);
    if (!fs.existsSync(params.configDir)) {
      fs.mkdirSync(params.configDir, { recursive: true, mode: 0o700 });
    }

    const configPath = path.join(params.configDir, 'rclone.conf');
    const configContent = buildRcloneConfig({
      port: params.port,
      username: params.username,
      obscuredPassword: params.obscuredPassword,
    });
    fs.writeFileSync(configPath, configContent, { mode: 0o600 });

    const defaultWinCache = path.join(
      process.env.LOCALAPPDATA || os.tmpdir(),
      'TeleDisco',
      'rclone-cache'
    );
    const effectiveCacheDir = isWindowsAbsoluteDrivePath(params.cacheDir)
      ? path.resolve(params.cacheDir!)
      : defaultWinCache;
    if (!fs.existsSync(effectiveCacheDir)) {
      fs.mkdirSync(effectiveCacheDir, { recursive: true });
    }

    const args = buildRcloneMountArgs({
      configPath,
      driveLetter: letter,
      cacheDir: effectiveCacheDir,
      cacheMaxSizeGb: params.cacheMaxSizeGb,
    });

    try {
      const child = spawn(params.rclonePath, args, {
        shell: false,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      this.child = child;
      this.mountedLetter = letter;
      this.lastError = null;

      child.stderr?.on('data', (chunk: Buffer) => {
        const text = chunk.toString('utf8').trim();
        if (text && /error|fatal|failed/i.test(text)) {
          this.lastError = text.slice(0, 300);
          params.onLog?.('warning', `rclone (${letter}:): ${this.lastError}`);
        }
      });

      child.on('exit', (code) => {
        if (this.child === child) {
          this.child = null;
          if (code && code !== 0) {
            this.lastError = `rclone encerrou com código ${code}.`;
            params.onLog?.('warning', `Montagem Windows (${letter}:) encerrada (código ${code}).`);
          }
          this.mountedLetter = null;
        }
      });

      child.on('error', (err) => {
        this.lastError = err.message;
        params.onLog?.('error', `Falha ao iniciar rclone mount: ${err.message}`);
      });

      params.onLog?.('info', `Unidade ${letter}:\\ montada no Windows Explorer via WinFsp + rclone.`);
      return { ok: true, pid: child.pid ?? null };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.lastError = msg;
      return { ok: false, pid: null, error: msg };
    }
  }

  stopMount(): void {
    if (!this.child) {
      this.mountedLetter = null;
      return;
    }
    const target = this.child;
    this.child = null;
    this.mountedLetter = null;
    try {
      target.kill();
    } catch {
      // Ignore already exited child
    }
  }
}
