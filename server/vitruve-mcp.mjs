#!/usr/bin/env node
/**
 * Vitruve PPA — Official MCP Server (stdio + optional Streamable HTTP / REST)
 *
 * Usage:
 *   node server/vitruve-mcp.mjs                   # stdio mode (Claude Desktop, Antigravity, Cursor)
 *   node server/vitruve-mcp.mjs --http --port 3847 # HTTP MCP + JSON REST API (OpenWebUI, n8n, scripts)
 */
import http from 'node:http';
import readline from 'node:readline';
import {
  buildObsidianMarkdown,
  getCbdcStatusList,
  getCountryProfile,
  getGlobalTaxList,
  getLiveDataset,
  getMacroRegimes,
  getPpaRanking,
  getSdrRanking,
  getVisasList,
} from './vitruve-data.mjs';

const SERVER_INFO = {
  name: 'vitruve-ppa-mcp',
  version: '1.8.0',
};

const MAX_MCP_BODY_BYTES = 512 * 1024;
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

const SAFE_LOOPBACK_MAP = new Map([
  ['127.0.0.1', '127.0.0.1'],
  ['localhost', 'localhost'],
  ['::1', '[::1]'],
  ['[::1]', '[::1]'],
]);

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

function getAllowedCorsOrigin(originHeader) {
  if (!originHeader) return null;
  const raw = String(originHeader).trim();
  if (raw === 'tauri://localhost') return 'tauri://localhost';
  if (raw === 'https://tauri.localhost') return 'https://tauri.localhost';
  try {
    const u = new URL(raw);
    const safeProto = u.protocol === 'https:' ? 'https' : u.protocol === 'http:' ? 'http' : null;
    const safeHost = SAFE_LOOPBACK_MAP.get(u.hostname.toLowerCase()) ?? null;
    if (!safeProto || !safeHost) return null;
    if (!u.port) return `${safeProto}://${safeHost}`;
    const portNum = Number.parseInt(u.port, 10);
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) return null;
    return `${safeProto}://${safeHost}:${portNum}`;
  } catch {
    return null;
  }
}

