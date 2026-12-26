import type {
  CommoditiesDataset,
  CurrencyPpaRecord,
  RealityHolding,
  RealityPeriod,
} from '../types/ppa';
import type { CpiDatasetByCountry } from '../services/inflationService';
import { EUR_PER_USD_HISTORY, GOLD_USD_PER_OZ } from '../data/inflationHistory';

export interface RealityBasketBreakdown {
  id: 'cpi' | 'food' | 'energy' | 'metals' | 'gold' | 'fiat';
  labelFr: string;
  weightLabel?: string;
  /** Price rise (%) of this basket in fiat terms */
  priceRisePct: number;
  /** True purchasing power change (%) of the selected holding (Fiat OR Gold) against this basket */
  holdingPowerChangePct: number;
  /** Equivalent real value of `refAmount` against this basket */
  holdingRealValue: number;
}

export interface RealityCurvePoint {
  year: number;
  /** Base 100 = initial real purchasing power against General Inflation */
  fiatRealIndex: number;
  goldRealIndex: number;
}

export interface RealitySnapshot {
  period: RealityPeriod;
  latestYear: number;
  /** Official CPI cumulative rise (%) */
  officialCpiRisePct: number;
  /** General Inflation composite rise (%) = 40% CPI + 25% Food + 20% Energy + 15% Metals */
  generalInflationRisePct: number;
  /** Fiat holding stats against General Inflation */
  fiatTrueValueGeneral: number;
  fiatPowerChangeGeneralPct: number;
  /** Fiat holding stats against Official CPI */
  fiatTrueValueCpi: number;
  fiatPowerChangeCpiPct: number;
  /** Gold holding stats: amount of gold bought with `refAmount` in `period` */
  goldOuncesBought: number;
  goldGramsBought: number;
  goldNominalValueToday: number;
  goldNominalChangePct: number;
  /** Gold true purchasing power against General Inflation */
  goldTrueValueGeneral: number;
  goldPowerChangeGeneralPct: number;
  /** Gold true purchasing power against Official CPI */
  goldTrueValueCpi: number;
  goldPowerChangeCpiPct: number;
  /** Active holding breakdown by real-world basket */
  baskets: RealityBasketBreakdown[];
  /** Year-by-year trajectory (base 100) for Fiat vs Gold vs General Inflation */
  curve: RealityCurvePoint[];
}

const GRAMS_PER_TROY_OZ = 31.1035;

// Transparent weights for the "Inflation générale (panier réel)" composite
export const GENERAL_INFLATION_WEIGHTS = {
  cpi: 0.40,
  food: 0.25,
  energy: 0.20,
  metals: 0.15,
} as const;

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function getYearlyFxFactor(year: number, record: CurrencyPpaRecord): number {
  if (record.currencyCode === 'USD') return 1;
  if (record.currencyCode === 'EUR') {
    if (year >= 2026) return record.liveFxPerUsd;
    return EUR_PER_USD_HISTORY[year] ?? record.liveFxPerUsd;
  }
  return record.liveFxPerUsd;
}

function getGoldPriceLocal(
  year: number,
  record: CurrencyPpaRecord,
  liveGoldUsd: number,
  latestYear: number,
): number {
  const usdPrice =
    year >= latestYear
      ? liveGoldUsd
      : (GOLD_USD_PER_OZ[Math.min(2025, Math.max(1999, year))] ?? liveGoldUsd);
  return usdPrice * getYearlyFxFactor(year, record);
}

function getCommodityIndexAtYear(
  commodities: CommoditiesDataset,
  id: 'PFOOD' | 'PNRG' | 'PMETA',
  year: number,
  latestYear: number,
): number {
  const rec = commodities.records.find((r) => r.id === id);
  if (!rec) return 100;
  if (year >= latestYear) return rec.latestValueUsd;
  if (rec.yearlyUsd[year]) return rec.yearlyUsd[year];
  const yrs = Object.keys(rec.yearlyUsd)
    .map(Number)
    .sort((a, b) => a - b);
  const nearest = yrs.reduce((best, y) =>
    Math.abs(y - year) < Math.abs(best - year) ? y : best,
  );
  return rec.yearlyUsd[nearest] ?? rec.latestValueUsd;
}

