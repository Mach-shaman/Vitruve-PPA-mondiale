import type { BtcMarketData, CountryMacroData, CurrencyPpaRecord } from '../types/ppa';
import {
  BTC_USD_HISTORY,
  EUR_PER_USD_HISTORY,
  GOLD_USD_PER_OZ,
  LIVRET_A_RATES_PCT,
  SNAPSHOT_CPI_BY_COUNTRY,
  SNAPSHOT_FX_PER_USD_BY_CURRENCY,
} from '../data/inflationHistory';

const CURRENT_YEAR = Math.max(2026, new Date().getFullYear());
const WB_LATEST_ANNUAL = Math.min(2025, CURRENT_YEAR);

const USE_LOCAL_WB_PROXY =
  import.meta.env.DEV ||
  (typeof globalThis.location !== 'undefined' &&
    (globalThis.location.hostname === '127.0.0.1' ||
      globalThis.location.hostname === 'localhost' ||
      globalThis.location.hostname.endsWith('.workers.dev')));

const WB_BASE = USE_LOCAL_WB_PROXY ? '/api/wb' : 'https://api.worldbank.org';

// Scoped list of 48 key economies so World Bank v2 responds fast with HTTP 200 (never 500 on giant `all` payloads)
const WB_KEY_COUNTRIES = [
  'FRA', 'DEU', 'ITA', 'ESP', 'PRT', 'BEL', 'NLD', 'LUX', 'GRC', 'IRL', 'AUT',
  'USA', 'CHE', 'GBR', 'JPN', 'CAN', 'AUS', 'NZD', 'SWE', 'NOR', 'DNK', 'POL',
  'CZE', 'HUN', 'TUR', 'BRA', 'CHN', 'IND', 'VNM', 'THA', 'MYS', 'IDN', 'PHL',
  'MAR', 'EGY', 'SGP', 'KOR', 'MEX', 'ARG', 'CHL', 'COL', 'ZAF', 'ISR', 'RUS',
  'ARE', 'SAU', 'QAT', 'HKG',
].join(';');

const WB_CPI_URL =
  `${WB_BASE}/v2/country/${WB_KEY_COUNTRIES}/indicator/FP.CPI.TOTL?format=json&date=1999:${WB_LATEST_ANNUAL}&per_page=1500`;
const WB_FX_URL =
  `${WB_BASE}/v2/country/${WB_KEY_COUNTRIES}/indicator/PA.NUS.FCRF?format=json&date=1999:${WB_LATEST_ANNUAL}&per_page=1500`;

const CPI_CACHE_KEY = 'vitruve_wb_cpi_fx_cache_v3';
const CPI_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const REQUEST_TIMEOUT_MS = 14_000;

export type CpiDatasetByCountry = Record<string, Record<number, number>>;
export type FxHistoryByCountry = Record<string, Record<number, number>>;

export interface CpiDatasetResult {
  byCountry: CpiDatasetByCountry;
  fxByCountry: FxHistoryByCountry;
  isLive: boolean;
  fxIsLive: boolean;
  totalCountries: number;
}

export interface InflationTimelinePoint {
  year: number;
  label?: string;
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
    fxByCountry: {},
    isLive: false,
    fxIsLive: false,
    totalCountries: Object.keys(SNAPSHOT_CPI_BY_COUNTRY).length,
  };
}

async function fetchWorldBankIndicatorSeries(
  url: string,
  signal: AbortSignal,
): Promise<{ byCountry: Record<string, Record<number, number>>; liveCountries: number }> {
  const res = await fetch(url, {
    method: 'GET',
    signal,
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) {
    throw new Error(`World Bank HTTP ${res.status}`);
  }
  const payload = (await res.json()) as [unknown, WorldBankCpiRow[]?];
  const rows = Array.isArray(payload?.[1]) ? payload[1] : [];

  const parsed: Record<string, Record<number, number>> = {};
  const seen = new Set<string>();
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
    if (!parsed[code]) parsed[code] = {};
    parsed[code][yr] = val;
    seen.add(code);
  }
  return { byCountry: parsed, liveCountries: seen.size };
}

