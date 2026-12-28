import { app, BrowserWindow, Menu, shell } from 'electron';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createVitruveLocalMiddleware } from '../server/viteLocalBridge.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(APP_ROOT, 'dist');
const ICON_PATH = path.join(APP_ROOT, 'build', 'icon.png');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

let mainWindow = null;
let localServer = null;
let serverOrigin = '';

function isSafeHttpsUrl(rawUrl) {
  try {
    const u = new URL(String(rawUrl));
    return u.protocol === 'https:';
  } catch {
    return false;
  }
}

async function handleWorldBankProxy(req, res) {
  if (req.method !== 'GET') {
    res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Method Not Allowed' }));
    return;
  }
  const suffix = (req.url ?? '/api/wb').slice('/api/wb'.length) || '/';
  const targetUrl = `https://api.worldbank.org${suffix}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15_000);
  try {
    const upstream = await fetch(targetUrl, {
      method: 'GET',
      headers: { Accept: 'application/json', 'User-Agent': 'Vitruve-PPA-Desktop/1.6' },
      signal: controller.signal,
    });
    const body = Buffer.from(await upstream.arrayBuffer());
    res.writeHead(upstream.status, {
      'Content-Type': upstream.headers.get('content-type') || 'application/json; charset=utf-8',
      ...SECURITY_HEADERS,
    });
    res.end(body);
  } catch {
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8', ...SECURITY_HEADERS });
    res.end(JSON.stringify({ error: 'World Bank upstream unavailable' }));
  } finally {
    clearTimeout(timer);
  }
}

function serveStaticFile(req, res) {
  const urlObj = new URL(req.url ?? '/', 'http://127.0.0.1');
  let reqPath = decodeURIComponent(urlObj.pathname);
  if (reqPath === '/') reqPath = '/index.html';

  const normalized = path.normalize(reqPath).replace(/^([/\\])+/, '');
  let candidate = path.resolve(DIST_DIR, normalized);

  // Strict path traversal containment inside dist/
  if (candidate !== DIST_DIR && !candidate.startsWith(`${DIST_DIR}${path.sep}`)) {
    res.writeHead(403, SECURITY_HEADERS);
    res.end('Forbidden');
    return;
  }

  if (!fs.existsSync(candidate) || fs.statSync(candidate).isDirectory()) {
    // SPA fallback to dist/index.html
    candidate = path.join(DIST_DIR, 'index.html');
  }

  if (!fs.existsSync(candidate)) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
    res.end('Build frontend introuvable (dist/index.html).');
    return;
  }

  const ext = path.extname(candidate).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  const data = fs.readFileSync(candidate);
  res.writeHead(200, {
    'Content-Type': mime,
    'Content-Length': data.length,
    ...SECURITY_HEADERS,
  });
  res.end(data);
}

function startEmbeddedServer() {
  return new Promise((resolve, reject) => {
    const localBridge = createVitruveLocalMiddleware({
      onLaunchInstaller: async (filePath) => {
        const errMsg = await shell.openPath(filePath);
        if (errMsg) {
          throw new Error(errMsg);
        }
        // On Windows Setup.exe, quit the running app shortly after launching the installer so files can be replaced cleanly
        if (process.platform === 'win32' && filePath.toLowerCase().endsWith('-setup.exe')) {
          setTimeout(() => {
            app.quit();
          }, 1400);
        }
      },
    });
    const server = http.createServer((req, res) => {
      for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
        res.setHeader(k, v);
      }

      const urlStr = req.url ?? '/';
      if (urlStr.startsWith('/api/wb/')) {
        void handleWorldBankProxy(req, res);
        return;
      }

      if (urlStr.startsWith('/api/local/') || urlStr.startsWith('/api/v1/')) {
        void localBridge(req, res, () => {
          res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ ok: false, error: 'Route locale introuvable.' }));
        });
        return;
      }

      serveStaticFile(req, res);
    });

    server.on('error', reject);
    // Ephemeral port on strict loopback 127.0.0.1 (Windows, macOS, Linux)
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Impossible de démarrer le serveur local Vitruve.'));
        return;
      }
      localServer = server;
      serverOrigin = `http://127.0.0.1:${addr.port}`;
      resolve(serverOrigin);
    });
  });
}

function configureAppMenu() {
  if (process.platform === 'darwin') {
    const template = [
      {
        label: app.name,
        submenu: [
          { role: 'about', label: 'À propos de Vitruve PPA' },
          { type: 'separator' },
          { role: 'hide', label: 'Masquer Vitruve PPA' },
          { role: 'hideOthers' },
          { role: 'unhide' },
          { type: 'separator' },
          { role: 'quit', label: 'Quitter Vitruve PPA' },
        ],
      },
      {
        label: 'Édition',
        submenu: [
          { role: 'undo' },
          { role: 'redo' },
          { type: 'separator' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
          { role: 'selectAll' },
        ],
      },
      {
        label: 'Affichage',
        submenu: [
          { role: 'reload' },
          { role: 'resetZoom' },
          { role: 'zoomIn' },
          { role: 'zoomOut' },
          { type: 'separator' },
          { role: 'togglefullscreen' },
        ],
      },
      {
        label: 'Fenêtre',
        submenu: [{ role: 'minimize' }, { role: 'close' }],
      },
    ];
    Menu.setApplicationMenu(Menu.buildFromTemplate(template));
  } else {
    Menu.setApplicationMenu(null);
  }
}

async function createMainWindow() {
  const url = process.env.VITRUVE_DESKTOP_DEV_URL || (await startEmbeddedServer());
  if (process.env.VITRUVE_DESKTOP_DEV_URL) {
    serverOrigin = new URL(process.env.VITRUVE_DESKTOP_DEV_URL).origin;
  }

  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 960,
    minHeight: 640,
    title: 'Vitruve PPA · Observatoire du pouvoir d’achat',
    backgroundColor: '#0A0D12',
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

  // Security: open only verified HTTPS links in the user's external browser
  mainWindow.webContents.setWindowOpenHandler(({ url: targetUrl }) => {
    if (isSafeHttpsUrl(targetUrl)) {
      void shell.openExternal(targetUrl);
    }
    return { action: 'deny' };
  });

  // Security: prevent navigating the app window away from its local loopback origin
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    try {
      const targetOrigin = new URL(targetUrl).origin;
      if (targetOrigin !== serverOrigin) {
        event.preventDefault();
        if (isSafeHttpsUrl(targetUrl)) {
          void shell.openExternal(targetUrl);
        }
      }
    } catch {
      event.preventDefault();
    }
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  await mainWindow.loadURL(url);
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    configureAppMenu();
    void createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        void createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('will-quit', () => {
    if (localServer) {
      localServer.close();
      localServer = null;
    }
  });
}
