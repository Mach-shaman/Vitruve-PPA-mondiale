import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = path.resolve(__dirname, '..');
const DATA_DIR = path.join(PROJECT_ROOT, 'src', 'data');

const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
let liveCache = null;
let liveCacheAt = 0;

function extractBetween(text, startMarker, endMarker) {
  const i = text.indexOf(startMarker);
  if (i === -1) return '';
  const from = i + startMarker.length;
  const j = text.indexOf(endMarker, from);
  return j === -1 ? text.slice(from) : text.slice(from, j);
}

/**
 * Safely parses static TypeScript/JS object & array literals (comments, single quotes,
 * unquoted keys, trailing commas) into plain data via JSON.parse — zero eval / new Function.
 */
function parseStaticLiteral(code) {
  const tokens = [];
  const len = code.length;
  let i = 0;

  while (i < len) {
    const ch = code[i];

    // Whitespace
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      i += 1;
      continue;
    }

    // Line comment
    if (ch === '/' && code[i + 1] === '/') {
      i += 2;
      while (i < len && code[i] !== '\n') i += 1;
      continue;
    }

    // Block comment
    if (ch === '/' && code[i + 1] === '*') {
      i += 2;
      while (i < len && !(code[i] === '*' && code[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }

    // Structural punctuation
    if (ch === '{' || ch === '}' || ch === '[' || ch === ']' || ch === ':' || ch === ',') {
      tokens.push({ type: 'punct', value: ch });
      i += 1;
      continue;
    }

    // Single- or double-quoted string literal -> normalized JSON string
    if (ch === '\'' || ch === '"') {
      const quote = ch;
      let out = '"';
      i += 1;
      while (i < len && code[i] !== quote) {
        const c = code[i];
        if (c === '\\') {
          const next = code[i + 1];
          if (next === '\'') {
            out += '\'';
            i += 2;
          } else if (next === '"') {
            out += '\\"';
            i += 2;
          } else if (next === undefined) {
            i += 1;
          } else {
            out += `\\${next}`;
            i += 2;
          }
        } else if (c === '"') {
          out += '\\"';
          i += 1;
        } else if (c === '\n') {
          out += '\\n';
          i += 1;
        } else if (c === '\r') {
          out += '\\r';
          i += 1;
        } else {
          out += c;
          i += 1;
        }
      }
      i += 1; // skip closing quote
      out += '"';
      tokens.push({ type: 'string', value: out });
      continue;
    }

    // Numbers (including negative / scientific notation / underscores)
    if (ch === '-' || (ch >= '0' && ch <= '9')) {
      let start = i;
      i += 1;
      while (i < len && /[0-9eE.+_-]/.test(code[i])) i += 1;
      tokens.push({ type: 'number', value: code.slice(start, i).replaceAll('_', '') });
      continue;
    }

    // Identifiers (true, false, null, or unquoted object keys)
    if (/[A-Za-z_$]/.test(ch)) {
      let start = i;
      i += 1;
      while (i < len && /[A-Za-z0-9_$]/.test(code[i])) i += 1;
      tokens.push({ type: 'ident', value: code.slice(start, i) });
      continue;
    }

    i += 1;
  }

  // Emit strict JSON: quote keys before ':', drop trailing commas before ']' or '}'
  const out = [];
  for (let t = 0; t < tokens.length; t += 1) {
    const tok = tokens[t];
    const next = tokens[t + 1];
    if (tok.type === 'punct' && tok.value === ',' && next?.type === 'punct' && (next.value === '}' || next.value === ']')) {
      continue;
    }
    if (next?.type === 'punct' && next.value === ':' && (tok.type === 'ident' || tok.type === 'number')) {
      out.push(JSON.stringify(tok.value));
      continue;
    }
    if (tok.type === 'ident' && tok.value === 'undefined') {
      out.push('null');
      continue;
    }
    out.push(tok.value);
  }

  return JSON.parse(out.join(''));
}

function evalJsLiteral(code) {
  return parseStaticLiteral(code);
}

function loadStaticSnapshots() {
  const oecdTs = fs.readFileSync(path.join(DATA_DIR, 'oecdFallback.ts'), 'utf8');
  const macroTs = fs.readFileSync(path.join(DATA_DIR, 'macroRegimeSnapshot.ts'), 'utf8');
  const taxTs = fs.readFileSync(path.join(DATA_DIR, 'taxTransparency.ts'), 'utf8');
  const commTs = fs.readFileSync(path.join(DATA_DIR, 'commoditiesSnapshot.ts'), 'utf8');

  const catalogRaw = extractBetween(
    oecdTs,
    'export const CURRENCY_CATALOG: readonly CurrencyCatalogEntry[] = ',
    '];',
  );
  const catalog = evalJsLiteral(`${catalogRaw}]`);

  const seedsRaw = extractBetween(
    oecdTs,
    'const SNAPSHOT_SEEDS: readonly SnapshotSeed[] = ',
    '];',
  );
  const seeds = evalJsLiteral(`${seedsRaw}]`);
  const seedByCountry = new Map(seeds.map((s) => [s.countryCode, s]));

  const macroRaw = extractBetween(
    macroTs,
    'export const SNAPSHOT_MACRO_BY_COUNTRY: Record<string, CountryMacroData> = ',
    '};',
  );
  const macroByCountry = evalJsLiteral(`${macroRaw}}`);

  const extractSet = (varName) => {
    const raw = extractBetween(taxTs, `const ${varName} = new Set<string>(`, ');');
    return new Set(evalJsLiteral(raw));
  };
  const crsActive = extractSet('CRS_ACTIVE');
  const crsCommittedRaw = extractBetween(
    taxTs,
    'const CRS_COMMITTED: Record<string, string> = ',
    '};',
  );
  const crsCommitted = evalJsLiteral(`${crsCommittedRaw}}`);
  const fatcaOrigin = extractSet('FATCA_ORIGIN');
  const fatcaIga1 = extractSet('FATCA_IGA1');
  const fatcaIga2 = extractSet('FATCA_IGA2');

  const goldMatch = commTs.match(/SNAPSHOT_GOLD_SPOT_USD\s*=\s*([0-9.]+)/);
  const goldSpotUsd = goldMatch ? Number(goldMatch[1]) : 4500;

  const cbdcTs = fs.readFileSync(path.join(DATA_DIR, 'cbdcData.ts'), 'utf8');
  const ezRaw = extractBetween(cbdcTs, 'const EUROZONE_DIGITAL_EURO: CountryCbdcInfo = ', '};');
  const eurozoneCbdc = evalJsLiteral(`${ezRaw}}`);
  const ezIsoRaw = extractBetween(cbdcTs, 'const EUROZONE_ISO3 = ', '];');
  const eurozoneIso3 = evalJsLiteral(`${ezIsoRaw}]`);
  const directCbdcRaw = extractBetween(
    cbdcTs,
    'const DIRECT_CBDC_DATA: Record<string, CountryCbdcInfo> = ',
    '\n};',
  );
  const directCbdc = evalJsLiteral(`${directCbdcRaw}\n}`);
  const cbdcByCountry = {
    ...Object.fromEntries(eurozoneIso3.map((cc) => [cc, eurozoneCbdc])),
    ...directCbdc,
  };

  const globalTaxTs = fs.readFileSync(path.join(DATA_DIR, 'globalTaxData.ts'), 'utf8');
  const globalTaxRaw = extractBetween(
    globalTaxTs,
    'export const GLOBAL_TAX_BY_COUNTRY: Record<string, CountryTaxInfo> = ',
    '\n};',
  );
  const globalTaxByCountry = evalJsLiteral(`${globalTaxRaw}\n}`);

  return {
    catalog,
    seedByCountry,
    macroByCountry,
    cbdcByCountry,
    globalTaxByCountry,
    tax: { crsActive, crsCommitted, fatcaOrigin, fatcaIga1, fatcaIga2 },
    goldSpotUsd,
  };
}

const SNAPSHOTS = loadStaticSnapshots();

export function getGlobalTaxInfo(countryCode) {
  return SNAPSHOTS.globalTaxByCountry[countryCode.toUpperCase()] ?? null;
}

export async function getGlobalTaxList({ system = 'all', foreignFree = false, limit = 70 } = {}) {
  const ds = await getLiveDataset({ live: false });
  const order = { zero: 0, territorial: 1, remittance: 2, worldwide: 3, citizenship: 4 };
  const items = [];
  for (const c of ds.countries) {
    const t = getGlobalTaxInfo(c.countryCode);
    if (!t) continue;
    if (foreignFree && t.foreignIncome !== 'exempt') continue;
    if (system !== 'all' && t.system !== system) continue;
    items.push({
      countryCode: c.countryCode,
      countryNameFr: c.countryNameFr,
      currencyCode: c.currencyCode,
      ...t,
      crs: c.tax.crsLabel,
    });
  }
  items.sort((a, b) => (order[a.system] ?? 9) - (order[b.system] ?? 9) || a.pitTopPct - b.pitTopPct);
  return {
    updatedAt: ds.updatedAt,
    totalMatches: items.length,
    items: items.slice(0, Math.max(1, Math.min(200, Number(limit) || 70))),
  };
}

export function getCbdcInfo(countryCode) {
  return (
    SNAPSHOTS.cbdcByCountry[countryCode.toUpperCase()] ?? {
      status: 'none',
      scope: 'none',
      projectNameFr: 'Aucun projet MNBC officiel recensé',
      centralBankFr: 'Banque centrale locale',
      timelineFr: 'Aucune date de sortie prévue',
      targetBadge: 'Aucun',
      summaryFr: 'Aucun projet public de MNBC annoncé.',
    }
  );
}

export async function getCbdcStatusList({ status = 'all', scope = 'all', limit = 60 } = {}) {
  const ds = await getLiveDataset({ live: false });
  const order = { launched: 0, pilot: 1, development: 2, research: 3, cancelled: 4, none: 5 };
  const counts = { launched: 0, pilot: 0, development: 0, research: 0, cancelled: 0, none: 0 };
  const items = [];
  for (const c of ds.countries) {
    if (!c.isPrimaryCurrencyRep && status === 'all') continue;
    const cbdc = getCbdcInfo(c.countryCode);
    counts[cbdc.status] = (counts[cbdc.status] ?? 0) + 1;
    if (status === 'all' && cbdc.status === 'none') continue;
    if (status !== 'all' && cbdc.status !== status) continue;
    if (scope === 'retail' && cbdc.scope !== 'retail' && cbdc.scope !== 'both') continue;
    if (scope === 'wholesale' && cbdc.scope !== 'wholesale' && cbdc.scope !== 'both') continue;
    items.push({
      countryCode: c.countryCode,
      countryNameFr: c.countryNameFr,
      currencyCode: c.currencyCode,
      ...cbdc,
    });
  }
  items.sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9));
  return {
    updatedAt: ds.updatedAt,
    counts,
    totalMatches: items.length,
    items: items.slice(0, Math.max(1, Math.min(200, Number(limit) || 60))),
  };
}