export async function fetchWorldBankCpiDataset(forceRefresh = false): Promise<CpiDatasetResult> {
  if (!forceRefresh) {
    const cached = readCachedCpi();
    if (cached && cached.fxByCountry) return cached;
  }

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const [cpiRes, fxRes] = await Promise.allSettled([
      fetchWorldBankIndicatorSeries(WB_CPI_URL, controller.signal),
      fetchWorldBankIndicatorSeries(WB_FX_URL, controller.signal),
    ]);

    // Start CPI from embedded snapshot so major economies always have full coverage
    const mergedCpi: CpiDatasetByCountry = {};
    for (const [cc, map] of Object.entries(SNAPSHOT_CPI_BY_COUNTRY)) {
      mergedCpi[cc] = { ...map };
    }

    let cpiLive = false;
    if (cpiRes.status === 'fulfilled' && cpiRes.value.liveCountries > 0) {
      cpiLive = true;
      for (const [cc, map] of Object.entries(cpiRes.value.byCountry)) {
        if (!mergedCpi[cc]) mergedCpi[cc] = {};
        Object.assign(mergedCpi[cc], map);
      }
    }

    let fxByCountry: FxHistoryByCountry = {};
    let fxIsLive = false;
    if (fxRes.status === 'fulfilled' && fxRes.value.liveCountries > 0) {
      fxByCountry = fxRes.value.byCountry;
      fxIsLive = true;
    }

    const result: CpiDatasetResult = {
      byCountry: mergedCpi,
      fxByCountry,
      isLive: cpiLive,
      fxIsLive,
      totalCountries: Object.keys(mergedCpi).length,
    };
    if (cpiLive || fxIsLive) {
      writeCachedCpi(result);
    }
    return result;
  } catch {
    return getInitialCpiDataset();
  } finally {
    globalThis.clearTimeout(timer);
  }
}

function lookupNearestYear(series: Record<number, number> | undefined, year: number): number | null {
  if (!series) return null;
  if (typeof series[year] === 'number' && series[year] > 0) return series[year];
  const yrs = Object.keys(series)
    .map(Number)
    .filter((y) => Number.isFinite(y) && series[y] > 0)
    .sort((a, b) => a - b);
  if (yrs.length === 0) return null;
  if (year <= yrs[0]) return series[yrs[0]];
  if (year >= yrs[yrs.length - 1]) return series[yrs[yrs.length - 1]];
  // Linear interpolation between bracketing years if a single year is missing
  let prevYr = yrs[0];
  let nextYr = yrs[yrs.length - 1];
  for (const y of yrs) {
    if (y < year) prevYr = y;
    if (y > year) {
      nextYr = y;
      break;
    }
  }
  const span = nextYr - prevYr;
  if (span <= 0) return series[prevYr];
  const t = (year - prevYr) / span;
  return series[prevYr] + (series[nextYr] - series[prevYr]) * t;
}

/**
 * Resolves the historical annual market exchange rate (local currency units per 1 USD)
 * for any country/currency from 1999 to `latestYear`:
 * 1. Live spot FX for current year (`>= latestYear`)
 * 2. Official USD (= 1) and EUR/USD ECB series for all Eurozone countries
 * 3. Live World Bank `PA.NUS.FCRF` country series (covers ~200 countries)
 * 4. Embedded verified snapshot for 35+ major currencies
 * 5. OECD/WB recent history (`record.history`), else live FX fallback
 */
export function getHistoricalFxPerUsd(
  year: number,
  record: CurrencyPpaRecord,
  fxByCountry?: FxHistoryByCountry,
  latestYear = CURRENT_YEAR,
): number {
  if (record.currencyCode === 'USD') return 1;
  if (year >= latestYear) return record.liveFxPerUsd;

  if (record.currencyCode === 'EUR') {
    return lookupNearestYear(EUR_PER_USD_HISTORY, year) ?? record.liveFxPerUsd;
  }

  // Prefer live World Bank PA.NUS.FCRF for this country if available & sane
  const wbSeries = fxByCountry?.[record.countryCode];
  if (wbSeries) {
    const wbVal = lookupNearestYear(wbSeries, year);
    const wbLatest = lookupNearestYear(wbSeries, 2024) ?? lookupNearestYear(wbSeries, 2023);
    // Sanity guard against rare currency redenomination scale mismatch vs liveFxPerUsd
    if (
      wbVal &&
      wbVal > 0 &&
      (!wbLatest || (wbLatest / Math.max(record.liveFxPerUsd, 1e-6) > 0.05 && wbLatest / Math.max(record.liveFxPerUsd, 1e-6) < 20))
    ) {
      return wbVal;
    }
  }

  // Verified embedded currency snapshot (covers 35+ major currencies)
  const snapSeries = SNAPSHOT_FX_PER_USD_BY_CURRENCY[record.currencyCode];
  if (snapSeries) {
    const snapVal = lookupNearestYear(snapSeries, year);
    if (snapVal && snapVal > 0) return snapVal;
  }

  // Recent OECD / World Bank FX history from the record itself (2021-2025)
  if (record.history && record.history.length > 0) {
    const histMap: Record<number, number> = {};
    for (const pt of record.history) {
      const y = Number(pt.year);
      if (Number.isInteger(y) && pt.fx > 0) histMap[y] = pt.fx;
    }
    const histVal = lookupNearestYear(histMap, year);
    if (histVal && histVal > 0) return histVal;
  }

  return record.liveFxPerUsd;
}

