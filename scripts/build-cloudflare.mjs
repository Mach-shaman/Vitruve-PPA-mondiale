#!/usr/bin/env node
/**
 * Builds the Cloudflare Build Output Specification (.cloudflare/output/v0/)
 * from Vite's dist/ + worker/index.ts so `cf deploy --prebuilt` works cleanly
 * without needing Node 22.19+ or Wrangler.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(ROOT, '.cloudflare', 'output', 'v0');
const DEF = path.join(OUT, 'workers', 'default');
const ASSETS_OUT = path.join(DEF, 'assets');
const BUNDLE_OUT = path.join(DEF, 'bundle');

function readLocalWorkerName() {
  const devVarsPath = path.join(ROOT, '.dev.vars');
  if (!fs.existsSync(devVarsPath)) return '';
  for (const line of fs.readFileSync(devVarsPath, 'utf8').split(/\r?\n/)) {
    const m = /^CF_WORKER_NAME=(.+)$/.exec(line.trim());
    if (m) return m[1].trim().replace(/^["']|["']$/g, '');
  }
  return '';
}

const WORKER_NAME = process.env.CF_WORKER_NAME || readLocalWorkerName() || 'vitruve-ppa';

if (!fs.existsSync(path.join(DIST, 'index.html'))) {
  console.error('dist/index.html introuvable — lancez "npm run build" avant ce script.');
  process.exit(1);
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(ASSETS_OUT, { recursive: true });
fs.mkdirSync(BUNDLE_OUT, { recursive: true });

// Exclude unused legacy Blender/3D scratch folders so edge upload stays <2 MB
const EXCLUDED_DIRS = new Set(['geometry', 'models', 'textures']);
function copyClean(srcDir, dstDir) {
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (EXCLUDED_DIRS.has(entry.name)) continue;
      const nextDst = path.join(dstDir, entry.name);
      fs.mkdirSync(nextDst, { recursive: true });
      copyClean(path.join(srcDir, entry.name), nextDst);
    } else {
      fs.copyFileSync(path.join(srcDir, entry.name), path.join(dstDir, entry.name));
    }
  }
}
copyClean(DIST, ASSETS_OUT);

// Sanity check: every /assets/* referenced by dist/index.html must exist in ASSETS_OUT
const indexHtml = fs.readFileSync(path.join(ASSETS_OUT, 'index.html'), 'utf8');
for (const m of indexHtml.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)) {
  const rel = m[1].replace(/^\//, '');
  const full = path.join(ASSETS_OUT, rel);
  if (!fs.existsSync(full)) {
    console.error(`Asset manquant dans le bundle Cloudflare : ${m[1]}`);
    process.exit(1);
  }
}

const workerJs = `const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
};

async function handleWorldBankProxy(request, url) {
  if (request.method !== 'GET') {
    return Response.json({ error: 'Method Not Allowed' }, { status: 405, headers: SECURITY_HEADERS });
  }
  const suffix = url.pathname.slice('/api/wb'.length) + url.search;
  if (!suffix.startsWith('/v2/')) {
    return Response.json({ error: 'Forbidden World Bank path' }, { status: 403, headers: SECURITY_HEADERS });
  }
  try {
    const upstream = await fetch('https://api.worldbank.org' + suffix, {
      method: 'GET',
      headers: { Accept: 'application/json', 'User-Agent': 'Vitruve-PPA-Cloudflare/1.8' },
    });
    const headers = new Headers(SECURITY_HEADERS);
    headers.set('Content-Type', upstream.headers.get('content-type') || 'application/json; charset=utf-8');
    headers.set('Cache-Control', 'public, max-age=1800');
    return new Response(upstream.body, { status: upstream.status, headers });
  } catch {
    return Response.json({ error: 'World Bank upstream unavailable' }, { status: 502, headers: SECURITY_HEADERS });
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.hostname === 'www.vitruveppa.app') {
      url.hostname = 'vitruveppa.app';
      return Response.redirect(url.toString(), 301);
    }
    if (url.pathname.startsWith('/api/wb/')) {
      return handleWorldBankProxy(request, url);
    }
    const assetRes = await env.ASSETS.fetch(request);
    const headers = new Headers(assetRes.headers);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
      if (!headers.has(k)) headers.set(k, v);
    }
    if (assetRes.status >= 400) {
      headers.set('Cache-Control', 'no-store');
    } else if (url.pathname === '/' || url.pathname === '/index.html') {
      headers.set('Cache-Control', 'no-cache, must-revalidate');
    } else if (url.pathname.startsWith('/assets/')) {
      headers.set('Cache-Control', 'public, max-age=86400');
    }
    return new Response(assetRes.body, {
      status: assetRes.status,
      statusText: assetRes.statusText,
      headers,
    });
  },
};
`;

fs.writeFileSync(path.join(BUNDLE_OUT, 'index.mjs'), workerJs, 'utf8');
fs.writeFileSync(
  path.join(OUT, 'config.json'),
  JSON.stringify({ buildContext: { isPreview: false } }, null, 2),
  'utf8',
);
fs.writeFileSync(
  path.join(DEF, 'worker.config.json'),
  JSON.stringify(
    {
      name: WORKER_NAME,
      compatibilityDate: '2026-12-31',
      observability: {
        enabled: true,
        logs: { enabled: true },
        traces: { enabled: true, headSamplingRate: 0.1 },
      },
      assets: {
        notFoundHandling: 'none',
        runWorkerFirst: ['/api/wb/*'],
      },
      env: {
        ASSETS: { type: 'assets' },
      },
      domains: ['vitruveppa.app', 'www.vitruveppa.app'],
      manifest: {
        type: 'complete',
        mainModule: 'index.mjs',
        modules: {
          'index.mjs': { type: 'esm' },
        },
      },
    },
    null,
    2,
  ),
  'utf8',
);
console.log(`Cloudflare prebuilt ready for "${WORKER_NAME}" at ${OUT}`);
