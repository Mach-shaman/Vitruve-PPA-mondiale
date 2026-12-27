import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  PROJECT_ROOT,
  getCountryProfile,
  getMacroRegimes,
  getPpaRanking,
  getSdrRanking,
} from './vitruve-data.mjs';

const execFileAsync = promisify(execFile);

const MAX_BODY_BYTES = 512 * 1024; // 512 KB cap to prevent local memory DoS
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

function isLoopbackHostHeader(hostHeader) {
  if (!hostHeader) return true;
  const raw = String(hostHeader).trim().toLowerCase();
  if (raw.startsWith('[')) {
    const endIdx = raw.indexOf(']');
    if (endIdx === -1) return false;
    const host = raw.slice(0, endIdx + 1);
    const portPart = raw.slice(endIdx + 1);
    return LOOPBACK_HOSTS.has(host) && (portPart === '' || /^:\d{1,5}$/.test(portPart));
  }
  const parts = raw.split(':');
  if (parts.length > 2) return false;
  const [host, portPart] = parts;
  return LOOPBACK_HOSTS.has(host) && (parts.length === 1 || /^\d{1,5}$/.test(portPart));
}

function isAllowedLocalOrigin(originHeader) {
  if (!originHeader) return true;
  const raw = String(originHeader).trim();
  if (raw === 'tauri://localhost' || raw === 'https://tauri.localhost') return true;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    return LOOPBACK_HOSTS.has(u.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function isPrivateOrMetadataHost(hostname) {
  const h = String(hostname ?? '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (!h) return true;
  if (h === 'metadata.google.internal' || h === 'metadata' || h === '0.0.0.0' || h === '::') {
    return true;
  }
  if (/^169\.254\./.test(h) || /^fe80:/i.test(h)) return true;
  return false;
}

function isRfc1918OrLoopback(hostname) {
  const h = String(hostname ?? '').trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (LOOPBACK_HOSTS.has(h) || h.endsWith('.local')) return true;
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(h)) return true;
  if (/^(fc|fd)[0-9a-f]{2}:/i.test(h)) return true;
  return false;
}

function assertSafeOutboundUrl(rawUrl, { allowLocalhostHttp = false, label = 'URL' } = {}) {
  let trimmed = String(rawUrl ?? '').trim();
  while (trimmed.endsWith('/')) trimmed = trimmed.slice(0, -1);
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`${label} invalide.`);
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`${label} invalide (protocole autorisé : https://).`);
  }
  if (isPrivateOrMetadataHost(parsed.hostname)) {
    throw new Error(`${label} bloquée pour raison de sécurité (adresse réservée).`);
  }
  const isLocal = LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
  if (allowLocalhostHttp) {
    if (parsed.protocol === 'http:' && !isLocal) {
      throw new Error(
        `${label} : HTTP en clair autorisé uniquement en local (127.0.0.1 / localhost). Utilisez https:// pour un serveur distant.`,
      );
    }
  } else {
    if (parsed.protocol !== 'https:') {
      throw new Error(`${label} : protocole https:// obligatoire.`);
    }
    if (isRfc1918OrLoopback(parsed.hostname)) {
      throw new Error(`${label} bloquée (adresse réseau locale ou privée non autorisée).`);
    }
  }
  return { url: trimmed, parsed };
}

function sanitizeExternalHttpsUrl(rawUrl) {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(String(rawUrl).trim());
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let aborted = false;
    req.on('data', (c) => {
      if (aborted) return;
      totalBytes += c.length;
      if (totalBytes > MAX_BODY_BYTES) {
        aborted = true;
        const err = new Error('Requête trop volumineuse (limite 512 Ko).');
        err.statusCode = 413;
        req.destroy();
        reject(err);
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (aborted) return;
      try {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        const parseErr = new Error('Corps JSON invalide.');
        parseErr.statusCode = 400;
        reject(parseErr);
      }
    });
    req.on('error', (err) => {
      if (!aborted) reject(err);
    });
  });
}

function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

function readLocalManifest() {
  try {
    return JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'public', 'version.json'), 'utf8'));
  } catch {
    return {
      name: 'Vitruve PPA',
      version: '1.5.0',
      releasedAt: new Date().toISOString().slice(0, 10),
      channel: 'stable',
      githubRepo: '',
      manifestUrl: '',
      changelog: [],
    };
  }
}