export function hasHistoricalFxCoverage(
  record: CurrencyPpaRecord,
  fxByCountry?: FxHistoryByCountry,
): boolean {
  if (record.currencyCode === 'USD' || record.currencyCode === 'EUR') return true;
  if (SNAPSHOT_FX_PER_USD_BY_CURRENCY[record.currencyCode]) return true;
  const wb = fxByCountry?.[record.countryCode];
  return Boolean(wb && Object.keys(wb).length >= 5);
}

function getGoldPriceInCurrency(
  year: number,
  record: CurrencyPpaRecord,
  latestYear: number,
  fxByCountry?: FxHistoryByCountry,
  liveGoldSpotUsd?: number,
): number {
  const fx = getHistoricalFxPerUsd(year, record, fxByCountry, latestYear);
  if (year >= latestYear && liveGoldSpotUsd && liveGoldSpotUsd > 500) {
    return liveGoldSpotUsd * fx;
  }
  const clampedYr = Math.min(2025, Math.max(1999, year));
  const usdPrice = GOLD_USD_PER_OZ[clampedYr] ?? GOLD_USD_PER_OZ[2025];
  return usdPrice * fx;
}

function getBtcPriceInCurrency(
  year: number,
  record: CurrencyPpaRecord,
  liveBtc: BtcMarketData,
  fxByCountry?: FxHistoryByCountry,
): number {
  const fx = getHistoricalFxPerUsd(year, record, fxByCountry, CURRENT_YEAR);
  if (year >= CURRENT_YEAR) {
    return liveBtc.priceUsd * fx;
  }
  const clampedYr = Math.min(2025, Math.max(2013, year));
  const usdPrice = BTC_USD_HISTORY[clampedYr] ?? BTC_USD_HISTORY[2025];
  return usdPrice * fx;
}

/**
 * Extends a country's annual CPI series up to CURRENT_YEAR (2026) using official
 * macro YoY inflation (OECD/IMF/WB) when annual World Bank FP.CPI.TOTL stops at 2025.
 */
function buildExtendedCpiSeries(
  rawSeries: Record<number, number>,
  inflationYoYPct?: number | null,
): Record<number, number> {
  const extended: Record<number, number> = { ...rawSeries };
  const yrs = Object.keys(extended)
    .map(Number)
    .filter((y) => Number.isFinite(y) && extended[y] > 0)
    .sort((a, b) => a - b);
  if (yrs.length === 0) return extended;

  const lastYr = yrs[yrs.length - 1];
  if (lastYr < CURRENT_YEAR) {
    let annualRate: number;
    if (typeof inflationYoYPct === 'number' && Number.isFinite(inflationYoYPct)) {
      annualRate = Math.max(-20, Math.min(200, inflationYoYPct)) / 100;
    } else if (yrs.length >= 2) {
      const prevVal = extended[yrs[yrs.length - 2]];
      const lastVal = extended[lastYr];
      annualRate = prevVal > 0 ? Math.max(-0.1, Math.min(1.0, lastVal / prevVal - 1)) : 0.02;
    } else {
      annualRate = 0.02;
    }
    let val = extended[lastYr];
    for (let y = lastYr + 1; y <= CURRENT_YEAR; y += 1) {
      val = round2(val * (1 + annualRate));
      extended[y] = val;
    }
  }
  return extended;
}