export function getTaxStatus(countryCode) {
  const cc = countryCode.toUpperCase();
  const { crsActive, crsCommitted, fatcaOrigin, fatcaIga1, fatcaIga2 } = SNAPSHOTS.tax;
  const crs = crsActive.has(cc)
    ? 'active'
    : crsCommitted[cc]
      ? 'committed'
      : 'none';
  const fatca = fatcaOrigin.has(cc)
    ? 'origin'
    : fatcaIga1.has(cc)
      ? 'iga1'
      : fatcaIga2.has(cc)
        ? 'iga2'
        : 'none';
  return {
    crs,
    crsLabel: crs === 'active' ? 'CRS actif' : crs === 'committed' ? crsCommitted[cc] : 'Hors CRS',
    fatca,
    fatcaLabel:
      fatca === 'origin'
        ? 'FATCA US'
        : fatca === 'iga1'
          ? 'FATCA IGA Modèle 1'
          : fatca === 'iga2'
            ? 'FATCA IGA Modèle 2'
            : 'Sans IGA FATCA',
  };
}

export function classifyRegime(macro) {
  if (!macro) return { id: 'normal', labelFr: 'Normal' };
  const cpi = macro.inflationYoYPct;
  const gdp = macro.gdpGrowthPct;
  const qs = macro.quarterlyGdp ?? [];
  let qContraction = false;
  if (qs.length >= 2) {
    const last = qs[qs.length - 1].value;
    const prev = qs[qs.length - 2].value;
    if (last < 0 && prev < 0) qContraction = true;
    else if (last < 0 && qs.length >= 3) {
      const sum3 = qs.slice(-3).reduce((acc, p) => acc + p.value, 0);
      if (sum3 <= -0.2) qContraction = true;
    }
  }
  if (cpi !== null && cpi >= 30) return { id: 'hyperinflation', labelFr: 'Hyperinflation' };
  if (cpi !== null && cpi >= 3.5 && (qContraction || (gdp !== null && gdp <= 0.5))) {
    return { id: 'stagflation', labelFr: 'Stagflation' };
  }
  if (qContraction || (gdp !== null && gdp < 0)) return { id: 'recession', labelFr: 'Récession' };
  if (cpi !== null && cpi < 0) return { id: 'deflation', labelFr: 'Déflation' };
  if (cpi !== null && cpi >= 3.5) return { id: 'inflation', labelFr: 'Inflation' };
  return { id: 'normal', labelFr: 'Normal' };
}

