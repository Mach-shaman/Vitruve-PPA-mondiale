import type { BtcMarketData, CurrencyPpaRecord } from '../types/ppa';
import {
  BTC_USD_HISTORY,
  EUR_PER_USD_HISTORY,
  GOLD_USD_PER_OZ,
  LIVRET_A_RATES_PCT,
  SNAPSHOT_CPI_BY_COUNTRY,
} from '../data/inflationHistory';

const CURRENT_YEAR = Math.max(2026, new Date().getFullYear());

const WB_BASE = import.meta.env.DEV ? '/api/wb' : 'https://api.worldbank.org';

const WB_CPI_URL =
  `${WB_BASE}/v2/country/all/indicator/FP.CPI.TOTL?format=json&date=1999:${CURRENT_YEAR}&per_page=12000`;

const CPI_CACHE_KEY = 'vitruve_wb_cpi_cache_v1';
const CPI_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const REQUEST_TIMEOUT_MS = 14_000;

export type CpiDatasetByCountry = Record<string, Record<number, number>>;

export interface CpiDatasetResult {
  byCountry: CpiDatasetByCountry;
  isLive: boolean;
  totalCountries: number;
}

export interface InflationTimelinePoint {
  year: number;
  cpi: number;
  /** Annual YoY inflation (%) vs previous year */
  yoyInflationPct: number;
  /** Cumulative price rise (%) since startYear */
  cumulativeInflationPct: number;
  /** Real purchasing power remaining (%) on 0% cash: negative = eroded */
  cashRealChangePct: number;
  /** Real purchasing power of initial savings left on 0% cash */
  cashRealValue: number;
  /** Amount eaten by inflation on 0% cash (positive number) */
  cashEatenAmount: number;
  /** Nominal amount needed in `year` to buy the same basket as `initialAmount` in `startYear` */
  neededEquivalentAmount: number;
  /** Livret A real purchasing power value (inflation-adjusted) */
  livretARealValue: number;
  /** Livret A real gain/loss (%) net of inflation */
  livretARealChangePct: number;
  /** Physical Gold real purchasing power value (inflation-adjusted) */
  goldRealValue: number;
  /** Physical Gold real gain/loss (%) net of inflation */
  goldRealChangePct: number;
}

export interface InflationAnalysisResult {
  countryCode: string;
  startYear: number;
  endYear: number;
  activeYear: number;
  points: InflationTimelinePoint[];
  activePoint: InflationTimelinePoint;
  /** BTC real comparison (uses max(startYear, 2013)) */
  btcStartYear: number;
  btcRealValue: number;
  btcRealChangePct: number;
  btcNominalMultiple: number;
  hasLiveSeries: boolean;
}

