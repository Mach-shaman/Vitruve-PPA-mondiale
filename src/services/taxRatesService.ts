import type { CountryCbdcInfo, CountryTaxInfo } from '../types/ppa';
import { GLOBAL_TAX_BY_COUNTRY } from '../data/globalTaxData';
import { CBDC_BY_COUNTRY } from '../data/cbdcData';
import { parseCsv } from './oecdPpaService';

const CURRENT_YEAR = Math.max(2026, new Date().getFullYear());
const CACHE_KEY = 'vitruve_live_tax_cbdc_v2';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const TIMEOUT_MS = 12_000;

const OECD_PIT_URL =
  `https://sdmx.oecd.org/public/rest/data/OECD.CTP.TPS,DSD_TAX_PIT@DF_PIT_TOP_EARN_THRESH/?startPeriod=${CURRENT_YEAR - 2}&format=csvfilewithlabels`;

export interface LiveTaxCbdcDataset {
  taxByCountry: Record<string, CountryTaxInfo>;
  cbdcByCountry: Record<string, CountryCbdcInfo>;
  taxFoundationLive: boolean;
  taxFoundationYear: string;
  oecdPitLive: boolean;
  oecdPitYear: string;
  updatedAt: string;
}

export function getInitialLiveTaxCbdcDataset(): LiveTaxCbdcDataset {
  return {
    taxByCountry: { ...GLOBAL_TAX_BY_COUNTRY },
    cbdcByCountry: { ...CBDC_BY_COUNTRY },
    taxFoundationLive: false,
    taxFoundationYear: '2026',
    oecdPitLive: false,
    oecdPitYear: '2025',
    updatedAt: new Date().toISOString(),
  };
}

async function fetchTextTimeout(url: string, accept: string): Promise<string> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: accept } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    globalThis.clearTimeout(timer);
  }
}

async function fetchTaxFoundationCit(): Promise<{
  rates: Map<string, number>;
  year: string;
}> {
  // Try current year first, then fallback to previous year so Jan 1 transitions never fail
  for (const yr of [CURRENT_YEAR, CURRENT_YEAR - 1]) {
    const url = `https://raw.githubusercontent.com/TaxFoundation/worldwide-corporate-tax-rates/master/final_data/final_data_${yr}.csv`;
    try {
      const txt = await fetchTextTimeout(url, 'text/csv,text/plain,*/*');
      const rows = parseCsv(txt);
      if (rows.length < 10) continue;
      const headers = rows[0].map((h) => h.trim().toLowerCase());
      const iIso = headers.indexOf('iso_3');
      const iRate = headers.indexOf('rate');
      if (iIso === -1 || iRate === -1) continue;

      const rates = new Map<string, number>();
      for (let i = 1; i < rows.length; i += 1) {
        const cc = rows[i][iIso]?.trim().toUpperCase();
        const raw = rows[i][iRate]?.trim();
        const val = Number.parseFloat(raw ?? '');
        if (cc && cc.length === 3 && Number.isFinite(val) && val >= 0 && val <= 60) {
          rates.set(cc, Math.round(val * 10) / 10);
        }
      }
      if (rates.size > 50) {
        return { rates, year: String(yr) };
      }
    } catch {
      // Try next year fallback
    }
  }
  throw new Error('Tax Foundation CSV unavailable');
}

async function fetchOecdTopPit(): Promise<{
  rates: Map<string, number>;
  year: string;
}> {
  const txt = await fetchTextTimeout(OECD_PIT_URL, 'text/csv,text/plain,*/*');
  const rows = parseCsv(txt);
  const byCountry = new Map<string, { year: string; rate: number }>();
  if (rows.length < 2) throw new Error('OECD PIT empty');

  const headers = rows[0].map((h) => h.trim().toUpperCase());
  const iArea = headers.indexOf('REF_AREA');
  const iMeas = headers.indexOf('MEASURE');
  const iTp = headers.indexOf('TIME_PERIOD');
  const iVal = headers.indexOf('OBS_VALUE');
  if (iArea === -1 || iMeas === -1 || iTp === -1 || iVal === -1) {
    throw new Error('OECD PIT columns missing');
  }

  let latestYear = '';
  for (let i = 1; i < rows.length; i += 1) {
    const r = rows[i];
    if (r[iMeas]?.trim().toUpperCase() !== 'TS_PIT') continue;
    const cc = r[iArea]?.trim().toUpperCase();
    const yr = r[iTp]?.trim();
    const val = Number.parseFloat(r[iVal]?.trim() ?? '');
    if (!cc || cc.length !== 3 || !yr || !Number.isFinite(val)) continue;
    const prev = byCountry.get(cc);
    if (!prev || yr > prev.year) {
      byCountry.set(cc, { year: yr, rate: Math.round(val * 10) / 10 });
      if (yr > latestYear) latestYear = yr;
    }
  }

  if (byCountry.size === 0) throw new Error('OECD PIT zero rows');
  const rates = new Map<string, number>();
  for (const [cc, entry] of byCountry.entries()) {
    rates.set(cc, entry.rate);
  }
  return { rates, year: latestYear || String(CURRENT_YEAR - 1) };
}

function readCached(): LiveTaxCbdcDataset | null {
  try {
    const raw = globalThis.localStorage?.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; data?: LiveTaxCbdcDataset };
    if (
      typeof parsed.savedAt !== 'number' ||
      Date.now() - parsed.savedAt > CACHE_TTL_MS ||
      !parsed.data?.taxByCountry
    ) {
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

function writeCached(data: LiveTaxCbdcDataset): void {
  try {
    globalThis.localStorage?.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), data }));
  } catch {
    // Ignore storage errors
  }
}

export async function fetchLiveTaxCbdcDataset(
  forceRefresh = false,
): Promise<LiveTaxCbdcDataset> {
  if (!forceRefresh) {
    const cached = readCached();
    if (cached) return cached;
  }

  const [tfOut, oecdOut] = await Promise.allSettled([
    fetchTaxFoundationCit(),
    fetchOecdTopPit(),
  ]);

  const tf = tfOut.status === 'fulfilled' ? tfOut.value : null;
  const oecd = oecdOut.status === 'fulfilled' ? oecdOut.value : null;

  const mergedTax: Record<string, CountryTaxInfo> = {};
  for (const [cc, base] of Object.entries(GLOBAL_TAX_BY_COUNTRY)) {
    const liveCit = tf?.rates.get(cc);
    const livePit = oecd?.rates.get(cc);
    mergedTax[cc] = {
      ...base,
      ...(liveCit !== undefined ? { citPct: liveCit } : {}),
      // Only refresh PIT from OECD when the country actually has a personal income tax (>0)
      ...(livePit !== undefined && base.pitTopPct > 0 ? { pitTopPct: livePit } : {}),
    };
  }

  const result: LiveTaxCbdcDataset = {
    taxByCountry: mergedTax,
    cbdcByCountry: { ...CBDC_BY_COUNTRY },
    taxFoundationLive: Boolean(tf && tf.rates.size > 0),
    taxFoundationYear: tf?.year ?? '2026',
    oecdPitLive: Boolean(oecd && oecd.rates.size > 0),
    oecdPitYear: oecd?.year ?? '2025',
    updatedAt: new Date().toISOString(),
  };

  if (result.taxFoundationLive || result.oecdPitLive) {
    writeCached(result);
  }
  return result;
}