export function getSdrStatus(ratioPct) {
  if (ratioPct === null || ratioPct === undefined || !Number.isFinite(ratioPct)) return 'N/D';
  if (ratioPct >= 100) return 'Excédentaire';
  if (ratioPct >= 70) return 'Équilibré';
  if (ratioPct >= 30) return 'Entamé';
  return 'Sous tension';
}

async function fetchJson(url, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'Vitruve-PPA-MCP/1.5', Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function getLiveDataset({ live = true, forceRefresh = false } = {}) {
  const now = Date.now();
  if (!forceRefresh && liveCache && now - liveCacheAt < CACHE_TTL_MS) {
    return liveCache;
  }

  let fxRates = null;
  let fxUpdatedAt = 'snapshot';
  let btcUsd = 88000;
  let goldUsd = SNAPSHOTS.goldSpotUsd;
  let xdrUsd = 1.33;
  let liveSources = [];

  if (live) {
    const [fxRes, btcRes, goldRes] = await Promise.allSettled([
      fetchJson('https://open.er-api.com/v6/latest/USD'),
      fetchJson('https://api.binance.com/api/v3/ticker/24hr?symbol=BTCUSDT'),
      fetchJson('https://api.binance.com/api/v3/ticker/24hr?symbol=PAXGUSDT'),
    ]);
    if (fxRes.status === 'fulfilled' && fxRes.value?.rates) {
      fxRates = fxRes.value.rates;
      fxUpdatedAt = fxRes.value.time_last_update_utc ?? new Date().toISOString();
      if (fxRates.XDR && fxRates.XDR > 0) xdrUsd = Math.round((1 / fxRates.XDR) * 10000) / 10000;
      liveSources.push('FX spot (open.er-api)');
    }
    if (btcRes.status === 'fulfilled' && Number(btcRes.value?.lastPrice) > 1000) {
      btcUsd = Math.round(Number(btcRes.value.lastPrice));
      liveSources.push('BTC spot (Binance)');
    }
    if (goldRes.status === 'fulfilled' && Number(goldRes.value?.lastPrice) > 500) {
      goldUsd = Math.round(Number(goldRes.value.lastPrice));
      liveSources.push('Or spot (Binance PAXG)');
    }
  }

  const countries = SNAPSHOTS.catalog.map((entry) => {
    const seed = SNAPSHOTS.seedByCountry.get(entry.countryCode);
    const liveFx =
      entry.countryCode === 'USA'
        ? 1.0
        : (fxRates && fxRates[entry.currencyCode] > 0
            ? fxRates[entry.currencyCode]
            : seed?.liveFxPerUsd ?? 1.0);

    const lastHist = seed?.history?.[seed.history.length - 1];
    const annualPpp = entry.countryCode === 'USA' ? 1.0 : (lastHist ? lastHist[1] : 1.0);
    const liveCplUsd =
      entry.countryCode === 'USA'
        ? 100.0
        : seed && fxRates && fxRates[entry.currencyCode] > 0
          ? Math.round((annualPpp / liveFx) * 100 * 100) / 100
          : (seed?.liveCplUsd ?? 50.0);

    const macro = SNAPSHOTS.macroByCountry[entry.countryCode] ?? null;
    const regime = classifyRegime(macro);
    const tax = getTaxStatus(entry.countryCode);

    return {
      ...entry,
      liveFxPerUsd: Math.round(liveFx * 10000) / 10000,
      annualPpp,
      liveCplUsd,
      macro,
      regime,
      tax,
    };
  });

  const byCountry = new Map(countries.map((c) => [c.countryCode, c]));
  const byCurrency = new Map();
  for (const c of countries) {
    if (c.isPrimaryCurrencyRep || !byCurrency.has(c.currencyCode)) {
      byCurrency.set(c.currencyCode, c);
    }
  }

  const result = {
    updatedAt: new Date().toISOString(),
    fxUpdatedAt,
    liveSources,
    market: {
      btcUsd,
      goldUsd,
      xdrUsd,
      eurPerUsd: fxRates?.EUR ?? 0.9343,
      xdrEur: Math.round(xdrUsd * (fxRates?.EUR ?? 0.9343) * 10000) / 10000,
    },
    countries,
    byCountry,
    byCurrency,
  };

  liveCache = result;
  liveCacheAt = now;
  return result;
}

export function resolveCountry(dataset, query) {
  const q = String(query ?? 'FRA').trim();
  const up = q.toUpperCase();
  if (dataset.byCountry.has(up)) return dataset.byCountry.get(up);
  if (dataset.byCurrency.has(up)) return dataset.byCurrency.get(up);
  const low = q.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
  return (
    dataset.countries.find((c) => {
      const name = c.countryNameFr.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
      const cur = c.currencyNameFr.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
      return name === low || name.includes(low) || cur.includes(low) || c.alpha2.toUpperCase() === up;
    }) ?? null
  );
}

export async function getCountryProfile(targetQuery, refQuery = 'EUR', amount = 1000) {
  const ds = await getLiveDataset();
  const target = resolveCountry(ds, targetQuery);
  const ref = resolveCountry(ds, refQuery) ?? ds.byCountry.get('FRA');
  if (!target) {
    throw new Error(`Pays ou devise introuvable : "${targetQuery}"`);
  }

  const pouvoirDeViePct = Math.round(((ref.liveCplUsd / target.liveCplUsd) - 1) * 1000) / 10;
  const equivalentInRef = Math.round(amount * (ref.liveCplUsd / target.liveCplUsd));
  const marketCrossRate = Math.round((target.liveFxPerUsd / ref.liveFxPerUsd) * 10000) / 10000;
  const convertedAmount = Math.round(amount * marketCrossRate);

  return {
    updatedAt: ds.updatedAt,
    reference: {
      countryCode: ref.countryCode,
      countryNameFr: ref.countryNameFr,
      currencyCode: ref.currencyCode,
      symbol: ref.symbol,
      liveCplUsd: ref.liveCplUsd,
    },
    target: {
      countryCode: target.countryCode,
      countryNameFr: target.countryNameFr,
      currencyCode: target.currencyCode,
      currencyNameFr: target.currencyNameFr,
      symbol: target.symbol,
      region: target.region,
      oecdMember: target.oecdMember,
      liveCplUsd: target.liveCplUsd,
      liveFxPerUsd: target.liveFxPerUsd,
    },
    ppaComparison: {
      amountRef: amount,
      pouvoirDeViePct,
      equivalentInRef,
      marketCrossRate,
      convertedAmountLocal: convertedAmount,
      relativePriceIndex: Math.round((target.liveCplUsd / ref.liveCplUsd) * 1000) / 10,
    },
    macro: target.macro
      ? {
          regime: target.regime.labelFr,
          regimeId: target.regime.id,
          inflationYoYPct: target.macro.inflationYoYPct,
          inflationPeriod: target.macro.inflationPeriod,
          inflationSource: target.macro.inflationSource,
          gdpGrowthPct: target.macro.gdpGrowthPct,
          gdpPeriod: target.macro.gdpPeriod,
          gdpSource: target.macro.gdpSource,
          quarterlyGdp: target.macro.quarterlyGdp ?? [],
          quarterlyGdpSource: target.macro.quarterlyGdpSource ?? null,
          publicDebtPctGdp: target.macro.publicDebtPctGdp ?? null,
          publicDebtPeriod: target.macro.publicDebtPeriod ?? null,
          sdr:
            target.macro.sdrHoldingsBn !== undefined && target.macro.sdrHoldingsBn !== null
              ? {
                  holdingsBn: target.macro.sdrHoldingsBn,
                  allocationBn: target.macro.sdrAllocationBn ?? null,
                  ratioPct: target.macro.sdrRatioPct ?? null,
                  status: getSdrStatus(target.macro.sdrRatioPct),
                  period: target.macro.sdrPeriod ?? '',
                }
              : null,
        }
      : null,
    taxTransparency: target.tax,
    expatTaxation: getGlobalTaxInfo(target.countryCode),
    cbdc: getCbdcInfo(target.countryCode),
  };
}

export async function getPpaRanking({
  ref = 'EUR',
  amount = 1000,
  minGain = null,
  maxGain = null,
  crs = 'all',
  regime = 'all',
  scope = 'currencies',
  limit = 20,
} = {}) {
  const ds = await getLiveDataset();
  const refRec = resolveCountry(ds, ref) ?? ds.byCountry.get('FRA');
  const pool = ds.countries.filter((c) => {
    if (c.countryCode === refRec.countryCode) return false;
    if (scope === 'currencies' && !c.isPrimaryCurrencyRep) return false;
    if (crs === 'crs' && c.tax.crs !== 'active') return false;
    if (crs === 'hors-crs' && c.tax.crs === 'active') return false;
    if (crs === 'neither' && (c.tax.crs === 'active' || c.tax.fatca !== 'none')) return false;
    if (regime !== 'all' && c.regime.id !== regime) return false;
    return true;
  });

  const ranked = pool
    .map((c) => {
      const pouvoirDeViePct = Math.round(((refRec.liveCplUsd / c.liveCplUsd) - 1) * 1000) / 10;
      return {
        countryCode: c.countryCode,
        countryNameFr: c.countryNameFr,
        currencyCode: c.currencyCode,
        symbol: c.symbol,
        liveCplUsd: c.liveCplUsd,
        pouvoirDeViePct,
        equivalentInRef: Math.round(amount * (refRec.liveCplUsd / c.liveCplUsd)),
        regime: c.regime.labelFr,
        inflationYoYPct: c.macro?.inflationYoYPct ?? null,
        gdpGrowthPct: c.macro?.gdpGrowthPct ?? null,
        sdrRatioPct: c.macro?.sdrRatioPct ?? null,
        publicDebtPctGdp: c.macro?.publicDebtPctGdp ?? null,
        crs: c.tax.crsLabel,
        fatca: c.tax.fatcaLabel,
      };
    })
    .filter((r) => {
      if (minGain !== null && r.pouvoirDeViePct < minGain) return false;
      if (maxGain !== null && r.pouvoirDeViePct > maxGain) return false;
      return true;
    })
    .sort((a, b) => b.pouvoirDeViePct - a.pouvoirDeViePct);

  return {
    updatedAt: ds.updatedAt,
    reference: `${refRec.countryNameFr} (${refRec.currencyCode})`,
    amountRef: amount,
    totalMatches: ranked.length,
    items: ranked.slice(0, Math.max(1, Math.min(200, Number(limit) || 20))),
  };
}

export async function getMacroRegimes({ regime = 'all', limit = 40 } = {}) {
  const ds = await getLiveDataset();
  const counts = {};
  const list = [];
  for (const c of ds.countries) {
    if (!c.macro) continue;
    counts[c.regime.id] = (counts[c.regime.id] ?? 0) + 1;
    if (regime !== 'all' && c.regime.id !== regime) continue;
    list.push({
      countryCode: c.countryCode,
      countryNameFr: c.countryNameFr,
      currencyCode: c.currencyCode,
      regime: c.regime.labelFr,
      regimeId: c.regime.id,
      inflationYoYPct: c.macro.inflationYoYPct,
      inflationPeriod: c.macro.inflationPeriod,
      gdpGrowthPct: c.macro.gdpGrowthPct,
      quarterlyGdp: c.macro.quarterlyGdp ?? [],
      quarterlyGdpSource: c.macro.quarterlyGdpSource ?? null,
      publicDebtPctGdp: c.macro.publicDebtPctGdp ?? null,
    });
  }
  list.sort((a, b) => (b.inflationYoYPct ?? -999) - (a.inflationYoYPct ?? -999));
  return {
    updatedAt: ds.updatedAt,
    filter: regime,
    distribution: counts,
    totalMatches: list.length,
    items: list.slice(0, Math.max(1, Math.min(200, Number(limit) || 40))),
  };
}

export async function getSdrRanking({ sort = 'holdings_desc', limit = 20 } = {}) {
  const ds = await getLiveDataset();
  const items = ds.countries
    .filter((c) => c.macro?.sdrHoldingsBn !== undefined && c.macro?.sdrHoldingsBn !== null)
    .map((c) => ({
      countryCode: c.countryCode,
      countryNameFr: c.countryNameFr,
      currencyCode: c.currencyCode,
      sdrHoldingsBn: c.macro.sdrHoldingsBn,
      sdrAllocationBn: c.macro.sdrAllocationBn ?? null,
      sdrRatioPct: c.macro.sdrRatioPct ?? null,
      status: getSdrStatus(c.macro.sdrRatioPct),
      period: c.macro.sdrPeriod ?? '',
      publicDebtPctGdp: c.macro.publicDebtPctGdp ?? null,
    }));

  if (sort === 'ratio_asc') {
    items.sort((a, b) => (a.sdrRatioPct ?? 9999) - (b.sdrRatioPct ?? 9999));
  } else if (sort === 'ratio_desc') {
    items.sort((a, b) => (b.sdrRatioPct ?? -1) - (a.sdrRatioPct ?? -1));
  } else {
    items.sort((a, b) => (b.sdrHoldingsBn ?? -1) - (a.sdrHoldingsBn ?? -1));
  }

  return {
    updatedAt: ds.updatedAt,
    xdrRate: { usd: ds.market.xdrUsd, eur: ds.market.xdrEur },
    sort,
    totalCountries: items.length,
    items: items.slice(0, Math.max(1, Math.min(200, Number(limit) || 20))),
  };
}

export async function buildObsidianMarkdown(targetQuery, refQuery = 'EUR', amount = 1000) {
  const p = await getCountryProfile(targetQuery, refQuery, amount);
  const dateStr = new Date().toISOString().slice(0, 10);
  const t = p.target;
  const r = p.reference;
  const m = p.macro;
  const fmtPct = (v) =>
    v === null || v === undefined ? '—' : `${v > 0 ? '+' : ''}${Number(v).toFixed(1).replace('.', ',')} %`;

  const qLines =
    m?.quarterlyGdp?.length > 0
      ? m.quarterlyGdp.map((q) => `- **${q.period}** : ${fmtPct(q.value)}`).join('\n')
      : '- Données trimestrielles non publiées (suivi annuel FMI/BM)';

  const sdrBlock = m?.sdr
    ? `| Avoirs DTS (FMI) | **${m.sdr.holdingsBn} Md DTS** (${m.sdr.period}) |
| Allocation nette FMI | ${m.sdr.allocationBn ?? '—'} Md DTS |
| Ratio Avoirs / Allocation | **${m.sdr.ratioPct ?? '—'} %** (${m.sdr.status}) |`
    : '| Réserves DTS (FMI) | Non disponible |';

  return `---
title: "Fiche Macro & PPA — ${t.countryNameFr} (${t.currencyCode})"
date: ${dateStr}
country_code: ${t.countryCode}
currency: ${t.currencyCode}
reference_currency: ${r.currencyCode}
regime: ${m?.regime ?? 'Normal'}
pouvoir_de_vie_pct: ${p.ppaComparison.pouvoirDeViePct}
inflation_pct: ${m?.inflationYoYPct ?? ''}
pib_pct: ${m?.gdpGrowthPct ?? ''}
dette_pib_pct: ${m?.publicDebtPctGdp ?? ''}
dts_ratio_pct: ${m?.sdr?.ratioPct ?? ''}
tags:
  - vitruve-ppa
  - macroeconomie
  - devises
  - ${t.countryCode.toLowerCase()}
---

# ${t.countryNameFr} (${t.currencyCode}) — Analyse Vitruve PPA

> Synthèse temps réel générée par **Vitruve PPA** le ${dateStr} (référence : **${r.countryNameFr} · ${r.currencyCode}**).

## Pouvoir d'achat & PPA
| Indicateur | Valeur |
| :--- | :--- |
| Gain / Perte de pouvoir de vie vs ${r.currencyCode} | **${fmtPct(p.ppaComparison.pouvoirDeViePct)}** |
| Équivalent de ${amount.toLocaleString('fr-FR')} ${r.symbol} sur place | **${p.ppaComparison.equivalentInRef.toLocaleString('fr-FR')} ${r.symbol}** (${p.ppaComparison.convertedAmountLocal.toLocaleString('fr-FR')} ${t.symbol}) |
| Indice de prix local (Base 100 = ${r.currencyCode}) | ${p.ppaComparison.relativePriceIndex} (CPL USD : ${t.liveCplUsd}) |
| Taux de change spot | 1 ${r.currencyCode} = ${p.ppaComparison.marketCrossRate} ${t.currencyCode} |

## Régime économique & Finances publiques
| Indicateur | Valeur |
| :--- | :--- |
| Régime détecté | **${m?.regime ?? 'Normal'}** |
| Inflation annuelle (IPC) | **${fmtPct(m?.inflationYoYPct)}** (${m?.inflationSource ?? 'FMI'} ${m?.inflationPeriod ?? ''}) |
| Croissance PIB réel annuel | **${fmtPct(m?.gdpGrowthPct)}** (${m?.gdpSource ?? 'FMI'} ${m?.gdpPeriod ?? ''}) |
| Dette publique brute | **${m?.publicDebtPctGdp !== null && m?.publicDebtPctGdp !== undefined ? `${m.publicDebtPctGdp} % du PIB` : '—'}** (FMI ${m?.publicDebtPeriod ?? ''}) |
${sdrBlock}

### PIB trimestriel (T/T · ${m?.quarterlyGdpSource ?? 'Annuel'})
${qLines}

## Transparence fiscale (CRS / FATCA)
- **CRS (OCDE)** : ${p.taxTransparency.crsLabel}
- **FATCA (États-Unis)** : ${p.taxTransparency.fatcaLabel}

## Notes d'analyse personnelle
- Liens connexes : [[Devises & Pouvoir d'Achat]], [[${r.countryNameFr}]]
`;
}