/**
 * Computes full year-by-year inflation erosion and real savings comparisons
 * (Cash 0%, Livret A, Physical Gold, Bitcoin) from `startYear` to latest CPI year (2026).
 */
export function computeInflationErosion(params: {
  record: CurrencyPpaRecord;
  cpiByCountry: CpiDatasetByCountry;
  fxByCountry?: FxHistoryByCountry;
  macroByCountry?: Record<string, CountryMacroData>;
  initialAmount: number;
  startYear: number;
  playbackYear: number | null;
  btc: BtcMarketData;
  liveGoldSpotUsd?: number;
}): InflationAnalysisResult | null {
  const {
    record,
    cpiByCountry,
    fxByCountry,
    macroByCountry,
    initialAmount,
    startYear,
    playbackYear,
    btc,
    liveGoldSpotUsd,
  } = params;
  const rawSeries = cpiByCountry[record.countryCode];
  if (!rawSeries) return null;

  const inflationYoYPct = macroByCountry?.[record.countryCode]?.inflationYoYPct ?? null;
  const series = buildExtendedCpiSeries(rawSeries, inflationYoYPct);

  const availableYears = Object.keys(series)
    .map(Number)
    .filter((y) => Number.isFinite(y) && series[y] > 0)
    .sort((a, b) => a - b);

  if (availableYears.length < 2) return null;

  const endYear = availableYears[availableYears.length - 1];
  const clampedStart = Math.min(endYear, Math.max(availableYears[0], Math.round(startYear)));
  const effectiveStart =
    availableYears.find((y) => y >= clampedStart) ?? availableYears[0];
  const safeAmount = Math.max(1, initialAmount);

  // Special YTD window when user picks the latest year (e.g. 2026 -> Live)
  if (effectiveStart >= endYear) {
    const prevYr = availableYears[availableYears.length - 2];
    const prevCpi = series[prevYr];
    const endCpi = series[endYear];
    const startCpi = prevCpi > 0 && endCpi > 0 ? Math.sqrt(prevCpi * endCpi) : endCpi;
    const priceFactor = startCpi > 0 ? endCpi / startCpi : 1;
    const ytdRate = round1((priceFactor - 1) * 100);
    const cashRealRatio = endCpi > 0 ? startCpi / endCpi : 1;
    const cashRealValue = round2(safeAmount * cashRealRatio);
    const cashRealChangePct = round1((cashRealRatio - 1) * 100);
    const cashEatenAmount = round2(Math.max(0, safeAmount - cashRealValue));
    const neededEquivalentAmount = round2(safeAmount * priceFactor);

    const livretRate = (LIVRET_A_RATES_PCT[endYear] ?? 1.70) / 2;
    const livretANominal = safeAmount * (1 + livretRate / 100);
    const livretARealValue = round2(livretANominal / priceFactor);
    const livretARealChangePct = round1((livretARealValue / safeAmount - 1) * 100);

    const prevGold = getGoldPriceInCurrency(prevYr, record, endYear, fxByCountry, liveGoldSpotUsd);
    const curGold = getGoldPriceInCurrency(endYear, record, endYear, fxByCountry, liveGoldSpotUsd);
    const startGold = (prevGold + curGold) / 2;
    const goldNominal = startGold > 0 ? safeAmount * (curGold / startGold) : safeAmount;
    const goldRealValue = round2(goldNominal / priceFactor);
    const goldRealChangePct = round1((goldRealValue / safeAmount - 1) * 100);

    const points: InflationTimelinePoint[] = [
      {
        year: endYear,
        label: String(endYear),
        cpi: startCpi,
        yoyInflationPct: 0,
        cumulativeInflationPct: 0,
        cashRealChangePct: 0,
        cashRealValue: safeAmount,
        cashEatenAmount: 0,
        neededEquivalentAmount: safeAmount,
        livretARealValue: safeAmount,
        livretARealChangePct: 0,
        goldRealValue: safeAmount,
        goldRealChangePct: 0,
      },
      {
        year: endYear,
        label: 'Live',
        cpi: endCpi,
        yoyInflationPct: ytdRate,
        cumulativeInflationPct: ytdRate,
        cashRealChangePct,
        cashRealValue,
        cashEatenAmount,
        neededEquivalentAmount,
        livretARealValue,
        livretARealChangePct,
        goldRealValue,
        goldRealChangePct,
      },
    ];

    const prevBtc = getBtcPriceInCurrency(prevYr, record, btc, fxByCountry);
    const curBtc = getBtcPriceInCurrency(endYear, record, btc, fxByCountry);
    const startBtc = (prevBtc + curBtc) / 2;
    const btcNominalMultiple = startBtc > 0 ? curBtc / startBtc : 1;
    const btcRealValue = round2((safeAmount * btcNominalMultiple) / Math.max(priceFactor, 0.01));
    const btcRealChangePct = round1((btcRealValue / safeAmount - 1) * 100);

    return {
      countryCode: record.countryCode,
      startYear: endYear,
      endYear,
      activeYear: endYear,
      points,
      activePoint: points[1],
      btcStartYear: endYear,
      btcRealValue,
      btcRealChangePct,
      btcNominalMultiple,
      hasLiveSeries: true,
    };
  }

  const years = availableYears.filter((y) => y >= effectiveStart);
  if (years.length < 2) return null;

  const startCpi = series[effectiveStart];
  const startGold = getGoldPriceInCurrency(
    effectiveStart,
    record,
    endYear,
    fxByCountry,
    liveGoldSpotUsd,
  );

  const points: InflationTimelinePoint[] = [];
  let livretANominal = safeAmount;

  for (let i = 0; i < years.length; i += 1) {
    const yr = years[i];
    const cpi = series[yr];
    const prevCpi = i > 0 ? series[years[i - 1]] : cpi;
    const yoyInflationPct = i > 0 && prevCpi > 0 ? round1(((cpi / prevCpi) - 1) * 100) : 0;

    if (i > 0) {
      // Compound Livret A rate for each elapsed calendar year
      const prevYr = years[i - 1];
      for (let y = prevYr + 1; y <= yr; y += 1) {
        const ratePct = LIVRET_A_RATES_PCT[y] ?? 1.70;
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
      record,
      endYear,
      fxByCountry,
      liveGoldSpotUsd,
    );
    const goldNominal = startGold > 0 ? safeAmount * (curGold / startGold) : safeAmount;
    const goldRealValue = round2(goldNominal / priceFactor);
    const goldRealChangePct = round1(((goldRealValue / safeAmount) - 1) * 100);

    points.push({
      year: yr,
      label: String(yr),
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
    points.reduce(
      (best, p) => (Math.abs(p.year - targetYr) < Math.abs(best.year - targetYr) ? p : best),
      points[0],
    );

  // Bitcoin comparison (valid from 2013 onward)
  const btcStartYear = Math.max(effectiveStart, 2013);
  const btcStartCpi = series[btcStartYear] ?? startCpi;
  const btcEndCpi = activePoint.cpi;
  const btcPriceFactor = btcEndCpi / Math.max(btcStartCpi, 0.0001);
  const btcStartPrice = getBtcPriceInCurrency(
    btcStartYear,
    record,
    btc,
    fxByCountry,
  );
  const btcActivePrice = getBtcPriceInCurrency(
    Math.max(activePoint.year, btcStartYear),
    record,
    btc,
    fxByCountry,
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
  macroByCountry?: Record<string, CountryMacroData>,
): CountryInflationSummary[] {
  const results: CountryInflationSummary[] = [];

  for (const record of records) {
    const rawSeries = cpiByCountry[record.countryCode];
    if (!rawSeries) continue;
    const series = buildExtendedCpiSeries(
      rawSeries,
      macroByCountry?.[record.countryCode]?.inflationYoYPct ?? null,
    );
    const yrs = Object.keys(series)
      .map(Number)
      .filter((y) => Number.isFinite(y) && series[y] > 0)
      .sort((a, b) => a - b);
    if (yrs.length < 2) continue;

    const eYr = yrs[yrs.length - 1];
    let sYr = yrs.find((y) => y >= startYear);
    if (sYr === undefined || sYr > startYear + 3) continue;

    let c0 = series[sYr];
    const c1 = series[eYr];
    if (eYr <= sYr) {
      // YTD window for current year (e.g. 2026 -> Live)
      const prevYr = yrs[yrs.length - 2];
      const prevCpi = series[prevYr];
      if (!prevCpi || prevCpi <= 0 || !c1 || c1 <= 0) continue;
      c0 = Math.sqrt(prevCpi * c1);
      sYr = eYr;
    }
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
