const { app, BrowserWindow, shell, dialog } = require('electron');
const { spawn } = require('node:child_process');
const net = require('node:net');
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');

let server;
let window;
let quitting = false;

function availablePort() {
  return new Promise((resolve, reject) => {
    const socket = net.createServer();
    socket.once('error', reject);
    socket.listen(0, '127.0.0.1', () => {
      const port = socket.address().port;
      socket.close(() => resolve(port));
    });
  });
}

function waitForServer(port) {
  return new Promise((resolve, reject) => {
    const deadline = Date.now() + 30000;
    const attempt = () => {
      if (!server || server.exitCode !== null) return reject(new Error('El servidor local se cerró inesperadamente.'));
      const request = http.get(`http://127.0.0.1:${port}/`, res => {
        res.resume();
        if (res.statusCode === 200) resolve();
        else retry();
      });
      request.on('error', retry);
      request.setTimeout(1000, () => request.destroy());
    };
    const retry = () => {
      if (Date.now() >= deadline) reject(new Error('El servidor local no respondió a tiempo.'));
      else setTimeout(attempt, 250);
    };
    attempt();
  });
}

async function start() {
  const port = await availablePort();
  const resourceDir = app.getAppPath();
  const dataDir = app.getPath('userData');
  fs.mkdirSync(dataDir, { recursive: true });
  server = spawn(process.execPath, [path.join(resourceDir, 'desktop', 'server.mjs')], {
    cwd: dataDir,
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', NODE_ENV: 'production', HOST: '127.0.0.1', PORT: String(port), APP_RESOURCE_DIR: resourceDir },
    stdio: 'ignore',
  });
  server.on('error', error => {
    if (!quitting) dialog.showErrorBox('Error del servidor', error.message);
  });
  server.on('exit', () => {
    if (!quitting && window) {
      dialog.showErrorBox('Servidor detenido', 'El servidor local se cerró. Reinicia la aplicación.');
      app.quit();
    }
  });
  await waitForServer(port);
  const origin = `http://127.0.0.1:${port}`;
  window = new BrowserWindow({
    width: 1440, height: 900, minWidth: 900, minHeight: 600,
    title: 'Sistema Integrado',
    backgroundColor: '#101218',
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
  });
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event, url) => {
    if (new URL(url).origin !== origin) {
      event.preventDefault();
      if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    }
  });
  await window.loadURL(origin);
}

app.whenReady().then(start).catch(error => {
  dialog.showErrorBox('No se pudo iniciar Sistema Integrado', error.message);
  app.quit();
});
app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => {
  quitting = true;
  if (server) server.kill();
});
