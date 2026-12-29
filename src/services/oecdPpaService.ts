import type {
  BtcMarketData,
  CurrencyPpaRecord,
  DataSourceMetadata,
  HistoricalPoint,
  PpaDataset,
} from '../types/ppa';
import {
  CURRENCY_CATALOG,
  OECD_SNAPSHOT_RECORDS,
  SNAPSHOT_ANNUAL_YEAR,
  SNAPSHOT_FX_UPDATED,
  SNAPSHOT_MONTHLY_PERIOD,
  SNAPSHOT_WB_YEAR,
} from '../data/oecdFallback';

const CURRENT_YEAR = Math.max(2026, new Date().getFullYear());

const OECD_MONTHLY_CPL_URL =
  'https://sdmx.oecd.org/public/rest/data/OECD.SDD.TPS,DSD_PPP_M@DF_PP_CPL_M/.M.CPL.IX.USD.USA?startPeriod=2025-10&format=csvfilewithlabels';

const OECD_ANNUAL_TABLE4_URL =
  'https://sdmx.oecd.org/public/rest/data/OECD.SDD.NAD,DSD_NAMAIN10@DF_TABLE4,2.0/A..S1.S1.PPP_P31S14+PPP_B1GQ+EXC_A......N.T001?startPeriod=2021&format=csvfilewithlabels';

const USE_LOCAL_WB_PROXY =
  import.meta.env.DEV ||
  (typeof globalThis.location !== 'undefined' &&
    (globalThis.location.hostname === '127.0.0.1' ||
      globalThis.location.hostname === 'localhost' ||
      globalThis.location.hostname.endsWith('.workers.dev')));

const WB_BASE = USE_LOCAL_WB_PROXY ? '/api/wb' : 'https://api.worldbank.org';

const WB_PPP_URL =
  `${WB_BASE}/v2/country/all/indicator/PA.NUS.PRVT.PP?format=json&date=2021:${CURRENT_YEAR}&per_page=2500`;

const WB_FX_URL =
  `${WB_BASE}/v2/country/all/indicator/PA.NUS.FCRF?format=json&date=2021:${CURRENT_YEAR}&per_page=2500`;

const LIVE_FX_API_URL = 'https://open.er-api.com/v6/latest/USD';
const BINANCE_BTC_URL = 'https://api.binance.com/api/v3/ticker/24hr?symbol=BTCUSDT';
const COINBASE_BTC_URL = 'https://api.coinbase.com/v2/prices/BTC-USD/spot';

const BTC_YEARLY_AVG_USD: Record<string, number> = {
  '2021': 47_400,
  '2022': 28_200,
  '2023': 28_850,
  '2024': 65_800,
  '2025': 58_400,
};

const SNAPSHOT_BTC_USD = 45_418;

const REQUEST_TIMEOUT_MS = 14_000;
const CACHE_STORAGE_KEY = 'vitruve_oecd_ppa_cache_v6';
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes

interface MonthlyCplObservation {
  period: string;
  value: number;
}

interface ParsedMonthlyCplResult {
  byCountry: Map<string, MonthlyCplObservation>;
  latestPeriod: string;
}

interface AnnualRawBucket {
  pppHousehold?: number;
  pppGdp?: number;
  fx?: number;
}

interface ParsedAnnualTable4Result {
  historyByCountry: Map<string, HistoricalPoint[]>;
  latestYear: string;
}

interface WorldBankObservation {
  countryiso3code?: string;
  date?: string;
  value?: number | null;
}

interface ParsedWorldBankResult {
  pppByCountry: Map<string, Map<string, number>>;
  fxByCountry: Map<string, Map<string, number>>;
  latestYear: string;
}

interface LiveFxApiResponse {
  result: string;
  time_last_update_utc?: string;
  rates?: Record<string, number>;
}

interface ParsedFxResult {
  rates: Record<string, number>;
  updatedAt: string;
}

