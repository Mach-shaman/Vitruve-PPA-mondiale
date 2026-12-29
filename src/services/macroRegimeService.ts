import type {
  CountryMacroData,
  EconomicRegime,
  MacroRegimeDataset,
} from '../types/ppa';
import { SNAPSHOT_MACRO_BY_COUNTRY } from '../data/macroRegimeSnapshot';
import { parseCsv } from './oecdPpaService';

const CURRENT_YEAR = Math.max(2026, new Date().getFullYear());

const OECD_MONTHLY_CPI_URL =
  `https://sdmx.oecd.org/public/rest/data/OECD.SDD.TPS,DSD_PRICES@DF_PRICES_ALL/.M.N.CPI.PA._T.N.GY?startPeriod=${CURRENT_YEAR - 1}-06&format=csvfilewithlabels`;

const IMF_WEO_URL =
  `https://api.imf.org/external/sdmx/2.1/data/WEO/.PCPIPCH+NGDP_RPCH+GGXWDG_NGDP.A?startPeriod=${CURRENT_YEAR - 1}`;

function getRollingFaStartPeriod(): string {
  const d = new Date();
  d.setMonth(d.getMonth() - 4);
  const y = Math.max(2026, d.getFullYear());
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

const IMF_FA_SDR_URL =
  `https://api.imf.org/external/sdmx/2.1/data/FA/.F12HFA_XDR+IMFNCA_XDR+F12HFA_POAL_PT.M?startPeriod=${getRollingFaStartPeriod()}`;

const USE_LOCAL_WB_PROXY =
  import.meta.env.DEV ||
  (typeof globalThis.location !== 'undefined' &&
    (globalThis.location.hostname === '127.0.0.1' ||
      globalThis.location.hostname === 'localhost' ||
      globalThis.location.hostname.endsWith('.workers.dev')));

const WB_BASE = USE_LOCAL_WB_PROXY ? '/api/wb' : 'https://api.worldbank.org';

const WB_CPI_YOY_URL =
  `${WB_BASE}/v2/country/all/indicator/FP.CPI.TOTL.ZG?format=json&mrv=2&per_page=900`;

const WB_GDP_YOY_URL =
  `${WB_BASE}/v2/country/all/indicator/NY.GDP.MKTP.KD.ZG?format=json&mrv=2&per_page=900`;

const EUROSTAT_QUARTERLY_GDP_URL =
  `https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/namq_10_gdp?format=JSON&lang=en&na_item=B1GQ&s_adj=SCA&unit=CLV_PCH_PRE&sinceTimePeriod=${CURRENT_YEAR - 1}-Q1`;

const OECD_QNA_OECD_URL =
  `https://sdmx.oecd.org/public/rest/data/OECD.SDD.NAD,DSD_NAMAIN1@DF_QNA_EXPENDITURE_GROWTH_OECD/Q.Y..S1..B1GQ......G1.?startPeriod=${CURRENT_YEAR - 1}-Q1&format=csvfilewithlabels`;

const OECD_QNA_G20_URL =
  `https://sdmx.oecd.org/public/rest/data/OECD.SDD.NAD,DSD_NAMAIN1@DF_QNA_EXPENDITURE_GROWTH_G20/Q.Y..S1..B1GQ......G1.?startPeriod=${CURRENT_YEAR - 1}-Q1&format=csvfilewithlabels`;

const IMF_QNEA_URL =
  `https://api.imf.org/external/sdmx/2.1/data/QNEA/.B1GQ.Q.SA.XDC.Q?startPeriod=${CURRENT_YEAR - 2}-Q3`;

const CACHE_KEY = 'vitruve_macro_regime_cache_v5';
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const REQUEST_TIMEOUT_MS = 14_000;

const EUROSTAT_GEO_TO_ISO3: Record<string, string> = {
  FR: 'FRA', DE: 'DEU', IT: 'ITA', ES: 'ESP', PT: 'PRT', NL: 'NLD', BE: 'BEL',
  AT: 'AUT', IE: 'IRL', FI: 'FIN', LU: 'LUX', SK: 'SVK', SI: 'SVN', EE: 'EST',
  LV: 'LVA', LT: 'LTU', CY: 'CYP', HR: 'HRV', MT: 'MLT', BG: 'BGR', EL: 'GRC',
  PL: 'POL', CZ: 'CZE', HU: 'HUN', RO: 'ROU', SE: 'SWE', DK: 'DNK', NO: 'NOR',
  IS: 'ISL', CH: 'CHE', UK: 'GBR', RS: 'SRB', AL: 'ALB', MK: 'MKD', ME: 'MNE',
  BA: 'BIH', TR: 'TUR',
};

export interface EconomicRegimeMeta {
  id: EconomicRegime;
  labelFr: string;
  shortRuleFr: string;
  explanationFr: string;
  dotHex: string;
  pillClass: string;
}

export const ECONOMIC_REGIME_META: Record<EconomicRegime, EconomicRegimeMeta> = {
  normal: {
    id: 'normal',
    labelFr: 'Normal',
    shortRuleFr: 'Inflation 0 % → 3,5 % · PIB positif',
    explanationFr: 'Prix maîtrisés et activité économique en croissance modérée.',
    dotHex: '#2EC486',
    pillClass: 'border-[#2EC486]/40 bg-[#2EC486]/12 text-[#2EC486]',
  },
  inflation: {
    id: 'inflation',
    labelFr: 'Inflation',
    shortRuleFr: 'Inflation ≥ 3,5 % · PIB > 0,5 %',
    explanationFr: 'Hausse soutenue des prix : votre argent achète moins chaque année malgré une économie active.',
    dotHex: '#F59E0B',
    pillClass: 'border-[#F59E0B]/45 bg-[#F59E0B]/14 text-[#F7B955]',
  },
  hyperinflation: {
    id: 'hyperinflation',
    labelFr: 'Hyperinflation',
    shortRuleFr: 'Inflation ≥ 30 % par an',
    explanationFr: 'Perte accélérée de la valeur de la monnaie : les prix s’envolent de mois en mois.',
    dotHex: '#EF4444',
    pillClass: 'border-[#E5534B]/55 bg-[#E5534B]/18 text-[#F27972]',
  },
  deflation: {
    id: 'deflation',
    labelFr: 'Déflation',
    shortRuleFr: 'Inflation < 0 %',
    explanationFr: 'Baisse générale des prix : signe fréquent d’une demande trop faible ou d’un frein du crédit.',
    dotHex: '#4F8FF7',
    pillClass: 'border-[#4F8FF7]/45 bg-[#4F8FF7]/14 text-[#8AB8FF]',
  },
  stagflation: {
    id: 'stagflation',
    labelFr: 'Stagflation',
    shortRuleFr: 'Inflation ≥ 3,5 % ET PIB ≤ 0,5 %',
    explanationFr: 'Double peine : les prix montent vite pendant que l’économie stagne ou recule.',
    dotHex: '#C084FC',
    pillClass: 'border-[#A855F7]/50 bg-[#A855F7]/15 text-[#D8B4FE]',
  },
  recession: {
    id: 'recession',
    labelFr: 'Récession',
    shortRuleFr: 'PIB annuel < 0 % ou contraction T/T',
    explanationFr: 'L’activité économique recule : PIB annuel négatif ou contraction sur plusieurs trimestres.',
    dotHex: '#E5534B',
    pillClass: 'border-[#E5534B]/45 bg-[#E5534B]/14 text-[#F27972]',
  },
};

export const ALL_ECONOMIC_REGIMES: readonly EconomicRegimeMeta[] = [
  ECONOMIC_REGIME_META.normal,
  ECONOMIC_REGIME_META.inflation,
  ECONOMIC_REGIME_META.hyperinflation,
  ECONOMIC_REGIME_META.deflation,
  ECONOMIC_REGIME_META.stagflation,
  ECONOMIC_REGIME_META.recession,
];

function hasQuarterlyContraction(macro: CountryMacroData): boolean {
  const qs = macro.quarterlyGdp;
  if (!qs || qs.length < 2) return false;
  const last = qs[qs.length - 1].value;
  const prev = qs[qs.length - 2].value;
  // Technical recession: 2 consecutive negative quarters
  if (last < 0 && prev < 0) return true;
  // Persistent quarterly contraction: latest quarter negative & cumulative 3-quarter drop <= -0.2%
  if (last < 0 && qs.length >= 3) {
    const sum3 = qs.slice(-3).reduce((acc, p) => acc + p.value, 0);
    if (sum3 <= -0.2) return true;
  }
  return false;
}

export function classifyEconomicRegime(
  macro: CountryMacroData | null | undefined,
): EconomicRegimeMeta {
  if (!macro) return ECONOMIC_REGIME_META.normal;
  const cpi = macro.inflationYoYPct;
  const gdp = macro.gdpGrowthPct;
  const qContraction = hasQuarterlyContraction(macro);

  if (cpi !== null && cpi >= 30) {
    return ECONOMIC_REGIME_META.hyperinflation;
  }
  if (cpi !== null && cpi >= 3.5 && (qContraction || (gdp !== null && gdp <= 0.5))) {
    return ECONOMIC_REGIME_META.stagflation;
  }
  if (qContraction || (gdp !== null && gdp < 0)) {
    return ECONOMIC_REGIME_META.recession;
  }
  if (cpi !== null && cpi < 0) {
    return ECONOMIC_REGIME_META.deflation;
  }
  if (cpi !== null && cpi >= 3.5) {
    return ECONOMIC_REGIME_META.inflation;
  }
  return ECONOMIC_REGIME_META.normal;
}

export interface SdrStatusMeta {
  labelFr: string;
  dotHex: string;
  pillClass: string;
}

export function getSdrStatusMeta(ratioPct: number | null | undefined): SdrStatusMeta {
  if (ratioPct === null || ratioPct === undefined || !Number.isFinite(ratioPct)) {
    return {
      labelFr: 'N/D',
      dotHex: '#9AA5B4',
      pillClass: 'border-white/15 bg-white/[0.05] text-[#9AA5B4]',
    };
  }
  if (ratioPct >= 100) {
    return {
      labelFr: 'Excédentaire',
      dotHex: '#2EC486',
      pillClass: 'border-[#2EC486]/40 bg-[#2EC486]/12 text-[#2EC486]',
    };
  }
  if (ratioPct >= 70) {
    return {
      labelFr: 'Équilibré',
      dotHex: '#D4AF5F',
      pillClass: 'border-[#D4AF5F]/40 bg-[#D4AF5F]/14 text-[#E8C97A]',
    };
  }
  if (ratioPct >= 30) {
    return {
      labelFr: 'Entamé',
      dotHex: '#F59E0B',
      pillClass: 'border-[#F59E0B]/45 bg-[#F59E0B]/14 text-[#F7B955]',
    };
  }
  return {
    labelFr: 'Sous tension',
    dotHex: '#E5534B',
    pillClass: 'border-[#E5534B]/45 bg-[#E5534B]/14 text-[#F27972]',
  };
}

export function formatSdrAmount(bn: number | null | undefined): string {
  if (bn === null || bn === undefined || !Number.isFinite(bn)) return '—';
  if (Math.abs(bn) >= 1) {
    return `${bn.toFixed(bn >= 10 ? 1 : 2).replace('.', ',')} Md`;
  }
  const millions = bn * 1000;
  return `${Math.round(millions).toLocaleString('fr-FR')} M`;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

async function fetchWithTimeout(url: string, accept: string): Promise<Response> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: accept },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

async function fetchOecdMonthlyCpi(): Promise<Map<string, { period: string; val: number }>> {
  const res = await fetchWithTimeout(OECD_MONTHLY_CPI_URL, 'text/csv,text/plain,*/*');
  const rows = parseCsv(await res.text());
  const out = new Map<string, { period: string; val: number }>();
  if (rows.length < 2) return out;

  const headers = rows[0].map((h) => h.trim().toUpperCase());
  const iArea = headers.indexOf('REF_AREA');
  const iTp = headers.indexOf('TIME_PERIOD');
  const iVal = headers.indexOf('OBS_VALUE');
  if (iArea === -1 || iTp === -1 || iVal === -1) return out;

  for (let i = 1; i < rows.length; i += 1) {
    const r = rows[i];
    const cc = r[iArea]?.trim().toUpperCase();
    const tp = r[iTp]?.trim();
    const num = Number.parseFloat(r[iVal]?.trim() ?? '');
    if (!cc || cc.length !== 3 || !tp || !Number.isFinite(num)) continue;
    const prev = out.get(cc);
    if (!prev || tp > prev.period) {
      out.set(cc, { period: tp, val: round2(num) });
    }
  }
  return out;
}

async function fetchImfWeo(): Promise<{
  cpi: Map<string, { period: string; val: number }>;
  gdp: Map<string, { period: string; val: number }>;
  debt: Map<string, { period: string; val: number }>;
}> {
  const cpi = new Map<string, { period: string; val: number }>();
  const gdp = new Map<string, { period: string; val: number }>();
  const debt = new Map<string, { period: string; val: number }>();
  if (typeof globalThis.DOMParser === 'undefined') return { cpi, gdp, debt };

  const res = await fetchWithTimeout(IMF_WEO_URL, 'application/xml,text/xml,*/*');
  const doc = new DOMParser().parseFromString(await res.text(), 'application/xml');
  const seriesNodes = doc.getElementsByTagName('Series');

  for (let i = 0; i < seriesNodes.length; i += 1) {
    const s = seriesNodes[i];
    const cc = s.getAttribute('COUNTRY')?.trim().toUpperCase() ?? '';
    const ind = s.getAttribute('INDICATOR')?.trim().toUpperCase() ?? '';
    if (cc.length !== 3 || (ind !== 'PCPIPCH' && ind !== 'NGDP_RPCH' && ind !== 'GGXWDG_NGDP')) {
      continue;
    }

    let bestYr = '';
    let bestVal: number | null = null;
    const obsNodes = s.getElementsByTagName('Obs');
    for (let j = 0; j < obsNodes.length; j += 1) {
      const o = obsNodes[j];
      const tp = o.getAttribute('TIME_PERIOD')?.trim() ?? '';
      const yrNum = Number(tp);
      const val = Number.parseFloat(o.getAttribute('OBS_VALUE')?.trim() ?? '');
      if (!Number.isInteger(yrNum) || yrNum > CURRENT_YEAR || !Number.isFinite(val)) continue;
      if (tp > bestYr) {
        bestYr = tp;
        bestVal = ind === 'GGXWDG_NGDP' ? Math.round(val * 10) / 10 : round2(val);
      }
    }

    if (bestYr && bestVal !== null) {
      const target = ind === 'PCPIPCH' ? cpi : ind === 'NGDP_RPCH' ? gdp : debt;
      target.set(cc, { period: bestYr, val: bestVal });
    }
  }

  return { cpi, gdp, debt };
}

interface SdrCountryPosition {
  holdingsBn: number | null;
  allocationBn: number | null;
  ratioPct: number | null;
  period: string;
}

async function fetchImfSdrPositions(): Promise<Map<string, SdrCountryPosition>> {
  const out = new Map<string, SdrCountryPosition>();
  if (typeof globalThis.DOMParser === 'undefined') return out;

  const res = await fetchWithTimeout(IMF_FA_SDR_URL, 'application/xml,text/xml,*/*');
  const doc = new DOMParser().parseFromString(await res.text(), 'application/xml');
  const seriesNodes = doc.getElementsByTagName('Series');
  const raw = new Map<string, Record<string, { period: string; val: number }>>();

  for (let i = 0; i < seriesNodes.length; i += 1) {
    const s = seriesNodes[i];
    const cc = s.getAttribute('COUNTRY')?.trim().toUpperCase() ?? '';
    const ind = s.getAttribute('INDICATOR')?.trim().toUpperCase() ?? '';
    if (
      cc.length !== 3 ||
      (ind !== 'F12HFA_XDR' && ind !== 'IMFNCA_XDR' && ind !== 'F12HFA_POAL_PT')
    ) {
      continue;
    }

    let bestTp = '';
    let bestVal: number | null = null;
    const obsNodes = s.getElementsByTagName('Obs');
    for (let j = 0; j < obsNodes.length; j += 1) {
      const o = obsNodes[j];
      const tp = (o.getAttribute('TIME_PERIOD')?.trim() ?? '').replace('-M', '-');
      const val = Number.parseFloat(o.getAttribute('OBS_VALUE')?.trim() ?? '');
      if (!tp || !Number.isFinite(val)) continue;
      if (tp > bestTp) {
        bestTp = tp;
        bestVal = val;
      }
    }

    if (bestTp && bestVal !== null) {
      let bucket = raw.get(cc);
      if (!bucket) {
        bucket = {};
        raw.set(cc, bucket);
      }
      bucket[ind] = { period: bestTp, val: bestVal };
    }
  }

  for (const [cc, bucket] of raw.entries()) {
    const h = bucket.F12HFA_XDR;
    const a = bucket.IMFNCA_XDR;
    const r = bucket.F12HFA_POAL_PT;
    if (!h && !a) continue;
    const holdingsBn = h ? Math.round((h.val / 1e9) * 1000) / 1000 : null;
    const allocationBn = a ? Math.round((a.val / 1e9) * 1000) / 1000 : null;
    const ratioPct = r
      ? Math.round(r.val * 10) / 10
      : holdingsBn !== null && allocationBn && allocationBn > 0
        ? Math.round((holdingsBn / allocationBn) * 1000) / 10
        : null;
    out.set(cc, {
      holdingsBn,
      allocationBn,
      ratioPct,
      period: (h ?? a)!.period,
    });
  }

  return out;
}

interface WbRow {
  countryiso3code?: string;
  date?: string;
  value?: number | null;
}

async function fetchWbIndicator(url: string): Promise<Map<string, { period: string; val: number }>> {
  const res = await fetchWithTimeout(url, 'application/json');
  const payload = (await res.json()) as [unknown, WbRow[]?];
  const rows = Array.isArray(payload?.[1]) ? payload[1] : [];
  const out = new Map<string, { period: string; val: number }>();

  for (const row of rows) {
    const cc = row.countryiso3code?.trim().toUpperCase();
    const yr = row.date?.trim();
    const val = row.value;
    if (!cc || cc.length !== 3 || !yr || typeof val !== 'number' || !Number.isFinite(val)) {
      continue;
    }
    const prev = out.get(cc);
    if (!prev || yr > prev.period) {
      out.set(cc, { period: yr, val: round2(val) });
    }
  }
  return out;
}

async function fetchEurostatQuarterlyGdp(): Promise<
  Map<string, Array<{ period: string; value: number }>>
> {
  const res = await fetchWithTimeout(EUROSTAT_QUARTERLY_GDP_URL, 'application/json');
  const payload = (await res.json()) as {
    dimension?: {
      geo?: { category?: { index?: Record<string, number> } };
      time?: { category?: { index?: Record<string, number> } };
    };
    value?: Record<string, number>;
  };

  const out = new Map<string, Array<{ period: string; value: number }>>();
  const geoIdx = payload.dimension?.geo?.category?.index;
  const timeIdx = payload.dimension?.time?.category?.index;
  const values = payload.value;
  if (!geoIdx || !timeIdx || !values) return out;

  const timeKeys = Object.keys(timeIdx).sort((a, b) => timeIdx[a] - timeIdx[b]);
  const nTime = timeKeys.length;

  for (const [geo, gi] of Object.entries(geoIdx)) {
    const iso3 = EUROSTAT_GEO_TO_ISO3[geo];
    if (!iso3) continue;
    const pts: Array<{ period: string; value: number }> = [];
    for (let ti = 0; ti < nTime; ti += 1) {
      const val = values[String(gi * nTime + ti)];
      if (typeof val === 'number' && Number.isFinite(val)) {
        pts.push({ period: timeKeys[ti], value: round2(val) });
      }
    }
    if (pts.length > 0) {
      out.set(iso3, pts.slice(-4));
    }
  }
  return out;
}

function quarterIndex(period: string): number | null {
  const m = /^(\d{4})-Q([1-4])$/.exec(period);
  if (!m) return null;
  return Number(m[1]) * 4 + (Number(m[2]) - 1);
}

async function fetchOecdQnaCsv(
  url: string,
): Promise<Map<string, Array<{ period: string; value: number }>>> {
  const res = await fetchWithTimeout(url, 'text/csv,text/plain,*/*');
  const rows = parseCsv(await res.text());
  const byCountry = new Map<string, Map<string, number>>();
  if (rows.length < 2) return new Map();

  const headers = rows[0].map((h) => h.trim().toUpperCase());
  const iArea = headers.indexOf('REF_AREA');
  const iTp = headers.indexOf('TIME_PERIOD');
  const iVal = headers.indexOf('OBS_VALUE');
  if (iArea === -1 || iTp === -1 || iVal === -1) return new Map();

  for (let i = 1; i < rows.length; i += 1) {
    const r = rows[i];
    const cc = r[iArea]?.trim().toUpperCase();
    const tp = r[iTp]?.trim();
    const num = Number.parseFloat(r[iVal]?.trim() ?? '');
    if (!cc || cc.length !== 3 || !tp || quarterIndex(tp) === null || !Number.isFinite(num)) {
      continue;
    }
    let map = byCountry.get(cc);
    if (!map) {
      map = new Map();
      byCountry.set(cc, map);
    }
    map.set(tp, round2(num));
  }

  const out = new Map<string, Array<{ period: string; value: number }>>();
  for (const [cc, ptsMap] of byCountry.entries()) {
    const pts = Array.from(ptsMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-4)
      .map(([period, value]) => ({ period, value }));
    if (pts.length > 0) out.set(cc, pts);
  }
  return out;
}

async function fetchOecdQuarterlyGdp(): Promise<
  Map<string, Array<{ period: string; value: number }>>
> {
  const [oecdRes, g20Res] = await Promise.allSettled([
    fetchOecdQnaCsv(OECD_QNA_OECD_URL),
    fetchOecdQnaCsv(OECD_QNA_G20_URL),
  ]);
  const out = new Map<string, Array<{ period: string; value: number }>>();
  for (const settled of [oecdRes, g20Res]) {
    if (settled.status !== 'fulfilled') continue;
    for (const [cc, pts] of settled.value.entries()) {
      const prev = out.get(cc);
      if (!prev || pts[pts.length - 1].period > prev[prev.length - 1].period) {
        out.set(cc, pts);
      }
    }
  }
  return out;
}

async function fetchImfQuarterlyGdp(): Promise<
  Map<string, Array<{ period: string; value: number }>>
> {
  const out = new Map<string, Array<{ period: string; value: number }>>();
  if (typeof globalThis.DOMParser === 'undefined') return out;

  const res = await fetchWithTimeout(IMF_QNEA_URL, 'application/xml,text/xml,*/*');
  const doc = new DOMParser().parseFromString(await res.text(), 'application/xml');
  const seriesNodes = doc.getElementsByTagName('Series');
  const minPeriod = `${CURRENT_YEAR - 1}-Q1`;

  for (let i = 0; i < seriesNodes.length; i += 1) {
    const s = seriesNodes[i];
    const cc = s.getAttribute('COUNTRY')?.trim().toUpperCase() ?? '';
    if (cc.length !== 3) continue;

    const obs: Array<{ period: string; qIdx: number; val: number }> = [];
    const obsNodes = s.getElementsByTagName('Obs');
    for (let j = 0; j < obsNodes.length; j += 1) {
      const o = obsNodes[j];
      const tp = o.getAttribute('TIME_PERIOD')?.trim() ?? '';
      const qIdx = quarterIndex(tp);
      const val = Number.parseFloat(o.getAttribute('OBS_VALUE')?.trim() ?? '');
      if (qIdx === null || !Number.isFinite(val) || val <= 0) continue;
      obs.push({ period: tp, qIdx, val });
    }
    if (obs.length < 2) continue;
    obs.sort((a, b) => a.qIdx - b.qIdx);

    const pts: Array<{ period: string; value: number }> = [];
    for (let k = 1; k < obs.length; k += 1) {
      const prev = obs[k - 1];
      const cur = obs[k];
      if (cur.qIdx === prev.qIdx + 1 && prev.val > 0) {
        pts.push({ period: cur.period, value: round2(((cur.val / prev.val) - 1) * 100) });
      }
    }
    if (pts.length === 0 || pts[pts.length - 1].period < minPeriod) continue;
    const recent = pts.slice(-4);
    const existing = out.get(cc);
    if (!existing || recent[recent.length - 1].period > existing[existing.length - 1].period) {
      out.set(cc, recent);
    }
  }
  return out;
}

function readCached(): MacroRegimeDataset | null {
  try {
    if (typeof globalThis.localStorage === 'undefined') return null;
    const raw = globalThis.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; data?: MacroRegimeDataset };
    if (
      typeof parsed.savedAt !== 'number' ||
      Date.now() - parsed.savedAt > CACHE_TTL_MS ||
      !parsed.data?.byCountry
    ) {
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

function writeCached(data: MacroRegimeDataset): void {
  try {
    if (typeof globalThis.localStorage === 'undefined') return;
    globalThis.localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), data }));
  } catch {
    // Ignore storage errors
  }
}