const MCP_TOOLS = [
  {
    name: 'vitruve_country_profile',
    description:
      'Retourne la fiche complète en temps réel d’un pays ou d’une devise : PPA, pouvoir de vie comparé, régime macro (Normal/Inflation/Récession/Stagflation/Déflation/Hyperinflation), IPC, PIB annuel et 4 derniers trimestres, réserves DTS (FMI), dette publique (% PIB) et statut CRS/FATCA.',
    inputSchema: {
      type: 'object',
      properties: {
        country: { type: 'string', description: 'Code ISO3 (FRA, USA, JPN, VNM), code devise (EUR, CHF, JPY) ou nom en français.' },
        ref: { type: 'string', description: 'Devise ou pays de référence (défaut: EUR).', default: 'EUR' },
        amount: { type: 'number', description: 'Montant de référence à convertir en niveau de vie (défaut: 1000).', default: 1000 },
      },
      required: ['country'],
    },
  },
  {
    name: 'vitruve_ppa_ranking',
    description:
      'Classe les pays/devises par gain ou perte de pouvoir de vie (%) par rapport à une monnaie de référence, avec filtres CRS/FATCA et régime économique.',
    inputSchema: {
      type: 'object',
      properties: {
        ref: { type: 'string', description: 'Monnaie ou pays de référence (défaut: EUR).', default: 'EUR' },
        amount: { type: 'number', description: 'Montant de référence (défaut: 1000).', default: 1000 },
        minGain: { type: 'number', description: 'Seuil minimal de gain de pouvoir de vie en % (ex: 50).' },
        crs: { type: 'string', enum: ['all', 'crs', 'hors-crs', 'neither'], default: 'all' },
        regime: {
          type: 'string',
          enum: ['all', 'normal', 'inflation', 'hyperinflation', 'deflation', 'stagflation', 'recession'],
          default: 'all',
        },
        scope: { type: 'string', enum: ['currencies', 'countries'], default: 'currencies' },
        limit: { type: 'number', description: 'Nombre maximal de résultats (défaut: 20).', default: 20 },
      },
    },
  },
  {
    name: 'vitruve_macro_regimes',
    description:
      'Liste les pays selon leur régime macroéconomique actuel (recession, stagflation, inflation, hyperinflation, deflation, normal) avec IPC, PIB annuel et trimestriel.',
    inputSchema: {
      type: 'object',
      properties: {
        regime: {
          type: 'string',
          enum: ['all', 'normal', 'inflation', 'hyperinflation', 'deflation', 'stagflation', 'recession'],
          default: 'all',
        },
        limit: { type: 'number', default: 40 },
      },
    },
  },
  {
    name: 'vitruve_sdr_ranking',
    description:
      'Classement mondial des 191 États par réserves DTS (Droits de Tirage Spéciaux · FMI FA), allocations et ratio Avoirs/Allocation (%).',
    inputSchema: {
      type: 'object',
      properties: {
        sort: { type: 'string', enum: ['holdings_desc', 'ratio_asc', 'ratio_desc'], default: 'holdings_desc' },
        limit: { type: 'number', default: 20 },
      },
    },
  },
  {
    name: 'vitruve_commodities_market',
    description:
      'Retourne les cours temps réel du Bitcoin (USD), de l’Or spot (USD/oz), du DTS (XDR en USD et EUR) et les sources actives.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'vitruve_tax_expat',
    description:
      'Compare la fiscalité mondiale pour expatriés : impôt local (IR max, IS, TVA, plus-values), régime (0 % IR, territorial, remittance/Non-Dom, mondial, citoyenneté) et taxation des revenus internationaux.',
    inputSchema: {
      type: 'object',
      properties: {
        system: {
          type: 'string',
          enum: ['all', 'zero', 'territorial', 'remittance', 'worldwide', 'citizenship'],
          default: 'all',
        },
        foreignFree: {
          type: 'boolean',
          description: 'Si true, retourne uniquement les pays où les revenus étrangers sont à 0 %.',
          default: false,
        },
        limit: { type: 'number', default: 40 },
      },
    },
  },
  {
    name: 'vitruve_cbdc_status',
    description:
      'Liste les pays ayant une MNBC (CBDC / monnaie numérique de banque centrale) lancée, en pilote, en projet avec date prévue, en recherche ou interdite/annulée.',
    inputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['all', 'launched', 'pilot', 'development', 'research', 'cancelled'],
          default: 'all',
        },
        scope: { type: 'string', enum: ['all', 'retail', 'wholesale'], default: 'all' },
        limit: { type: 'number', default: 50 },
      },
    },
  },
  {
    name: 'vitruve_visas',
    description:
      'Liste les visas court séjour (matrice 200x200 selon passeport) et longue durée (Digital Nomad, Rentier/Retraite, Golden Visa/CBI, PVT, Travail/Entrepreneur) pour tous les pays, croisable avec la fiscalité 0 % revenus étrangers et le gain PPA.',
    inputSchema: {
      type: 'object',
      properties: {
        passport: { type: 'string', description: 'Pays du passeport (défaut: FRA).', default: 'FRA' },
        category: {
          type: 'string',
          enum: ['all', 'digital_nomad', 'retiree_passive', 'golden_investor', 'whv'],
          default: 'all',
        },
        shortStay: {
          type: 'string',
          enum: ['all', 'visa_free', 'evisa_voa'],
          default: 'all',
        },
        foreignTaxFree: {
          type: 'boolean',
          description: 'Si true, ne garde que les pays où les revenus étrangers sont exonérés (0 % IR ou territorial).',
          default: false,
        },
        ref: { type: 'string', description: 'Devise/pays de référence pour le gain PPA (défaut: EUR).', default: 'EUR' },
        limit: { type: 'number', default: 40 },
      },
    },
  },
  {
    name: 'vitruve_obsidian_note',
    description:
      'Génère une note Markdown prête pour Obsidian (avec frontmatter YAML, tableaux PPA, macro, DTS, dette publique et CRS/FATCA) pour un pays donné.',
    inputSchema: {
      type: 'object',
      properties: {
        country: { type: 'string', description: 'Code pays/devise ou nom (ex: JPN, FRA, CHE).' },
        ref: { type: 'string', default: 'EUR' },
        amount: { type: 'number', default: 1000 },
      },
      required: ['country'],
    },
  },
];