function getCpiAtYear(
  series: Record<number, number> | undefined,
  year: number,
): number | null {
  if (!series) return null;
  if (series[year]) return series[year];
  const yrs = Object.keys(series)
    .map(Number)
    .filter((y) => Number.isFinite(y) && series[y] > 0)
    .sort((a, b) => a - b);
  if (yrs.length === 0) return null;
  if (year >= yrs[yrs.length - 1]) return series[yrs[yrs.length - 1]];
  if (year <= yrs[0]) return series[yrs[0]];
  const nearest = yrs.reduce((best, y) =>
    Math.abs(y - year) < Math.abs(best - year) ? y : best,
  );
  return series[nearest] ?? null;
}

export function computeRealitySnapshot(params: {
  record: CurrencyPpaRecord;
  cpiByCountry: CpiDatasetByCountry;
  commodities: CommoditiesDataset;
  refAmount: number;
  period: RealityPeriod;
  holding: RealityHolding;
}): RealitySnapshot {
  const { record, cpiByCountry, commodities, refAmount, period, holding } = params;
  const safeAmount = Math.max(1, refAmount);
  const latestYear = Math.max(2026, Number(commodities.latestPeriod.slice(0, 4)) || 2026);

  // Use country CPI if available, else fallback to France/USA CPI so Reality always works cleanly
  const cpiSeries =
    cpiByCountry[record.countryCode] ??
    cpiByCountry['FRA'] ??
    cpiByCountry['USA'];

  const cpiStart = getCpiAtYear(cpiSeries, period) ?? 100;
  const cpiNow = getCpiAtYear(cpiSeries, latestYear) ?? cpiStart;
  const cpiFactor = cpiStart > 0 ? cpiNow / cpiStart : 1;

  // Convert USD commodity indices into reference currency drift (for EUR we have exact historical EUR/USD!)
  const fxStart = getYearlyFxFactor(period, record);
  const fxNow = getYearlyFxFactor(latestYear, record);
  const fxDrift = fxStart > 0 ? fxNow / fxStart : 1;

  const foodStart = getCommodityIndexAtYear(commodities, 'PFOOD', period, latestYear);
  const foodNow = getCommodityIndexAtYear(commodities, 'PFOOD', latestYear, latestYear);
  const foodFactor = foodStart > 0 ? (foodNow / foodStart) * fxDrift : 1;

  const energyStart = getCommodityIndexAtYear(commodities, 'PNRG', period, latestYear);
  const energyNow = getCommodityIndexAtYear(commodities, 'PNRG', latestYear, latestYear);
  const energyFactor = energyStart > 0 ? (energyNow / energyStart) * fxDrift : 1;

  const metalsStart = getCommodityIndexAtYear(commodities, 'PMETA', period, latestYear);
  const metalsNow = getCommodityIndexAtYear(commodities, 'PMETA', latestYear, latestYear);
  const metalsFactor = metalsStart > 0 ? (metalsNow / metalsStart) * fxDrift : 1;

  // General Inflation composite factor (1.0 at start year)
  const generalFactor =
    GENERAL_INFLATION_WEIGHTS.cpi * cpiFactor +
    GENERAL_INFLATION_WEIGHTS.food * foodFactor +
    GENERAL_INFLATION_WEIGHTS.energy * energyFactor +
    GENERAL_INFLATION_WEIGHTS.metals * metalsFactor;

  const officialCpiRisePct = round1((cpiFactor - 1) * 100);
  const generalInflationRisePct = round1((generalFactor - 1) * 100);

  // Fiat purchasing power
  const fiatTrueValueGeneral = round2(safeAmount / generalFactor);
  const fiatPowerChangeGeneralPct = round1((1 / generalFactor - 1) * 100);
  const fiatTrueValueCpi = round2(safeAmount / cpiFactor);
  const fiatPowerChangeCpiPct = round1((1 / cpiFactor - 1) * 100);

  // Gold purchasing power
  const goldStartLocal = getGoldPriceLocal(period, record, commodities.goldSpotUsd, latestYear);
  const goldNowLocal = getGoldPriceLocal(latestYear, record, commodities.goldSpotUsd, latestYear);
  const goldFactor = goldStartLocal > 0 ? goldNowLocal / goldStartLocal : 1;

  const goldOuncesBought = goldStartLocal > 0 ? safeAmount / goldStartLocal : 0;
  const goldGramsBought = goldOuncesBought * GRAMS_PER_TROY_OZ;
  const goldNominalValueToday = round2(safeAmount * goldFactor);
  const goldNominalChangePct = round1((goldFactor - 1) * 100);

  const goldTrueValueGeneral = round2(goldNominalValueToday / generalFactor);
  const goldPowerChangeGeneralPct = round1((goldFactor / generalFactor - 1) * 100);
  const goldTrueValueCpi = round2(goldNominalValueToday / cpiFactor);
  const goldPowerChangeCpiPct = round1((goldFactor / cpiFactor - 1) * 100);

  // Build transparent basket-by-basket breakdown for the active holding (Fiat or Gold)
  const holdingNominalFactor = holding === 'gold' ? goldFactor : 1;

  const makeBasket = (
    id: RealityBasketBreakdown['id'],
    labelFr: string,
    basketFactor: number,
    weightLabel?: string,
  ): RealityBasketBreakdown => {
    const ratio = basketFactor > 0 ? holdingNominalFactor / basketFactor : 1;
    return {
      id,
      labelFr,
      weightLabel,
      priceRisePct: round1((basketFactor - 1) * 100),
      holdingPowerChangePct: round1((ratio - 1) * 100),
      holdingRealValue: round2(safeAmount * ratio),
    };
  };

  const baskets: RealityBasketBreakdown[] = [
    makeBasket('cpi', 'Panier officiel (IPC)', cpiFactor, '40%'),
    makeBasket('food', 'Alimentation (FMI)', foodFactor, '25%'),
    makeBasket('energy', 'Énergie (Pétrole & Gaz)', energyFactor, '20%'),
    makeBasket('metals', 'Métaux (Cuivre, Alu…)', metalsFactor, '15%'),
    holding === 'fiat'
      ? makeBasket('gold', 'Face à l’Or physique', goldFactor)
      : makeBasket('fiat', `Face à ${record.currencyCode} (Cash)`, 1),
  ];

  // Year-by-year curve (base 100 = initial real purchasing power against General Inflation)
  const curve: RealityCurvePoint[] = [];
  for (let yr = period; yr <= latestYear; yr += 1) {
    const cY = getCpiAtYear(cpiSeries, yr) ?? cpiStart;
    const fxY = getYearlyFxFactor(yr, record);
    const fxD = fxStart > 0 ? fxY / fxStart : 1;

    const fY =
      (getCommodityIndexAtYear(commodities, 'PFOOD', yr, latestYear) / Math.max(foodStart, 0.01)) *
      fxD;
    const eY =
      (getCommodityIndexAtYear(commodities, 'PNRG', yr, latestYear) / Math.max(energyStart, 0.01)) *
      fxD;
    const mY =
      (getCommodityIndexAtYear(commodities, 'PMETA', yr, latestYear) / Math.max(metalsStart, 0.01)) *
      fxD;
    const cF = cY / Math.max(cpiStart, 0.01);

    const genY =
      GENERAL_INFLATION_WEIGHTS.cpi * cF +
      GENERAL_INFLATION_WEIGHTS.food * fY +
      GENERAL_INFLATION_WEIGHTS.energy * eY +
      GENERAL_INFLATION_WEIGHTS.metals * mY;

    const gY = getGoldPriceLocal(yr, record, commodities.goldSpotUsd, latestYear) / Math.max(goldStartLocal, 0.01);

    curve.push({
      year: yr,
      fiatRealIndex: round1(100 / Math.max(genY, 0.01)),
      goldRealIndex: round1((100 * gY) / Math.max(genY, 0.01)),
    });
  }

  return {
    period,
    latestYear,
    officialCpiRisePct,
    generalInflationRisePct,
    fiatTrueValueGeneral,
    fiatPowerChangeGeneralPct,
    fiatTrueValueCpi,
    fiatPowerChangeCpiPct,
    goldOuncesBought,
    goldGramsBought,
    goldNominalValueToday,
    goldNominalChangePct,
    goldTrueValueGeneral,
    goldPowerChangeGeneralPct,
    goldTrueValueCpi,
    goldPowerChangeCpiPct,
    baskets,
    curve,
  };
}