interface CachedDatasetEnvelope {
  savedAt: number;
  dataset: PpaDataset;
}

const SNAPSHOT_BY_COUNTRY = new Map<string, CurrencyPpaRecord>(
  OECD_SNAPSHOT_RECORDS.map((record) => [record.countryCode, record]),
);

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function cloneRecord(record: CurrencyPpaRecord): CurrencyPpaRecord {
  return {
    ...record,
    history: record.history.map((pt) => ({ ...pt })),
  };
}

/**
 * RFC-4180 compliant CSV parser.
 * Handles UTF-8 BOM, quoted fields containing commas or newlines, and escaped double quotes ("").
 */
export function parseCsv(rawText: string): string[][] {
  const text = rawText.charCodeAt(0) === 0xfeff ? rawText.slice(1) : rawText;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < text.length && text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (i + 1 < text.length && text[i + 1] === '\n') {
        i += 1;
      }
      row.push(field);
      field = '';
      if (row.length > 1 || row[0] !== '') {
        rows.push(row);
      }
      row = [];
    } else if (ch === '\n') {
      row.push(field);
      field = '';
      if (row.length > 1 || row[0] !== '') {
        rows.push(row);
      }
      row = [];
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.length > 1 || row[0] !== '') {
      rows.push(row);
    }
  }

  return rows;
}