const MCP_RESOURCES = [
  {
    uri: 'vitruve://summary/live',
    name: 'Résumé temps réel Vitruve PPA',
    description: 'Cours Or/BTC/DTS, distribution des régimes économiques et top pays.',
    mimeType: 'application/json',
  },
  {
    uri: 'vitruve://dts/top',
    name: 'Top 25 détenteurs mondiaux de DTS (FMI)',
    description: 'Classement officiel des avoirs et ratios DTS des États.',
    mimeType: 'application/json',
  },
];

async function executeTool(name, args = {}) {
  switch (name) {
    case 'vitruve_country_profile': {
      const data = await getCountryProfile(args.country, args.ref ?? 'EUR', args.amount ?? 1000);
      return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
    }
    case 'vitruve_ppa_ranking': {
      const data = await getPpaRanking(args);
      return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
    }
    case 'vitruve_macro_regimes': {
      const data = await getMacroRegimes(args);
      return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
    }
    case 'vitruve_sdr_ranking': {
      const data = await getSdrRanking(args);
      return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
    }
    case 'vitruve_commodities_market': {
      const ds = await getLiveDataset();
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                updatedAt: ds.updatedAt,
                fxUpdatedAt: ds.fxUpdatedAt,
                liveSources: ds.liveSources,
                market: ds.market,
                totalCountries: ds.countries.length,
              },
              null,
              2,
            ),
          },
        ],
      };
    }
    case 'vitruve_tax_expat': {
      const data = await getGlobalTaxList(args);
      return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
    }
    case 'vitruve_cbdc_status': {
      const data = await getCbdcStatusList(args);
      return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
    }
    case 'vitruve_visas': {
      const data = await getVisasList(args);
      return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
    }
    case 'vitruve_obsidian_note': {
      const md = await buildObsidianMarkdown(args.country, args.ref ?? 'EUR', args.amount ?? 1000);
      return { content: [{ type: 'text', text: md }] };
    }
    default:
      throw new Error(`Outil MCP inconnu : ${name}`);
  }
}