export function getInitialMacroRegimeDataset(): MacroRegimeDataset {
  return {
    byCountry: { ...SNAPSHOT_MACRO_BY_COUNTRY },
    oecdLive: false,
    oecdQnaLive: false,
    imfLive: false,
    imfQneaLive: false,
    imfSdrLive: false,
    eurostatLive: false,
    wbLive: false,
    updatedAt: new Date().toISOString(),
  };
}

export async function fetchMacroRegimeDataset(forceRefresh = false): Promise<MacroRegimeDataset> {
  if (!forceRefresh) {
    const cached = readCached();
    if (cached) return cached;
  }

  const [oecdOut, oecdQnaOut, imfOut, imfQneaOut, imfSdrOut, eurostatOut, wbCpiOut, wbGdpOut] =
    await Promise.allSettled([
      fetchOecdMonthlyCpi(),
      fetchOecdQuarterlyGdp(),
      fetchImfWeo(),
      fetchImfQuarterlyGdp(),
      fetchImfSdrPositions(),
      fetchEurostatQuarterlyGdp(),
      fetchWbIndicator(WB_CPI_YOY_URL),
      fetchWbIndicator(WB_GDP_YOY_URL),
    ]);

  const oecdCpi = oecdOut.status === 'fulfilled' ? oecdOut.value : null;
  const oecdQna = oecdQnaOut.status === 'fulfilled' ? oecdQnaOut.value : null;
  const imf = imfOut.status === 'fulfilled' ? imfOut.value : null;
  const imfQnea = imfQneaOut.status === 'fulfilled' ? imfQneaOut.value : null;
  const imfSdr = imfSdrOut.status === 'fulfilled' ? imfSdrOut.value : null;
  const eurostatQ = eurostatOut.status === 'fulfilled' ? eurostatOut.value : null;
  const wbCpi = wbCpiOut.status === 'fulfilled' ? wbCpiOut.value : null;
  const wbGdp = wbGdpOut.status === 'fulfilled' ? wbGdpOut.value : null;

  const oecdLive = Boolean(oecdCpi && oecdCpi.size > 0);
  const oecdQnaLive = Boolean(oecdQna && oecdQna.size > 0);
  const imfLive = Boolean(imf && (imf.cpi.size > 0 || imf.gdp.size > 0));
  const imfQneaLive = Boolean(imfQnea && imfQnea.size > 0);
  const imfSdrLive = Boolean(imfSdr && imfSdr.size > 0);
  const eurostatLive = Boolean(eurostatQ && eurostatQ.size > 0);
  const wbLive = Boolean((wbCpi && wbCpi.size > 0) || (wbGdp && wbGdp.size > 0));

  const merged: Record<string, CountryMacroData> = { ...SNAPSHOT_MACRO_BY_COUNTRY };
  const allCodes = new Set<string>([
    ...Object.keys(merged),
    ...(oecdCpi ? oecdCpi.keys() : []),
    ...(oecdQna ? oecdQna.keys() : []),
    ...(imf ? imf.cpi.keys() : []),
    ...(imf ? imf.gdp.keys() : []),
    ...(imf ? imf.debt.keys() : []),
    ...(imfQnea ? imfQnea.keys() : []),
    ...(imfSdr ? imfSdr.keys() : []),
    ...(eurostatQ ? eurostatQ.keys() : []),
    ...(wbCpi ? wbCpi.keys() : []),
    ...(wbGdp ? wbGdp.keys() : []),
  ]);

  const Q_PRIO: Record<'OCDE' | 'Eurostat' | 'FMI', number> = {
    OCDE: 3,
    Eurostat: 2,
    FMI: 1,
  };

  for (const cc of allCodes) {
    const fb = merged[cc];
    const oC = oecdCpi?.get(cc);
    const iC = imf?.cpi.get(cc);
    const wC = wbCpi?.get(cc);

    let inflationYoYPct = fb?.inflationYoYPct ?? null;
    let inflationPeriod = fb?.inflationPeriod ?? '';
    let inflationSource: CountryMacroData['inflationSource'] = fb?.inflationSource ?? 'FMI';

    if (oC && (!iC || oC.period.slice(0, 4) >= iC.period)) {
      inflationYoYPct = oC.val;
      inflationPeriod = oC.period;
      inflationSource = 'OCDE';
    } else if (iC) {
      inflationYoYPct = iC.val;
      inflationPeriod = iC.period;
      inflationSource = 'FMI';
    } else if (oC) {
      inflationYoYPct = oC.val;
      inflationPeriod = oC.period;
      inflationSource = 'OCDE';
    } else if (wC) {
      inflationYoYPct = wC.val;
      inflationPeriod = wC.period;
      inflationSource = 'BM';
    }

    const iG = imf?.gdp.get(cc);
    const wG = wbGdp?.get(cc);

    let gdpGrowthPct = fb?.gdpGrowthPct ?? null;
    let gdpPeriod = fb?.gdpPeriod ?? '';
    let gdpSource: CountryMacroData['gdpSource'] = fb?.gdpSource ?? 'FMI';

    if (iG) {
      gdpGrowthPct = iG.val;
      gdpPeriod = iG.period;
      gdpSource = 'FMI';
    } else if (wG) {
      gdpGrowthPct = wG.val;
      gdpPeriod = wG.period;
      gdpSource = 'BM';
    }

    // Pick freshest official quarterly GDP series across OECD QNA, Eurostat, IMF QNEA (tie-break: OCDE > Eurostat > FMI)
    const qCandidates: Array<{
      source: 'OCDE' | 'Eurostat' | 'FMI';
      pts: Array<{ period: string; value: number }>;
      latest: string;
    }> = [];
    const oQ = oecdQna?.get(cc);
    const eQ = eurostatQ?.get(cc);
    const iQ = imfQnea?.get(cc);
    if (oQ && oQ.length > 0) {
      qCandidates.push({ source: 'OCDE', pts: oQ, latest: oQ[oQ.length - 1].period });
    }
    if (eQ && eQ.length > 0) {
      qCandidates.push({ source: 'Eurostat', pts: eQ, latest: eQ[eQ.length - 1].period });
    }
    if (iQ && iQ.length > 0) {
      qCandidates.push({ source: 'FMI', pts: iQ, latest: iQ[iQ.length - 1].period });
    }

    let quarterlyGdp = fb?.quarterlyGdp;
    let quarterlyGdpSource = fb?.quarterlyGdpSource;
    if (qCandidates.length > 0) {
      qCandidates.sort((a, b) => {
        if (b.latest !== a.latest) return b.latest.localeCompare(a.latest);
        return Q_PRIO[b.source] - Q_PRIO[a.source];
      });
      quarterlyGdp = qCandidates[0].pts;
      quarterlyGdpSource = qCandidates[0].source;
    }

    const iD = imf?.debt.get(cc);
    const publicDebtPctGdp = iD ? iD.val : fb?.publicDebtPctGdp;
    const publicDebtPeriod = iD ? iD.period : fb?.publicDebtPeriod;

    const liveSdr = imfSdr?.get(cc);
    const sdrHoldingsBn = liveSdr ? liveSdr.holdingsBn : fb?.sdrHoldingsBn;
    const sdrAllocationBn = liveSdr ? liveSdr.allocationBn : fb?.sdrAllocationBn;
    const sdrRatioPct = liveSdr ? liveSdr.ratioPct : fb?.sdrRatioPct;
    const sdrPeriod = liveSdr ? liveSdr.period : fb?.sdrPeriod;

    merged[cc] = {
      inflationYoYPct,
      inflationPeriod,
      inflationSource,
      gdpGrowthPct,
      gdpPeriod,
      gdpSource,
      ...(quarterlyGdp && quarterlyGdp.length > 0
        ? { quarterlyGdp, quarterlyGdpSource: quarterlyGdpSource ?? 'OCDE' }
        : {}),
      ...(publicDebtPctGdp !== undefined && publicDebtPctGdp !== null
        ? { publicDebtPctGdp, publicDebtPeriod: publicDebtPeriod ?? '' }
        : {}),
      ...(sdrHoldingsBn !== undefined && sdrHoldingsBn !== null
        ? {
            sdrHoldingsBn,
            sdrAllocationBn: sdrAllocationBn ?? null,
            sdrRatioPct: sdrRatioPct ?? null,
            sdrPeriod: sdrPeriod ?? '',
          }
        : {}),
    };
  }

  const result: MacroRegimeDataset = {
    byCountry: merged,
    oecdLive,
    oecdQnaLive,
    imfLive,
    imfQneaLive,
    imfSdrLive,
    eurostatLive,
    wbLive,
    updatedAt: new Date().toISOString(),
  };

  if (oecdLive || oecdQnaLive || imfLive || imfQneaLive || imfSdrLive || eurostatLive || wbLive) {
    writeCached(result);
  }
  return result;
}