async function fetchWithTimeout(url: string, acceptHeader?: string): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => {
    controller.abort();
  }, REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: acceptHeader ? { Accept: acceptHeader } : undefined,
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} (${response.statusText})`);
    }
    return response;
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}

function findColumnIndex(headers: string[], candidates: readonly string[]): number {
  const normalized = headers.map((h) => h.trim().toUpperCase());
  for (const name of candidates) {
    const idx = normalized.indexOf(name.toUpperCase());
    if (idx !== -1) {
      return idx;
    }
  }
  return -1;
}

async function fetchOecdMonthlyCpl(): Promise<ParsedMonthlyCplResult> {
  const response = await fetchWithTimeout(OECD_MONTHLY_CPL_URL, 'text/csv,text/plain,*/*');
  const csvText = await response.text();
  const rows = parseCsv(csvText);

  if (rows.length < 2) {
    throw new Error('OECD Monthly CPL CSV response is empty');
  }

  const headers = rows[0];
  const refAreaIdx = findColumnIndex(headers, ['REF_AREA']);
  const timePeriodIdx = findColumnIndex(headers, ['TIME_PERIOD']);
  const obsValueIdx = findColumnIndex(headers, ['OBS_VALUE']);

  if (refAreaIdx === -1 || timePeriodIdx === -1 || obsValueIdx === -1) {
    throw new Error('OECD Monthly CPL CSV is missing expected SDMX columns');
  }

  const byCountry = new Map<string, MonthlyCplObservation>();
  let latestPeriod = '';

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    const refArea = row[refAreaIdx]?.trim().toUpperCase();
    const period = row[timePeriodIdx]?.trim();
    const rawValue = row[obsValueIdx]?.trim();

    if (!refArea || !period || !rawValue) {
      continue;
    }

    const numericValue = Number.parseFloat(rawValue);
    if (!Number.isFinite(numericValue) || numericValue <= 0) {
      continue;
    }

    const existing = byCountry.get(refArea);
    if (!existing || period > existing.period) {
      byCountry.set(refArea, { period, value: round2(numericValue) });
    }

    if (period > latestPeriod) {
      latestPeriod = period;
    }
  }

  if (byCountry.size === 0) {
    throw new Error('OECD Monthly CPL CSV contained zero valid numeric observations');
  }

  return {
    byCountry,
    latestPeriod: latestPeriod || SNAPSHOT_MONTHLY_PERIOD,
  };
}

async function fetchOecdAnnualTable4(): Promise<ParsedAnnualTable4Result> {
  const response = await fetchWithTimeout(OECD_ANNUAL_TABLE4_URL, 'text/csv,text/plain,*/*');
  const csvText = await response.text();
  const rows = parseCsv(csvText);

  if (rows.length < 2) {
    throw new Error('OECD Annual Table 4 CSV response is empty');
  }

  const headers = rows[0];
  const refAreaIdx = findColumnIndex(headers, ['REF_AREA']);
  const transactionIdx = findColumnIndex(headers, ['TRANSACTION']);
  const timePeriodIdx = findColumnIndex(headers, ['TIME_PERIOD']);
  const obsValueIdx = findColumnIndex(headers, ['OBS_VALUE']);

  if (
    refAreaIdx === -1 ||
    transactionIdx === -1 ||
    timePeriodIdx === -1 ||
    obsValueIdx === -1
  ) {
    throw new Error('OECD Annual Table 4 CSV is missing expected SDMX columns');
  }

  const countryYearMap = new Map<string, Map<string, AnnualRawBucket>>();

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    const refArea = row[refAreaIdx]?.trim().toUpperCase();
    const transaction = row[transactionIdx]?.trim().toUpperCase();
    const year = row[timePeriodIdx]?.trim();
    const rawValue = row[obsValueIdx]?.trim();

    if (!refArea || !transaction || !year || !rawValue) {
      continue;
    }

    const numericValue = Number.parseFloat(rawValue);
    if (!Number.isFinite(numericValue) || numericValue <= 0) {
      continue;
    }

    let yearMap = countryYearMap.get(refArea);
    if (!yearMap) {
      yearMap = new Map<string, AnnualRawBucket>();
      countryYearMap.set(refArea, yearMap);
    }

    let bucket = yearMap.get(year);
    if (!bucket) {
      bucket = {};
      yearMap.set(year, bucket);
    }

    if (transaction === 'PPP_P31S14') {
      bucket.pppHousehold = numericValue;
    } else if (transaction === 'PPP_B1GQ') {
      bucket.pppGdp = numericValue;
    } else if (transaction === 'EXC_A') {
      bucket.fx = numericValue;
    }
  }

  const historyByCountry = new Map<string, HistoricalPoint[]>();
  let latestYear = '';

  for (const [countryCode, yearMap] of countryYearMap.entries()) {
    const points: HistoricalPoint[] = [];

    for (const [year, bucket] of yearMap.entries()) {
      const ppp = bucket.pppHousehold ?? bucket.pppGdp;
      const fx = countryCode === 'USA' ? 1.0 : bucket.fx;

      if (ppp !== undefined && fx !== undefined && ppp > 0 && fx > 0) {
        const cplUsd = countryCode === 'USA' ? 100.0 : round2((ppp / fx) * 100);
        points.push({
          year,
          ppp: countryCode === 'USA' ? 1.0 : ppp,
          fx,
          cplUsd,
        });
        if (year > latestYear) {
          latestYear = year;
        }
      }
    }

    if (points.length > 0) {
      points.sort((a, b) => a.year.localeCompare(b.year));
      historyByCountry.set(countryCode, points);
    }
  }

  if (historyByCountry.size === 0) {
    throw new Error('OECD Annual Table 4 CSV contained zero complete PPP/FX observations');
  }

  return {
    historyByCountry,
    latestYear: latestYear || SNAPSHOT_ANNUAL_YEAR,
  };
}

async function fetchWorldBankIcp(): Promise<ParsedWorldBankResult> {
  const [pppRes, fxRes] = await Promise.all([
    fetchWithTimeout(WB_PPP_URL, 'application/json'),
    fetchWithTimeout(WB_FX_URL, 'application/json'),
  ]);

  const pppPayload = (await pppRes.json()) as [unknown, WorldBankObservation[]?];
  const fxPayload = (await fxRes.json()) as [unknown, WorldBankObservation[]?];

  const pppRows = Array.isArray(pppPayload?.[1]) ? pppPayload[1] : [];
  const fxRows = Array.isArray(fxPayload?.[1]) ? fxPayload[1] : [];

  const pppByCountry = new Map<string, Map<string, number>>();
  const fxByCountry = new Map<string, Map<string, number>>();
  let latestYear = '';

  for (const row of pppRows) {
    const code = row.countryiso3code?.trim().toUpperCase();
    const year = row.date?.trim();
    const val = row.value;
    if (!code || code.length !== 3 || !year || typeof val !== 'number' || !Number.isFinite(val) || val <= 0) {
      continue;
    }
    let yrMap = pppByCountry.get(code);
    if (!yrMap) {
      yrMap = new Map<string, number>();
      pppByCountry.set(code, yrMap);
    }
    yrMap.set(year, val);
    if (year > latestYear) latestYear = year;
  }

  for (const row of fxRows) {
    const code = row.countryiso3code?.trim().toUpperCase();
    const year = row.date?.trim();
    const val = row.value;
    if (!code || code.length !== 3 || !year || typeof val !== 'number' || !Number.isFinite(val) || val <= 0) {
      continue;
    }
    let yrMap = fxByCountry.get(code);
    if (!yrMap) {
      yrMap = new Map<string, number>();
      fxByCountry.set(code, yrMap);
    }
    yrMap.set(year, val);
  }

  if (pppByCountry.size === 0) {
    throw new Error('World Bank ICP PPP response contained zero valid observations');
  }

  return {
    pppByCountry,
    fxByCountry,
    latestYear: latestYear || SNAPSHOT_WB_YEAR,
  };
}

async function fetchLiveFxRates(): Promise<ParsedFxResult> {
  const response = await fetchWithTimeout(LIVE_FX_API_URL, 'application/json');
  const payload = (await response.json()) as LiveFxApiResponse;

  if (
    !payload ||
    payload.result !== 'success' ||
    !payload.rates ||
    typeof payload.rates !== 'object'
  ) {
    throw new Error('Live FX API returned an invalid payload');
  }

  const parsedDate = payload.time_last_update_utc
    ? new Date(payload.time_last_update_utc)
    : null;
  const updatedAt =
    parsedDate && !Number.isNaN(parsedDate.getTime())
      ? parsedDate.toISOString()
      : new Date().toISOString();

  return {
    rates: payload.rates,
    updatedAt,
  };
}

function getSnapshotBtcMarketData(): BtcMarketData {
  return {
    priceUsd: SNAPSHOT_BTC_USD,
    change24hPct: 0.88,
    yearlyAvgUsd: { ...BTC_YEARLY_AVG_USD },
    source: 'snapshot',
    updatedAt: SNAPSHOT_FX_UPDATED,
  };
}

async function fetchLiveBtcMarketData(): Promise<BtcMarketData> {
  // Primary: Binance 24hr ticker (gives live price + exact 24h percentage change)
  try {
    const res = await fetchWithTimeout(BINANCE_BTC_URL, 'application/json');
    const data = (await res.json()) as {
      lastPrice?: string;
      priceChangePercent?: string;
    };
    const price = Number(data?.lastPrice);
    const change24h = Number(data?.priceChangePercent);
    if (Number.isFinite(price) && price > 1000) {
      return {
        priceUsd: round2(price),
        change24hPct: Number.isFinite(change24h) ? round2(change24h) : 0,
        yearlyAvgUsd: { ...BTC_YEARLY_AVG_USD },
        source: 'binance',
        updatedAt: new Date().toISOString(),
      };
    }
  } catch {
    // Fall through to Coinbase
  }

  // Secondary: Coinbase public spot endpoint
  const res = await fetchWithTimeout(COINBASE_BTC_URL, 'application/json');
  const data = (await res.json()) as { data?: { amount?: string } };
  const price = Number(data?.data?.amount);
  if (!Number.isFinite(price) || price <= 1000) {
    throw new Error('Coinbase BTC spot API returned an invalid price');
  }
  return {
    priceUsd: round2(price),
    change24hPct: 0,
    yearlyAvgUsd: { ...BTC_YEARLY_AVG_USD },
    source: 'coinbase',
    updatedAt: new Date().toISOString(),
  };
}

function readCachedDataset(): PpaDataset | null {
  try {
    if (typeof globalThis.localStorage === 'undefined') {
      return null;
    }
    const raw = globalThis.localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const envelope = JSON.parse(raw) as Partial<CachedDatasetEnvelope>;
    if (
      typeof envelope.savedAt !== 'number' ||
      Date.now() - envelope.savedAt > CACHE_TTL_MS ||
      !envelope.dataset ||
      !Array.isArray(envelope.dataset.records) ||
      envelope.dataset.records.length === 0 ||
      !envelope.dataset.btc ||
      !envelope.dataset.meta
    ) {
      return null;
    }
    return envelope.dataset;
  } catch {
    return null;
  }
}

function writeCachedDataset(dataset: PpaDataset): void {
  try {
    if (typeof globalThis.localStorage === 'undefined') {
      return;
    }
    const envelope: CachedDatasetEnvelope = {
      savedAt: Date.now(),
      dataset,
    };
    globalThis.localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(envelope));
  } catch {
    // Ignore storage quota or private-mode access errors.
  }
}

function computeCalibratedLiveCpl(params: {
  countryCode: string;
  oecdAnnualPpp: number;
  oecdAnnualFx: number;
  liveFxPerUsd: number;
  oecdMonthlyCplUsd: number | null;
  hasLiveFx: boolean;
}): number {
  const {
    countryCode,
    oecdAnnualPpp,
    oecdAnnualFx,
    liveFxPerUsd,
    oecdMonthlyCplUsd,
    hasLiveFx,
  } = params;

  if (countryCode === 'USA') {
    return 100.0;
  }

  const fxAdjustedCpl =
    liveFxPerUsd > 0 && oecdAnnualPpp > 0 ? (oecdAnnualPpp / liveFxPerUsd) * 100 : null;

  if (oecdMonthlyCplUsd !== null && oecdMonthlyCplUsd > 0) {
    if (fxAdjustedCpl !== null && hasLiveFx) {
      // Anchor to official OECD Monthly CPL while smoothly reflecting real-time spot FX drift,
      // clamped to avoid distorting high-inflation currencies whose annual PPP lags monthly CPI.
      const relativeDrift = fxAdjustedCpl / oecdMonthlyCplUsd - 1;
      const dampenedFactor = clamp(1 + relativeDrift * 0.25, 0.94, 1.06);
      return round2(oecdMonthlyCplUsd * dampenedFactor);
    }
    return round2(oecdMonthlyCplUsd);
  }

  if (fxAdjustedCpl !== null && Number.isFinite(fxAdjustedCpl) && fxAdjustedCpl > 0) {
    return round2(fxAdjustedCpl);
  }

  if (oecdAnnualFx > 0 && oecdAnnualPpp > 0) {
    return round2((oecdAnnualPpp / oecdAnnualFx) * 100);
  }

  return 100.0;
}

function resolvePreviousCpl(
  history: HistoricalPoint[],
  monthlyPeriod: string | null,
  fallbackPreviousCpl: number,
): number {
  if (history.length === 0) {
    return fallbackPreviousCpl;
  }

  const latestPoint = history[history.length - 1];
  const monthlyYear = monthlyPeriod ? monthlyPeriod.slice(0, 4) : null;

  // If the monthly CPL is already in a newer calendar year than the latest annual Table 4 point,
  // compare live CPL against the latest full annual year; otherwise compare against year N-1.
  if (monthlyYear && monthlyYear > latestPoint.year) {
    return latestPoint.cplUsd;
  }

  if (history.length >= 2) {
    return history[history.length - 2].cplUsd;
  }

  return latestPoint.cplUsd;
}

export function getInitialSnapshotDataset(): PpaDataset {
  const records = OECD_SNAPSHOT_RECORDS.map(cloneRecord);
  const meta: DataSourceMetadata = {
    status: 'snapshot',
    oecdMonthlyPeriod: SNAPSHOT_MONTHLY_PERIOD,
    oecdAnnualYear: SNAPSHOT_ANNUAL_YEAR,
    worldBankYear: SNAPSHOT_WB_YEAR,
    fxUpdatedAt: SNAPSHOT_FX_UPDATED,
    fetchedAt: new Date().toISOString(),
    oecdMonthlyLive: false,
    oecdAnnualLive: false,
    worldBankLive: false,
    fxLive: false,
    totalCurrencies: records.length,
  };

  return { records, btc: getSnapshotBtcMarketData(), meta };
}

export async function fetchOecdPpaDataset(forceRefresh = false): Promise<PpaDataset> {
  if (!forceRefresh) {
    const cached = readCachedDataset();
    if (cached) {
      return cached;
    }
  }

  const [monthlyOutcome, annualOutcome, wbOutcome, fxOutcome, btcOutcome] =
    await Promise.allSettled([
      fetchOecdMonthlyCpl(),
      fetchOecdAnnualTable4(),
      fetchWorldBankIcp(),
      fetchLiveFxRates(),
      fetchLiveBtcMarketData(),
    ]);

  const monthlyData =
    monthlyOutcome.status === 'fulfilled' ? monthlyOutcome.value : null;
  const annualData =
    annualOutcome.status === 'fulfilled' ? annualOutcome.value : null;
  const wbData =
    wbOutcome.status === 'fulfilled' ? wbOutcome.value : null;
  const fxData = fxOutcome.status === 'fulfilled' ? fxOutcome.value : null;
  const btcData: BtcMarketData =
    btcOutcome.status === 'fulfilled' ? btcOutcome.value : getSnapshotBtcMarketData();

  const oecdMonthlyLive = monthlyData !== null;
  const oecdAnnualLive = annualData !== null;
  const worldBankLive = wbData !== null;
  const fxLive = fxData !== null;

  const errorParts: string[] = [];
  if (!oecdMonthlyLive && !oecdAnnualLive && !worldBankLive && !fxLive) {
    errorParts.push('Mode hors ligne · affichage des données officielles intégrées');
  }

  const records: CurrencyPpaRecord[] = CURRENCY_CATALOG.map((entry) => {
    const fallback = SNAPSHOT_BY_COUNTRY.get(entry.countryCode);
    if (!fallback) {
      throw new Error(`Missing fallback snapshot for country: ${entry.countryCode}`);
    }

    const isUsd = entry.countryCode === 'USA';

    const rawLiveFx = fxData?.rates[entry.currencyCode];
    const validLiveFx =
      typeof rawLiveFx === 'number' && Number.isFinite(rawLiveFx) && rawLiveFx > 0
        ? rawLiveFx
        : null;
    const liveFxPerUsd = isUsd ? 1.0 : (validLiveFx ?? fallback.liveFxPerUsd);

    let liveHistory = annualData?.historyByCountry.get(entry.countryCode);

    // For World Bank countries (or OECD fallback), build history from live World Bank ICP API
    if ((!liveHistory || liveHistory.length === 0) && entry.dataSource === 'worldbank' && wbData) {
      const wbPppYears = wbData.pppByCountry.get(entry.countryCode);
      const wbFxYears = wbData.fxByCountry.get(entry.countryCode);
      if (wbPppYears && wbPppYears.size > 0) {
        const pts: HistoricalPoint[] = [];
        for (const [yr, ppp] of wbPppYears.entries()) {
          const fxYr = wbFxYears?.get(yr) ?? liveFxPerUsd;
          if (ppp > 0 && fxYr > 0) {
            pts.push({
              year: yr,
              ppp,
              fx: fxYr,
              cplUsd: round2((ppp / fxYr) * 100),
            });
          }
        }
        if (pts.length > 0) {
          pts.sort((a, b) => a.year.localeCompare(b.year));
          liveHistory = pts;
        }
      }
    }

    const history: HistoricalPoint[] =
      liveHistory && liveHistory.length > 0
        ? liveHistory.map((pt) => ({ ...pt }))
        : fallback.history.map((pt) => ({ ...pt }));

    const latestAnnualPoint = history[history.length - 1];
    const oecdAnnualPpp = isUsd ? 1.0 : latestAnnualPoint.ppp;
    const oecdAnnualFx = isUsd ? 1.0 : latestAnnualPoint.fx;
    const oecdAnnualYear = latestAnnualPoint.year;

    const liveMonthlyObs = monthlyData?.byCountry.get(entry.countryCode) ?? null;
    const oecdMonthlyCplUsd = isUsd
      ? 100.0
      : liveMonthlyObs
        ? liveMonthlyObs.value
        : fallback.oecdMonthlyCplUsd;
    const oecdMonthlyPeriod = isUsd
      ? (monthlyData?.latestPeriod ?? fallback.oecdMonthlyPeriod)
      : liveMonthlyObs
        ? liveMonthlyObs.period
        : fallback.oecdMonthlyPeriod;

    const liveCplUsd = computeCalibratedLiveCpl({
      countryCode: entry.countryCode,
      oecdAnnualPpp,
      oecdAnnualFx,
      liveFxPerUsd,
      oecdMonthlyCplUsd,
      hasLiveFx: validLiveFx !== null,
    });

    const previousCplUsd = isUsd
      ? 100.0
      : resolvePreviousCpl(history, oecdMonthlyPeriod, fallback.previousCplUsd);

    const oecdMomentumPct =
      isUsd || previousCplUsd <= 0
        ? 0
        : round2(((liveCplUsd - previousCplUsd) / previousCplUsd) * 100);

    return {
      currencyCode: entry.currencyCode,
      countryCode: entry.countryCode,
      alpha2: entry.alpha2,
      currencyNameFr: entry.currencyNameFr,
      countryNameFr: entry.countryNameFr,
      symbol: entry.symbol,
      region: entry.region,
      oecdMember: entry.oecdMember,
      dataSource: entry.dataSource,
      isPrimaryCurrencyRep: entry.isPrimaryCurrencyRep,
      oecdMonthlyCplUsd,
      oecdMonthlyPeriod,
      oecdAnnualPpp,
      oecdAnnualYear,
      oecdAnnualFx,
      liveFxPerUsd,
      liveCplUsd,
      previousCplUsd,
      oecdMomentumPct,
      history,
    };
  });

  const liveSourceCount =
    Number(oecdMonthlyLive) + Number(oecdAnnualLive) + Number(worldBankLive) + Number(fxLive);
  const status: DataSourceMetadata['status'] =
    liveSourceCount === 4 ? 'live' : liveSourceCount > 0 ? 'hybrid' : 'snapshot';

  const meta: DataSourceMetadata = {
    status,
    oecdMonthlyPeriod: monthlyData?.latestPeriod ?? SNAPSHOT_MONTHLY_PERIOD,
    oecdAnnualYear: annualData?.latestYear ?? SNAPSHOT_ANNUAL_YEAR,
    worldBankYear: wbData?.latestYear ?? SNAPSHOT_WB_YEAR,
    fxUpdatedAt: fxData?.updatedAt ?? SNAPSHOT_FX_UPDATED,
    fetchedAt: new Date().toISOString(),
    oecdMonthlyLive,
    oecdAnnualLive,
    worldBankLive,
    fxLive,
    totalCurrencies: records.length,
    ...(errorParts.length > 0 ? { errorNote: errorParts.join(' · ') } : {}),
  };

  const dataset: PpaDataset = { records, btc: btcData, meta };

  if (liveSourceCount > 0) {
    writeCachedDataset(dataset);
  }

  return dataset;
}