async function handleJsonRpc(msg) {
  const { id, method, params } = msg ?? {};
  try {
    if (method === 'initialize') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {}, resources: {} },
          serverInfo: SERVER_INFO,
        },
      };
    }
    if (method === 'notifications/initialized' || method === 'notifications/cancelled') {
      return null;
    }
    if (method === 'ping') {
      return { jsonrpc: '2.0', id, result: {} };
    }
    if (method === 'tools/list') {
      return { jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } };
    }
    if (method === 'tools/call') {
      const result = await executeTool(params?.name, params?.arguments ?? {});
      return { jsonrpc: '2.0', id, result };
    }
    if (method === 'resources/list') {
      return { jsonrpc: '2.0', id, result: { resources: MCP_RESOURCES } };
    }
    if (method === 'resources/read') {
      const uri = params?.uri;
      if (uri === 'vitruve://summary/live') {
        const [ds, regimes] = await Promise.all([
          getLiveDataset(),
          getMacroRegimes({ regime: 'recession', limit: 15 }),
        ]);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            contents: [
              {
                uri,
                mimeType: 'application/json',
                text: JSON.stringify(
                  {
                    updatedAt: ds.updatedAt,
                    market: ds.market,
                    regimeDistribution: regimes.distribution,
                    recessionCountries: regimes.items,
                  },
                  null,
                  2,
                ),
              },
            ],
          },
        };
      }
      if (uri === 'vitruve://dts/top') {
        const sdr = await getSdrRanking({ sort: 'holdings_desc', limit: 25 });
        return {
          jsonrpc: '2.0',
          id,
          result: {
            contents: [{ uri, mimeType: 'application/json', text: JSON.stringify(sdr, null, 2) }],
          },
        };
      }
      throw new Error(`Ressource inconnue : ${uri}`);
    }
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Méthode non supportée : ${method}` },
    };
  } catch (err) {
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32000, message: err instanceof Error ? err.message : String(err) },
    };
  }
}

function startStdioServer() {
  const rl = readline.createInterface({ input: process.stdin, terminal: false });
  rl.on('line', async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const msg = JSON.parse(trimmed);
      const response = await handleJsonRpc(msg);
      if (response) {
        process.stdout.write(`${JSON.stringify(response)}\n`);
      }
    } catch (err) {
      process.stdout.write(
        `${JSON.stringify({
          jsonrpc: '2.0',
          id: null,
          error: { code: -32700, message: `JSON invalide : ${err.message}` },
        })}\n`,
      );
    }
  });
}

function startHttpServer(port) {
  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Vary', 'Origin');

    const sendJson = (status, data) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(data, null, 2));
    };

    // Anti-DNS-rebinding & strict local-only CORS (works on Windows, macOS, Linux + Tauri/Electron)
    if (!isLoopbackHostHeader(req.headers.host)) {
      return sendJson(403, { error: 'Accès refusé (Host non local).' });
    }
    const origin = req.headers.origin;
    const allowedOrigin = getAllowedCorsOrigin(origin);
    if (origin && !allowedOrigin) {
      return sendJson(403, { error: 'Origine externe non autorisée sur le serveur MCP local.' });
    }
    if (allowedOrigin) {
      res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);

    try {
      if (req.method === 'GET' && url.pathname === '/api/v1/health') {
        const ds = await getLiveDataset({ live: false });
        return sendJson(200, { ok: true, server: SERVER_INFO, totalCountries: ds.countries.length });
      }
      if (req.method === 'GET' && url.pathname.startsWith('/api/v1/country/')) {
        const code = decodeURIComponent(url.pathname.slice('/api/v1/country/'.length));
        const ref = url.searchParams.get('ref') ?? 'EUR';
        const amount = Number(url.searchParams.get('amount') ?? 1000);
        return sendJson(200, await getCountryProfile(code, ref, amount));
      }
      if (req.method === 'GET' && url.pathname === '/api/v1/ranking') {
        return sendJson(
          200,
          await getPpaRanking({
            ref: url.searchParams.get('ref') ?? 'EUR',
            amount: Number(url.searchParams.get('amount') ?? 1000),
            minGain: url.searchParams.has('minGain') ? Number(url.searchParams.get('minGain')) : null,
            crs: url.searchParams.get('crs') ?? 'all',
            regime: url.searchParams.get('regime') ?? 'all',
            scope: url.searchParams.get('scope') ?? 'currencies',
            limit: Number(url.searchParams.get('limit') ?? 25),
          }),
        );
      }
      if (req.method === 'GET' && url.pathname === '/api/v1/macro') {
        return sendJson(
          200,
          await getMacroRegimes({
            regime: url.searchParams.get('regime') ?? 'all',
            limit: Number(url.searchParams.get('limit') ?? 40),
          }),
        );
      }
      if (req.method === 'GET' && url.pathname === '/api/v1/dts') {
        return sendJson(
          200,
          await getSdrRanking({
            sort: url.searchParams.get('sort') ?? 'holdings_desc',
            limit: Number(url.searchParams.get('limit') ?? 25),
          }),
        );
      }
      if (req.method === 'POST' && (url.pathname === '/mcp' || url.pathname === '/')) {
        const chunks = [];
        let totalBytes = 0;
        for await (const chunk of req) {
          totalBytes += chunk.length;
          if (totalBytes > MAX_MCP_BODY_BYTES) {
            return sendJson(413, { error: 'Requête MCP trop volumineuse (limite 512 Ko).' });
          }
          chunks.push(chunk);
        }
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        const response = await handleJsonRpc(body);
        if (!response) {
          res.writeHead(204);
          res.end();
          return;
        }
        return sendJson(200, response);
      }
      return sendJson(404, {
        error: 'Route inconnue',
        endpoints: [
          'POST /mcp (JSON-RPC 2.0 MCP)',
          'GET /api/v1/health',
          'GET /api/v1/country/:code?ref=EUR&amount=1000',
          'GET /api/v1/ranking?ref=EUR&minGain=50&crs=hors-crs',
          'GET /api/v1/macro?regime=recession',
          'GET /api/v1/dts?sort=holdings_desc|ratio_asc',
        ],
      });
    } catch (err) {
      return sendJson(500, { error: err instanceof Error ? err.message : String(err) });
    }
  });

  server.listen(port, '127.0.0.1', () => {
    console.error(`[Vitruve MCP HTTP] actif sur http://127.0.0.1:${port}/mcp (+ REST /api/v1/*)`);
  });
}

const args = process.argv.slice(2);
if (args.includes('--http')) {
  const portIdx = args.indexOf('--port');
  const parsedPort = portIdx !== -1 ? Number(args[portIdx + 1]) : 3847;
  const port =
    Number.isInteger(parsedPort) && parsedPort >= 1024 && parsedPort <= 65535
      ? parsedPort
      : 3847;
  startHttpServer(port);
} else {
  startStdioServer();
}
