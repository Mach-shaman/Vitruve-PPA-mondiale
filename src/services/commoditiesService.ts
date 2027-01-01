import type { CommoditiesDataset, CommodityPeriodPreset, CommodityRecord } from '../types/ppa';
import {
  COMMODITY_CATALOG,
  SNAPSHOT_COMMODITIES,
  SNAPSHOT_GOLD_SPOT_USD,
  SNAPSHOT_IMF_PERIOD,
} from '../data/commoditiesSnapshot';

const CURRENT_YEAR = Math.max(2026, new Date().getFullYear());
const ALL_IMF_IDS = COMMODITY_CATALOG.filter((c) => c.category !== 'tech')
  .map((c) => c.id)
  .join('+');

const IMF_ANNUAL_URL =
  `https://api.imf.org/external/sdmx/2.1/data/PCPS/G001.${ALL_IMF_IDS}.INDEX+USD.A?startPeriod=1999`;
const IMF_MONTHLY_URL =
  `https://api.imf.org/external/sdmx/2.1/data/PCPS/G001.${ALL_IMF_IDS}.INDEX+USD.M?startPeriod=${CURRENT_YEAR - 2}-01`;
const BINANCE_GOLD_URL =
  'https://api.binance.com/api/v3/ticker/24hr?symbol=PAXGUSDT';

const CACHE_KEY = 'vitruve_imf_commodities_cache_v2';
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const REQUEST_TIMEOUT_MS = 14_000;

interface ParsedImfSeries {
  indicator: string;
  transformation: string;
  points: Array<{ period: string; value: number }>;
}

function round4(val: number): number {
  return Math.round(val * 10_000) / 10_000;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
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

function parseImfXml(xmlText: string): Map<string, ParsedImfSeries> {
  const map = new Map<string, ParsedImfSeries>();
  if (typeof globalThis.DOMParser === 'undefined') return map;

  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  const seriesNodes = doc.getElementsByTagName('Series');

  for (let i = 0; i < seriesNodes.length; i += 1) {
    const s = seriesNodes[i];
    const indicator = s.getAttribute('INDICATOR')?.trim() ?? '';
    const transformation = s.getAttribute('DATA_TRANSFORMATION')?.trim() ?? '';
    if (!indicator || !transformation) continue;

    const obsNodes = s.getElementsByTagName('Obs');
    const points: Array<{ period: string; value: number }> = [];
    for (let j = 0; j < obsNodes.length; j += 1) {
      const o = obsNodes[j];
      const period = o.getAttribute('TIME_PERIOD')?.trim() ?? '';
      const rawVal = o.getAttribute('OBS_VALUE')?.trim() ?? '';
      const num = Number.parseFloat(rawVal);
      if (period && Number.isFinite(num) && num > 0) {
        points.push({ period, value: num });
      }
    }

    if (points.length > 0) {
      points.sort((a, b) => a.period.localeCompare(b.period));
      map.set(`${indicator}:${transformation}`, { indicator, transformation, points });
    }
  }

  return map;
}

async function fetchLiveGoldSpot(): Promise<{ priceUsd: number; change24hPct: number }> {
  const res = await fetchWithTimeout(BINANCE_GOLD_URL, 'application/json');
  const data = (await res.json()) as { lastPrice?: string; priceChangePercent?: string };
  const price = Number(data?.lastPrice);
  const pct = Number(data?.priceChangePercent);
  if (!Number.isFinite(price) || price < 500) {
    throw new Error('Invalid PAXG Gold spot price');
  }
  return {
    priceUsd: round2(price),
    change24hPct: Number.isFinite(pct) ? round2(pct) : 0,
  };
}

function readCached(): CommoditiesDataset | null {
  try {
    if (typeof globalThis.localStorage === 'undefined') return null;
    const raw = globalThis.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; data?: CommoditiesDataset };
    if (
      typeof parsed.savedAt !== 'number' ||
      Date.now() - parsed.savedAt > CACHE_TTL_MS ||
      !parsed.data?.records?.length
    ) {
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

function writeCached(data: CommoditiesDataset): void {
  try {
    if (typeof globalThis.localStorage === 'undefined') return;
    globalThis.localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), data }));
  } catch {
    // Ignore storage errors
  }
}

export function getInitialCommoditiesDataset(): CommoditiesDataset {
  return {
    records: SNAPSHOT_COMMODITIES.map((r) => ({ ...r, yearlyUsd: { ...r.yearlyUsd } })),
    imfLive: false,
    goldSpotLive: false,
    goldSpotUsd: SNAPSHOT_GOLD_SPOT_USD,
    latestPeriod: SNAPSHOT_IMF_PERIOD,
    updatedAt: new Date().toISOString(),
  };
}