export interface CountryInflationSummary {
  record: CurrencyPpaRecord;
  startYear: number;
  endYear: number;
  cumulativeInflationPct: number;
  purchasingPowerLostPct: number; // negative e.g. -35.0
  realValueOfRefAmount: number;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

interface WorldBankCpiRow {
  countryiso3code?: string;
  date?: string;
  value?: number | null;
}

function readCachedCpi(): CpiDatasetResult | null {
  try {
    if (typeof globalThis.localStorage === 'undefined') return null;
    const raw = globalThis.localStorage.getItem(CPI_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: number; data?: CpiDatasetResult };
    if (
      typeof parsed.savedAt !== 'number' ||
      Date.now() - parsed.savedAt > CPI_CACHE_TTL_MS ||
      !parsed.data?.byCountry
    ) {
      return null;
    }
    return parsed.data;
  } catch {
    return null;
  }
}

function writeCachedCpi(data: CpiDatasetResult): void {
  try {
    if (typeof globalThis.localStorage === 'undefined') return;
    globalThis.localStorage.setItem(
      CPI_CACHE_KEY,
      JSON.stringify({ savedAt: Date.now(), data }),
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function getInitialCpiDataset(): CpiDatasetResult {
  return {
    byCountry: SNAPSHOT_CPI_BY_COUNTRY,
    isLive: false,
    totalCountries: Object.keys(SNAPSHOT_CPI_BY_COUNTRY).length,
  };
}

export async function fetchWorldBankCpiDataset(forceRefresh = false): Promise<CpiDatasetResult> {
  if (!forceRefresh) {
    const cached = readCachedCpi();
    if (cached) return cached;
  }

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(WB_CPI_URL, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`World Bank CPI HTTP ${res.status}`);
    }
    const payload = (await res.json()) as [unknown, WorldBankCpiRow[]?];
    const rows = Array.isArray(payload?.[1]) ? payload[1] : [];

    // Start from snapshot so major countries always have complete fallback coverage
    const merged: CpiDatasetByCountry = {};
    for (const [cc, map] of Object.entries(SNAPSHOT_CPI_BY_COUNTRY)) {
      merged[cc] = { ...map };
    }

    let liveCountries = 0;
    const seenLive = new Set<string>();
    for (const row of rows) {
      const code = row.countryiso3code?.trim().toUpperCase();
      const yr = Number(row.date);
      const val = row.value;
      if (
        !code ||
        code.length !== 3 ||
        !Number.isInteger(yr) ||
        yr < 1999 ||
        yr > CURRENT_YEAR + 1 ||
        typeof val !== 'number' ||
        !Number.isFinite(val) ||
        val <= 0
      ) {
        continue;
      }
      if (!merged[code]) merged[code] = {};
      merged[code][yr] = val;
      if (!seenLive.has(code)) {
        seenLive.add(code);
        liveCountries += 1;
      }
    }

    if (liveCountries === 0) {
      return getInitialCpiDataset();
    }

    const result: CpiDatasetResult = {
      byCountry: merged,
      isLive: true,
      totalCountries: Object.keys(merged).length,
    };
    writeCachedCpi(result);
    return result;
  } catch {
    return getInitialCpiDataset();
  } finally {
    globalThis.clearTimeout(timer);
  }
}

function getGoldPriceInCurrency(
  year: number,
  currencyCode: string,
  latestYear: number,
  liveGoldSpotUsd?: number,
  liveFxPerUsd?: number,
): number {
  if (year >= latestYear && liveGoldSpotUsd && liveGoldSpotUsd > 500) {
    return liveGoldSpotUsd * (currencyCode === 'USD' ? 1 : (liveFxPerUsd ?? 1));
  }
  const clampedYr = Math.min(2025, Math.max(1999, year));
  const usdPrice = GOLD_USD_PER_OZ[clampedYr] ?? GOLD_USD_PER_OZ[2025];
  if (currencyCode === 'EUR') {
    const eurPerUsd = EUR_PER_USD_HISTORY[clampedYr] ?? 0.885;
    return usdPrice * eurPerUsd;
  }
  return usdPrice;
}

function getBtcPriceInCurrency(
  year: number,
  currencyCode: string,
  liveBtc: BtcMarketData,
  liveFxPerUsd: number,
): number {
  if (year >= 2025) {
    return liveBtc.priceUsd * (currencyCode === 'USD' ? 1 : liveFxPerUsd);
  }
  const clampedYr = Math.min(2025, Math.max(2013, year));
  const usdPrice = BTC_USD_HISTORY[clampedYr] ?? BTC_USD_HISTORY[2025];
  if (currencyCode === 'EUR') {
    const eurPerUsd = EUR_PER_USD_HISTORY[clampedYr] ?? 0.885;
    return usdPrice * eurPerUsd;
  }
  return usdPrice;
}

/**
 * Computes full year-by-year inflation erosion and real savings comparisons
 * (Cash 0%, Livret A, Physical Gold, Bitcoin) from `startYear` to latest CPI year.
 */
export function computeInflationErosion(params: {
  record: CurrencyPpaRecord;
  cpiByCountry: CpiDatasetByCountry;
  initialAmount: number;
  startYear: number;
  playbackYear: number | null;
  btc: BtcMarketData;
  liveGoldSpotUsd?: number;
}): InflationAnalysisResult | null {
  const { record, cpiByCountry, initialAmount, startYear, playbackYear, btc, liveGoldSpotUsd } =
    params;
  const rawSeries = cpiByCountry[record.countryCode];
  if (!rawSeries) return null;

  const availableYears = Object.keys(rawSeries)
    .map(Number)
    .filter((y) => Number.isFinite(y) && rawSeries[y] > 0)
    .sort((a, b) => a - b);

  if (availableYears.length < 2) return null;

  // Resolve effective startYear (closest available >= startYear, else first available)
  const effectiveStart =
    availableYears.find((y) => y >= startYear) ?? availableYears[0];
  const endYear = availableYears[availableYears.length - 1];
  const years = availableYears.filter((y) => y >= effectiveStart);
  if (years.length < 2) return null;

  const startCpi = rawSeries[effectiveStart];
  const startGold = getGoldPriceInCurrency(effectiveStart, record.currencyCode, endYear);
  const safeAmount = Math.max(1, initialAmount);

  const points: InflationTimelinePoint[] = [];
  let livretANominal = safeAmount;

  for (let i = 0; i < years.length; i += 1) {
    const yr = years[i];
    const cpi = rawSeries[yr];
    const prevCpi = i > 0 ? rawSeries[years[i - 1]] : cpi;
    const yoyInflationPct = i > 0 && prevCpi > 0 ? round1(((cpi / prevCpi) - 1) * 100) : 0;

    if (i > 0) {
      // Compound Livret A rate for each elapsed calendar year
      const prevYr = years[i - 1];
      for (let y = prevYr + 1; y <= yr; y += 1) {
        const ratePct = LIVRET_A_RATES_PCT[y] ?? 2.16;
        livretANominal *= 1 + ratePct / 100;
      }
    }

    const priceFactor = cpi / startCpi; // > 1 when prices rose
    const cumulativeInflationPct = round1((priceFactor - 1) * 100);
    const cashRealRatio = startCpi / cpi; // < 1 when eroded
    const cashRealValue = round2(safeAmount * cashRealRatio);
    const cashRealChangePct = round1((cashRealRatio - 1) * 100);
    const cashEatenAmount = round2(Math.max(0, safeAmount - cashRealValue));
    const neededEquivalentAmount = round2(safeAmount * priceFactor);

    const livretARealValue = round2(livretANominal / priceFactor);
    const livretARealChangePct = round1(((livretARealValue / safeAmount) - 1) * 100);

    const curGold = getGoldPriceInCurrency(
      yr,
      record.currencyCode,
      endYear,
      liveGoldSpotUsd,
      record.liveFxPerUsd,
    );
    const goldNominal = startGold > 0 ? safeAmount * (curGold / startGold) : safeAmount;
    const goldRealValue = round2(goldNominal / priceFactor);
    const goldRealChangePct = round1(((goldRealValue / safeAmount) - 1) * 100);

    points.push({
      year: yr,
      cpi,
      yoyInflationPct,
      cumulativeInflationPct,
      cashRealChangePct,
      cashRealValue,
      cashEatenAmount,
      neededEquivalentAmount,
      livretARealValue,
      livretARealChangePct,
      goldRealValue,
      goldRealChangePct,
    });
  }

  const targetYr = playbackYear !== null ? playbackYear : endYear;
  const activePoint =
    points.find((p) => p.year === targetYr) ??
    points.reduce((best, p) =>
      Math.abs(p.year - targetYr) < Math.abs(best.year - targetYr) ? p : best,
    );

  // Bitcoin comparison (valid from 2013 onward)
  const btcStartYear = Math.max(effectiveStart, 2013);
  const btcStartCpi = rawSeries[btcStartYear] ?? startCpi;
  const btcEndCpi = activePoint.cpi;
  const btcPriceFactor = btcEndCpi / Math.max(btcStartCpi, 0.0001);
  const btcStartPrice = getBtcPriceInCurrency(
    btcStartYear,
    record.currencyCode,
    btc,
    record.liveFxPerUsd,
  );
  const btcActivePrice = getBtcPriceInCurrency(
    Math.max(activePoint.year, btcStartYear),
    record.currencyCode,
    btc,
    record.liveFxPerUsd,
  );
  const btcNominalMultiple =
    btcStartPrice > 0 ? btcActivePrice / btcStartPrice : 1;
  const btcRealValue = round2((safeAmount * btcNominalMultiple) / Math.max(btcPriceFactor, 0.01));
  const btcRealChangePct = round1(((btcRealValue / safeAmount) - 1) * 100);

  return {
    countryCode: record.countryCode,
    startYear: effectiveStart,
    endYear,
    activeYear: activePoint.year,
    points,
    activePoint,
    btcStartYear,
    btcRealValue,
    btcRealChangePct,
    btcNominalMultiple,
    hasLiveSeries: true,
  };
}

export function computeGlobalInflationRanking(
  records: CurrencyPpaRecord[],
  cpiByCountry: CpiDatasetByCountry,
  startYear: number,
  refAmount: number,
): CountryInflationSummary[] {
  const results: CountryInflationSummary[] = [];

  for (const record of records) {
    const series = cpiByCountry[record.countryCode];
    if (!series) continue;
    const yrs = Object.keys(series)
      .map(Number)
      .filter((y) => Number.isFinite(y) && series[y] > 0)
      .sort((a, b) => a - b);
    if (yrs.length < 2) continue;

    // Require series to start near requested startYear (within 3 years) so rankings are fair
    const sYr = yrs.find((y) => y >= startYear);
    if (sYr === undefined || sYr > startYear + 3) continue;
    const eYr = yrs[yrs.length - 1];
    if (eYr <= sYr) continue;

    const c0 = series[sYr];
    const c1 = series[eYr];
    if (!c0 || !c1 || c0 <= 0 || c1 <= 0) continue;

    const cumulativeInflationPct = round1(((c1 / c0) - 1) * 100);
    const purchasingPowerLostPct = round1(((c0 / c1) - 1) * 100);
    const realValueOfRefAmount = round2(refAmount * (c0 / c1));

    results.push({
      record,
      startYear: sYr,
      endYear: eYr,
      cumulativeInflationPct,
      purchasingPowerLostPct,
      realValueOfRefAmount,
    });
  }

  // Sort from least eroded (best preserved, e.g. Japan/Switzerland) to most eroded (Turkey/Egypt)
  results.sort((a, b) => b.purchasingPowerLostPct - a.purchasingPowerLostPct);
  return results;
}