function compareSemver(a, b) {
  const pa = String(a ?? '0.0.0').replace(/^v/i, '').split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = String(b ?? '0.0.0').replace(/^v/i, '').split('.').map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i += 1) {
    if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) - (pb[i] ?? 0);
  }
  return 0;
}

async function detectGitInfo() {
  const gitDir = path.join(PROJECT_ROOT, '.git');
  if (!fs.existsSync(gitDir)) {
    return { isGitRepo: false, branch: null, commit: null };
  }
  try {
    const [{ stdout: branch }, { stdout: commit }] = await Promise.all([
      execFileAsync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: PROJECT_ROOT, timeout: 4000 }),
      execFileAsync('git', ['rev-parse', '--short', 'HEAD'], { cwd: PROJECT_ROOT, timeout: 4000 }),
    ]);
    return { isGitRepo: true, branch: branch.trim(), commit: commit.trim() };
  } catch {
    return { isGitRepo: false, branch: null, commit: null };
  }
}

function normalizeEndpointBase(rawUrl) {
  const { url } = assertSafeOutboundUrl(rawUrl, {
    allowLocalhostHttp: true,
    label: 'URL du moteur IA',
  });
  return url;
}

export function createVitruveLocalMiddleware() {
  return async (req, res, next) => {
      const urlStr = req.url ?? '/';
      if (!urlStr.startsWith('/api/local/') && !urlStr.startsWith('/api/v1/')) {
        return next();
      }

      // Security gate: block DNS rebinding & cross-site CSRF on local desktop endpoints
      if (!isLoopbackHostHeader(req.headers.host)) {
        return sendJson(res, 403, { ok: false, error: 'Accès refusé (Host non local).' });
      }
      const secFetchSite = String(req.headers['sec-fetch-site'] ?? '').toLowerCase();
      if (secFetchSite === 'cross-site') {
        return sendJson(res, 403, { ok: false, error: 'Requête cross-site refusée.' });
      }
      if (!isAllowedLocalOrigin(req.headers.origin)) {
        return sendJson(res, 403, { ok: false, error: 'Origine externe non autorisée.' });
      }
      if (req.method === 'POST' && urlStr.startsWith('/api/local/')) {
        const ct = String(req.headers['content-type'] ?? '').toLowerCase();
        // Requiring application/json triggers a CORS preflight in browsers, blocking simple cross-origin CSRF
        if (!ct.includes('application/json')) {
          return sendJson(res, 415, {
            ok: false,
            error: 'Content-Type application/json requis pour les actions locales.',
          });
        }
      }

      const parsedUrl = new URL(urlStr, 'http://127.0.0.1');

      try {
        // --- Local REST API (direct access while Vitruve is running) ---
        if (req.method === 'GET' && parsedUrl.pathname.startsWith('/api/v1/country/')) {
          const code = decodeURIComponent(parsedUrl.pathname.slice('/api/v1/country/'.length));
          const ref = parsedUrl.searchParams.get('ref') ?? 'EUR';
          const amount = Number(parsedUrl.searchParams.get('amount') ?? 1000);
          return sendJson(res, 200, await getCountryProfile(code, ref, amount));
        }
        if (req.method === 'GET' && parsedUrl.pathname === '/api/v1/ranking') {
          return sendJson(
            res,
            200,
            await getPpaRanking({
              ref: parsedUrl.searchParams.get('ref') ?? 'EUR',
              amount: Number(parsedUrl.searchParams.get('amount') ?? 1000),
              minGain: parsedUrl.searchParams.has('minGain')
                ? Number(parsedUrl.searchParams.get('minGain'))
                : null,
              crs: parsedUrl.searchParams.get('crs') ?? 'all',
              regime: parsedUrl.searchParams.get('regime') ?? 'all',
              limit: Number(parsedUrl.searchParams.get('limit') ?? 25),
            }),
          );
        }
        if (req.method === 'GET' && parsedUrl.pathname === '/api/v1/macro') {
          return sendJson(
            res,
            200,
            await getMacroRegimes({
              regime: parsedUrl.searchParams.get('regime') ?? 'all',
              limit: Number(parsedUrl.searchParams.get('limit') ?? 40),
            }),
          );
        }
        if (req.method === 'GET' && parsedUrl.pathname === '/api/v1/dts') {
          return sendJson(
            res,
            200,
            await getSdrRanking({
              sort: parsedUrl.searchParams.get('sort') ?? 'holdings_desc',
              limit: Number(parsedUrl.searchParams.get('limit') ?? 25),
            }),
          );
        }

        // --- Local Bridge Status ---
        if (req.method === 'GET' && parsedUrl.pathname === '/api/local/status') {
          const manifest = readLocalManifest();
          const git = await detectGitInfo();
          return sendJson(res, 200, {
            ok: true,
            mode: 'local-desktop',
            projectRoot: PROJECT_ROOT,
            mcpScriptPath: path.join(PROJECT_ROOT, 'server', 'vitruve-mcp.mjs'),
            cliScriptPath: path.join(PROJECT_ROOT, 'server', 'vitruve-cli.mjs'),
            version: manifest.version,
            releasedAt: manifest.releasedAt,
            channel: manifest.channel,
            githubRepo: manifest.githubRepo ?? '',
            manifestUrl: manifest.manifestUrl ?? '',
            changelog: manifest.changelog ?? [],
            git,
          });
        }

        // --- Update Check (GitHub Releases public/private / version.json URL / Local Git) ---
        if (req.method === 'POST' && parsedUrl.pathname === '/api/local/update/check') {
          const body = await readJsonBody(req);
          const manifest = readLocalManifest();
          const git = await detectGitInfo();
          const repo = String(body.githubRepo ?? manifest.githubRepo ?? '').trim();
          const githubToken = String(body.githubToken ?? '').trim();
          const manifestUrl = String(body.manifestUrl ?? manifest.manifestUrl ?? '').trim();

          let latestVersion = manifest.version;
          let updateAvailable = false;
          let releaseNotes = '';
          let downloadUrl = null;
          let sourceLabel = 'Installation locale';
          let gitBehindCount = 0;

          if (manifestUrl) {
            const { url: safeManifestUrl, parsed: manifestParsed } = assertSafeOutboundUrl(
              manifestUrl,
              { allowLocalhostHttp: false, label: 'URL du manifeste' },
            );
            const headers = { 'User-Agent': 'Vitruve-PPA-Updater/1.5', Accept: 'application/json' };
            // Never forward githubToken to arbitrary third-party hosts!
            if (
              githubToken &&
              (manifestParsed.hostname === 'api.github.com' ||
                manifestParsed.hostname === 'raw.githubusercontent.com')
            ) {
              headers.Authorization = `Bearer ${githubToken}`;
            }
            const r = await fetch(safeManifestUrl, { headers });
            if (!r.ok) throw new Error(`Impossible de lire le manifeste (HTTP ${r.status}).`);
            const remote = await r.json();
            latestVersion = String(remote.version ?? manifest.version).replace(/^v/i, '');
            updateAvailable = compareSemver(latestVersion, manifest.version) > 0;
            releaseNotes = Array.isArray(remote.changelog?.[0]?.highlights)
              ? remote.changelog[0].highlights.join('\n• ')
              : String(remote.notes ?? '');
            downloadUrl = sanitizeExternalHttpsUrl(remote.downloadUrl) ?? sanitizeExternalHttpsUrl(safeManifestUrl);
            sourceLabel = 'Manifeste distant (version.json)';
          } else if (repo && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
            const ghHeaders = {
              'User-Agent': 'Vitruve-PPA-Updater/1.5',
              Accept: 'application/vnd.github+json',
            };
            if (githubToken) ghHeaders.Authorization = `Bearer ${githubToken}`;
            const r = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
              headers: ghHeaders,
            });
            if (r.ok) {
              const rel = await r.json();
              latestVersion = String(rel.tag_name ?? manifest.version).replace(/^v/i, '');
              updateAvailable = compareSemver(latestVersion, manifest.version) > 0;
              releaseNotes = String(rel.body ?? '').slice(0, 1200);
              const zipAsset = Array.isArray(rel.assets) ? rel.assets[0] : null;
              downloadUrl = sanitizeExternalHttpsUrl(zipAsset?.browser_download_url ?? rel.html_url);
              sourceLabel = `GitHub Releases (${repo}${githubToken ? ' · privé' : ''})`;
            } else if (r.status === 404) {
              // Fallback: check public/version.json directly on the GitHub repo (works even without creating a Release tag)
              const rawHeaders = {
                'User-Agent': 'Vitruve-PPA-Updater/1.5',
                Accept: 'application/vnd.github.raw+json',
              };
              if (githubToken) rawHeaders.Authorization = `Bearer ${githubToken}`;
              const vr = await fetch(
                `https://api.github.com/repos/${repo}/contents/public/version.json`,
                { headers: rawHeaders },
              );
              if (!vr.ok) {
                throw new Error(
                  `Aucune release ni version.json trouvé sur GitHub (${repo}) — vérifiez le nom ou ajoutez un jeton si le dépôt est privé.`,
                );
              }
              const remote = await vr.json();
              latestVersion = String(remote.version ?? manifest.version).replace(/^v/i, '');
              updateAvailable = compareSemver(latestVersion, manifest.version) > 0;
              releaseNotes = Array.isArray(remote.changelog?.[0]?.highlights)
                ? `• ${remote.changelog[0].highlights.join('\n• ')}`
                : '';
              downloadUrl = sanitizeExternalHttpsUrl(`https://github.com/${repo}`);
              sourceLabel = `GitHub (${repo}${githubToken ? ' · privé' : ''})`;
            } else {
              throw new Error(
                r.status === 401 || r.status === 403
                  ? `Accès refusé sur GitHub (${repo}) : jeton d’accès invalide ou permissions insuffisantes.`
                  : `Erreur API GitHub (HTTP ${r.status}).`,
              );
            }
          } else if (git.isGitRepo) {
            try {
              await execFileAsync('git', ['fetch', '--quiet'], { cwd: PROJECT_ROOT, timeout: 12000 });
              const { stdout } = await execFileAsync(
                'git',
                ['rev-list', '--count', 'HEAD..@{u}'],
                { cwd: PROJECT_ROOT, timeout: 5000 },
              );
              gitBehindCount = Number.parseInt(stdout.trim(), 10) || 0;
              updateAvailable = gitBehindCount > 0;
              sourceLabel = `Dépôt Git local (${git.branch})`;
              if (updateAvailable) {
                const { stdout: logOut } = await execFileAsync(
                  'git',
                  ['log', '--oneline', 'HEAD..@{u}', '-n', '10'],
                  { cwd: PROJECT_ROOT, timeout: 5000 },
                );
                releaseNotes = logOut.trim();
              }
            } catch {
              sourceLabel = `Dépôt Git local (${git.branch} · aucun distant configuré)`;
            }
          }

          return sendJson(res, 200, {
            ok: true,
            currentVersion: manifest.version,
            latestVersion,
            updateAvailable,
            gitBehindCount,
            canAutoApply: git.isGitRepo,
            releaseNotes,
            downloadUrl,
            sourceLabel,
            checkedAt: new Date().toISOString(),
          });
        }

        // --- Local Auto-Update Apply (Git pull + build) ---
        if (req.method === 'POST' && parsedUrl.pathname === '/api/local/update/apply') {
          const git = await detectGitInfo();
          if (!git.isGitRepo) {
            return sendJson(res, 400, {
              ok: false,
              error:
                'Ce dossier ne contient pas de dépôt Git. Utilise le lien de téléchargement de la nouvelle release ou clone le dépôt Git pour activer la mise à jour en 1 clic.',
            });
          }
          const pullRes = await execFileAsync('git', ['pull', '--ff-only'], {
            cwd: PROJECT_ROOT,
            timeout: 30000,
          });
          const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
          const buildRes = await execFileAsync(npmBin, ['run', 'build'], {
            cwd: PROJECT_ROOT,
            timeout: 90000,
          });
          return sendJson(res, 200, {
            ok: true,
            needsReload: true,
            output: `${pullRes.stdout}\n${buildRes.stdout}`.trim().slice(-2000),
          });
        }

        function detectAiProtocol(endpointUrl, explicitProtocol) {
  if (explicitProtocol === 'anthropic' || explicitProtocol === 'gemini' || explicitProtocol === 'openai') {
    return explicitProtocol;
  }
  const low = String(endpointUrl ?? '').toLowerCase();
  if (low.includes('api.anthropic.com')) return 'anthropic';
  if (low.includes('generativelanguage.googleapis.com') && !low.includes('/openai')) return 'gemini';
  return 'openai';
}

        // --- AI Inference Models Discovery (Ollama / LM Studio / OpenAI / Anthropic / Gemini) ---
        if (req.method === 'POST' && parsedUrl.pathname === '/api/local/ai-models') {
          const body = await readJsonBody(req);
          const base = normalizeEndpointBase(body.endpointUrl);
          const apiKey = String(body.apiKey ?? '').trim();
          const protocol = detectAiProtocol(base, body.protocol);

          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 10000);
          try {
            let models = [];

            if (protocol === 'anthropic') {
              if (!apiKey) throw new Error('Clé API Anthropic requise (x-api-key).');
              const resModels = await fetch(`${base}/models`, {
                headers: {
                  Accept: 'application/json',
                  'x-api-key': apiKey,
                  'anthropic-version': '2023-06-01',
                },
                signal: controller.signal,
              });
              if (resModels.ok) {
                const payload = await resModels.json();
                models = (payload?.data ?? []).map((m) => m?.id).filter(Boolean);
              } else {
                throw new Error(`Anthropic API (HTTP ${resModels.status}). Vérifie ta clé API.`);
              }
            } else if (protocol === 'gemini') {
              if (!apiKey) throw new Error('Clé API Google Gemini requise.');
              const url = `${base}/models?key=${encodeURIComponent(apiKey)}`;
              const resModels = await fetch(url, {
                headers: { Accept: 'application/json' },
                signal: controller.signal,
              });
              if (!resModels.ok) {
                throw new Error(`Gemini API (HTTP ${resModels.status}). Vérifie ta clé API.`);
              }
              const payload = await resModels.json();
              models = (payload?.models ?? [])
                .filter((m) =>
                  Array.isArray(m?.supportedGenerationMethods)
                    ? m.supportedGenerationMethods.includes('generateContent')
                    : true,
                )
                .map((m) => String(m?.name ?? '').replace(/^models\//, ''))
                .filter((name) => name.includes('gemini'));
            } else {
              const headers = {
                Accept: 'application/json',
                'HTTP-Referer': 'http://127.0.0.1:5173',
                'X-Title': 'Vitruve PPA',
              };
              if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

              const resModels = await fetch(`${base}/models`, {
                headers,
                signal: controller.signal,
              });
              if (resModels.ok) {
                const payload = await resModels.json();
                const list = Array.isArray(payload?.data)
                  ? payload.data
                  : Array.isArray(payload?.models)
                    ? payload.models
                    : [];
                models = list
                  .map((m) => (typeof m === 'string' ? m : m?.id ?? m?.name))
                  .filter(Boolean);
              } else {
                const ollamaBase = base.replace(/\/v1$/i, '');
                const resTags = await fetch(`${ollamaBase}/api/tags`, { signal: controller.signal });
                if (resTags.ok) {
                  const payload = await resTags.json();
                  models = (payload?.models ?? []).map((m) => m?.name).filter(Boolean);
                } else {
                  throw new Error(`Le moteur IA a répondu HTTP ${resModels.status}.`);
                }
              }
            }

            return sendJson(res, 200, { ok: true, protocol, models: models.slice(0, 50) });
          } finally {
            clearTimeout(timer);
          }
        }

        // --- AI Inference Chat Proxy (OpenAI-compatible + native Anthropic Claude + native Gemini) ---
        if (req.method === 'POST' && parsedUrl.pathname === '/api/local/ai-chat') {
          const body = await readJsonBody(req);
          const base = normalizeEndpointBase(body.endpointUrl);
          const model = String(body.model ?? '').trim();
          const apiKey = String(body.apiKey ?? '').trim();
          const protocol = detectAiProtocol(base, body.protocol);
          const messages = Array.isArray(body.messages) ? body.messages : [];
          if (!model) throw new Error('Choisis ou saisis un nom de modèle (ex: llama3.2, qwen2.5, claude-sonnet-4-5).');
          if (messages.length === 0) throw new Error('Prompt vide.');

          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 90_000);
          try {
            if (protocol === 'anthropic') {
              if (!apiKey) throw new Error('Clé API Anthropic requise.');
              const systemMsg = messages
                .filter((m) => m.role === 'system')
                .map((m) => m.content)
                .join('\n\n');
              const chatMsgs = messages
                .filter((m) => m.role !== 'system')
                .map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content ?? '') }));

              const msgUrl = base.endsWith('/messages') ? base : `${base}/messages`;
              const upstream = await fetch(msgUrl, {
                method: 'POST',
                signal: controller.signal,
                headers: {
                  'Content-Type': 'application/json',
                  Accept: 'application/json',
                  'x-api-key': apiKey,
                  'anthropic-version': '2023-06-01',
                },
                body: JSON.stringify({
                  model,
                  max_tokens: 1800,
                  temperature: 0.3,
                  ...(systemMsg ? { system: systemMsg } : {}),
                  messages: chatMsgs,
                }),
              });
              const rawText = await upstream.text();
              if (!upstream.ok) {
                throw new Error(`Anthropic (HTTP ${upstream.status}) : ${rawText.slice(0, 260)}`);
              }
              const parsed = JSON.parse(rawText);
              const content = (parsed?.content ?? [])
                .filter((b) => b?.type === 'text')
                .map((b) => b.text)
                .join('\n');
              return sendJson(res, 200, {
                ok: true,
                content,
                model: parsed?.model ?? model,
                usage: parsed?.usage ?? null,
              });
            }

            if (protocol === 'gemini') {
              if (!apiKey) throw new Error('Clé API Google Gemini requise.');
              const systemText = messages
                .filter((m) => m.role === 'system')
                .map((m) => m.content)
                .join('\n\n');
              const contents = messages
                .filter((m) => m.role !== 'system')
                .map((m) => ({
                  role: m.role === 'assistant' ? 'model' : 'user',
                  parts: [{ text: String(m.content ?? '') }],
                }));
              const cleanModel = model.replace(/^models\//, '');
              const gemUrl = `${base}/models/${encodeURIComponent(cleanModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
              const upstream = await fetch(gemUrl, {
                method: 'POST',
                signal: controller.signal,
                headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                body: JSON.stringify({
                  ...(systemText ? { systemInstruction: { parts: [{ text: systemText }] } } : {}),
                  contents,
                  generationConfig: { temperature: 0.3 },
                }),
              });
              const rawText = await upstream.text();
              if (!upstream.ok) {
                throw new Error(`Gemini (HTTP ${upstream.status}) : ${rawText.slice(0, 260)}`);
              }
              const parsed = JSON.parse(rawText);
              const content = (parsed?.candidates?.[0]?.content?.parts ?? [])
                .map((p) => p?.text ?? '')
                .join('\n');
              return sendJson(res, 200, {
                ok: true,
                content,
                model: cleanModel,
                usage: parsed?.usageMetadata ?? null,
              });
            }

            const headers = {
              'Content-Type': 'application/json',
              Accept: 'application/json',
              'HTTP-Referer': 'http://127.0.0.1:5173',
              'X-Title': 'Vitruve PPA',
            };
            if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

            const chatUrl = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
            const upstream = await fetch(chatUrl, {
              method: 'POST',
              headers,
              signal: controller.signal,
              body: JSON.stringify({
                model,
                messages,
                temperature: 0.3,
              }),
            });
            const rawText = await upstream.text();
            if (!upstream.ok) {
              throw new Error(`Moteur IA (HTTP ${upstream.status}) : ${rawText.slice(0, 260)}`);
            }
            const parsed = JSON.parse(rawText);
            const content =
              parsed?.choices?.[0]?.message?.content ??
              parsed?.message?.content ??
              '';
            return sendJson(res, 200, {
              ok: true,
              content,
              model: parsed?.model ?? model,
              usage: parsed?.usage ?? null,
            });
          } finally {
            clearTimeout(timer);
          }
        }

        return next();
      } catch (err) {
        const statusCode =
          typeof err?.statusCode === 'number' && err.statusCode >= 400 && err.statusCode < 600
            ? err.statusCode
            : 500;
        return sendJson(res, statusCode, {
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    };
}

export function vitruveLocalBridgePlugin() {
  const middleware = createVitruveLocalMiddleware();
  return {
    name: 'vitruve-local-bridge',
    configureServer(server) {
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}