export async function fetchCommoditiesDataset(forceRefresh = false): Promise<CommoditiesDataset> {
  if (!forceRefresh) {
    const cached = readCached();
    if (cached) return cached;
  }

  const [annOut, monOut, goldOut] = await Promise.allSettled([
    fetchWithTimeout(IMF_ANNUAL_URL, 'application/xml,text/xml,*/*').then((r) => r.text()),
    fetchWithTimeout(IMF_MONTHLY_URL, 'application/xml,text/xml,*/*').then((r) => r.text()),
    fetchLiveGoldSpot(),
  ]);

  const annMap = annOut.status === 'fulfilled' ? parseImfXml(annOut.value) : null;
  const monMap = monOut.status === 'fulfilled' ? parseImfXml(monOut.value) : null;
  const goldSpot = goldOut.status === 'fulfilled' ? goldOut.value : null;

  const imfLive = Boolean((annMap && annMap.size > 0) || (monMap && monMap.size > 0));
  const goldSpotLive = goldSpot !== null;

  const snapshotById = new Map(SNAPSHOT_COMMODITIES.map((r) => [r.id, r]));
  let globalLatestPeriod = SNAPSHOT_IMF_PERIOD;

  const records: CommodityRecord[] = COMMODITY_CATALOG.map((meta) => {
    const fb = snapshotById.get(meta.id)!;
    const tr = meta.isIndex ? 'INDEX' : 'USD';
    const key = `${meta.id}:${tr}`;
    const annSeries = annMap?.get(key);
    const monSeries = monMap?.get(key);

    const yearlyUsd: Record<number, number> = { ...fb.yearlyUsd };
    if (annSeries) {
      for (const pt of annSeries.points) {
        const yr = Number(pt.period);
        if (Number.isInteger(yr) && yr >= 1999) {
          yearlyUsd[yr] = round4(pt.value * meta.unitScale);
        }
      }
    }

    let latestValueUsd = fb.latestValueUsd;
    let prevYearValueUsd = fb.prevYearValueUsd;
    let latestPeriod = fb.latestPeriod;

    if (monSeries && monSeries.points.length > 0) {
      const last = monSeries.points[monSeries.points.length - 1];
      latestValueUsd = round4(last.value * meta.unitScale);
      latestPeriod = last.period.replace('-M', '-');
      if (latestPeriod > globalLatestPeriod) globalLatestPeriod = latestPeriod;

      if (monSeries.points.length >= 13) {
        prevYearValueUsd = round4(
          monSeries.points[monSeries.points.length - 13].value * meta.unitScale,
        );
      }

      const lastYr = Number(latestPeriod.slice(0, 4));
      if (Number.isInteger(lastYr)) {
        const yrPts = monSeries.points.filter((p) => p.period.startsWith(String(lastYr)));
        if (yrPts.length > 0) {
          const avg = yrPts.reduce((acc, p) => acc + p.value, 0) / yrPts.length;
          yearlyUsd[lastYr] = round4(avg * meta.unitScale);
        }
      }
    }

    const isGold = meta.id === 'PGOLD';
    if (isGold && goldSpot) {
      latestValueUsd = goldSpot.priceUsd;
      yearlyUsd[CURRENT_YEAR] = goldSpot.priceUsd;
    }

    return {
      id: meta.id,
      nameFr: meta.nameFr,
      shortFr: meta.shortFr,
      category: meta.category,
      isIndex: meta.isIndex,
      unitLabelFr: meta.unitLabelFr,
      latestValueUsd,
      prevYearValueUsd,
      latestPeriod,
      isSpotLive: isGold && goldSpotLive,
      change24hPct: isGold && goldSpot ? goldSpot.change24hPct : fb.change24hPct,
      yearlyUsd,
      modelsNoteFr: meta.modelsNoteFr ?? fb.modelsNoteFr,
      sourceLabelFr: meta.sourceLabelFr ?? fb.sourceLabelFr,
    };
  });

  const result: CommoditiesDataset = {
    records,
    imfLive,
    goldSpotLive,
    goldSpotUsd: goldSpot?.priceUsd ?? SNAPSHOT_GOLD_SPOT_USD,
    latestPeriod: globalLatestPeriod,
    updatedAt: new Date().toISOString(),
  };

  if (imfLive || goldSpotLive) {
    writeCached(result);
  }
  return result;
}

/**
 * Computes percentage price change of a commodity over any period (1999..2026 or '1y')
 * and the equivalent buyer purchasing power loss (%) for someone holding fiat.
 */
export function computeCommodityChange(
  item: CommodityRecord,
  period: CommodityPeriodPreset,
): {
  startValueUsd: number;
  effectiveStartYear: number | '1y';
  priceChangePct: number;
  /** Purchasing power change (%) of fiat measured in this commodity (negative when commodity rose) */
  fiatPowerChangePct: number;
} {
  let startValueUsd = item.prevYearValueUsd;
  let effectiveStartYear: number | '1y' = '1y';
  if (period !== '1y') {
    const sortedYears = Object.keys(item.yearlyUsd)
      .map(Number)
      .sort((a, b) => a - b);
    if (item.yearlyUsd[period] !== undefined) {
      startValueUsd = item.yearlyUsd[period];
      effectiveStartYear = period;
    } else if (sortedYears.length > 0) {
      const clampedYr =
        period < sortedYears[0]
          ? sortedYears[0]
          : sortedYears[sortedYears.length - 1];
      effectiveStartYear = clampedYr;
      startValueUsd = item.yearlyUsd[clampedYr];
    } else {
      effectiveStartYear = period;
      startValueUsd = item.latestValueUsd;
    }
  }

  if (!startValueUsd || startValueUsd <= 0) {
    return {
      startValueUsd: item.latestValueUsd,
      effectiveStartYear,
      priceChangePct: 0,
      fiatPowerChangePct: 0,
    };
  }

  const priceChangePct = Math.round(((item.latestValueUsd / startValueUsd) - 1) * 1000) / 10;
  const fiatPowerChangePct = Math.round(((startValueUsd / item.latestValueUsd) - 1) * 1000) / 10;

  return { startValueUsd, effectiveStartYear, priceChangePct, fiatPowerChangePct };
}
