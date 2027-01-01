import type {
  CommoditiesDataset,
  CountryMacroData,
  CurrencyPpaRecord,
  RealityHolding,
  RealityPeriod,
} from '../types/ppa';
import {
  getHistoricalFxPerUsd,
  hasHistoricalFxCoverage,
  type CpiDatasetByCountry,
  type FxHistoryByCountry,
} from '../services/inflationService';
import { GOLD_USD_PER_OZ } from '../data/inflationHistory';

export interface RealityBasketBreakdown {
  id: 'cpi' | 'food' | 'energy' | 'metals' | 'gold' | 'fiat' | 'pair';
  labelFr: string;
  weightLabel?: string;
  /** Price rise (%) of this basket in reference currency terms */
  priceRisePct: number;
  /** True purchasing power change (%) of the selected holding (Fiat, Pair, OR Gold) against this basket */
  holdingPowerChangePct: number;
  /** Equivalent real value of `refAmount` against this basket */
  holdingRealValue: number;
}

export interface RealityCurvePoint {
  year: number;
  label?: string;
  /** Base 100 = initial real purchasing power against General Inflation */
  fiatRealIndex: number;
  goldRealIndex: number;
  pairRealIndex: number | null;
}

export interface RealitySnapshot {
  period: RealityPeriod;
  latestYear: number;
  hasExactFxHistory: boolean;
  hasExactPairFxHistory: boolean;
  /** Official CPI cumulative rise (%) in reference country */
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
  /** Target currency pair comparison (e.g. EUR -> CHF, EUR -> JPY, etc.) */
  pairRecord: CurrencyPpaRecord | null;
  pairUnitsBought: number;
  pairCrossRateStart: number;
  pairCrossRateNow: number;
  pairNominalValueToday: number;
  pairNominalChangePct: number;
  pairTrueValueGeneral: number;
  pairPowerChangeGeneralPct: number;
  pairTrueValueCpi: number;
  pairPowerChangeCpiPct: number;
  /** Local inflation inside the target pair country itself */
  pairLocalOfficialCpiRisePct: number | null;
  pairLocalGeneralInflationRisePct: number | null;
  pairLocalPowerChangeGeneralPct: number | null;
  /** Active holding breakdown by real-world basket */
  baskets: RealityBasketBreakdown[];
  /** Year-by-year trajectory (base 100) for Fiat vs Pair vs Gold vs General Inflation */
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

function getGoldPriceLocal(
  year: number,
  record: CurrencyPpaRecord,
  commodities: CommoditiesDataset,
  latestYear: number,
  fxByCountry?: FxHistoryByCountry,
  useLatestSpot = false,
): number {
  const liveGoldUsd = commodities.goldSpotUsd;
  const pgoldRec = commodities.records.find((r) => r.id === 'PGOLD');
  let usdPrice: number;
  if (useLatestSpot || year > latestYear) {
    usdPrice = liveGoldUsd;
  } else if (year >= latestYear) {
    usdPrice = pgoldRec?.yearlyUsd[latestYear] ?? GOLD_USD_PER_OZ[2025] ?? liveGoldUsd;
  } else {
    usdPrice = GOLD_USD_PER_OZ[Math.min(2025, Math.max(1999, year))] ?? pgoldRec?.yearlyUsd[year] ?? liveGoldUsd;
  }
  const fx = useLatestSpot
    ? record.liveFxPerUsd
    : year >= latestYear
      ? (getHistoricalFxPerUsd(latestYear - 1, record, fxByCountry, latestYear) + record.liveFxPerUsd) / 2
      : getHistoricalFxPerUsd(year, record, fxByCountry, latestYear);
  return usdPrice * fx;
}

function getCommodityIndexAtYear(
  commodities: CommoditiesDataset,
  id: 'PFOOD' | 'PNRG' | 'PMETA',
  year: number,
  latestYear: number,
  useLatestLive = false,
): number {
  const rec = commodities.records.find((r) => r.id === id);
  if (!rec) return 100;
  if (useLatestLive || year > latestYear) return rec.latestValueUsd;
  if (rec.yearlyUsd[year]) return rec.yearlyUsd[year];
  if (year >= latestYear) return rec.latestValueUsd;
  const yrs = Object.keys(rec.yearlyUsd)
    .map(Number)
    .sort((a, b) => a - b);
  if (yrs.length === 0) return rec.latestValueUsd;
  const nearest = yrs.reduce(
    (best, y) => (Math.abs(y - year) < Math.abs(best - year) ? y : best),
    yrs[0],
  );
  return rec.yearlyUsd[nearest] ?? rec.latestValueUsd;
}

function getCpiAtYear(
  series: Record<number, number> | undefined,
  year: number,
  latestYear: number,
  cpiYoyPct?: number | null,
  useLatestLive = false,
): number | null {
  if (!series) return null;
  const yrs = Object.keys(series)
    .map(Number)
    .filter((y) => Number.isFinite(y) && series[y] > 0)
    .sort((a, b) => a - b);
  if (yrs.length === 0) return null;
  const lastStoredYear = yrs[yrs.length - 1];
  const lastStoredVal = series[lastStoredYear];

  if (year >= latestYear && lastStoredYear < latestYear) {
    const annualRate = typeof cpiYoyPct === 'number' && Number.isFinite(cpiYoyPct)
      ? Math.max(-20, Math.min(200, cpiYoyPct)) / 100
      : 0;
    const yearsGap = latestYear - lastStoredYear;
    const factor = useLatestLive ? Math.pow(1 + annualRate, yearsGap) : Math.pow(1 + annualRate, Math.max(0, yearsGap - 0.5));
    return lastStoredVal * factor;
  }

  if (series[year]) return series[year];
  if (year >= lastStoredYear) return lastStoredVal;
  if (year <= yrs[0]) return series[yrs[0]];
  const nearest = yrs.reduce(
    (best, y) => (Math.abs(y - year) < Math.abs(best - year) ? y : best),
    yrs[0],
  );
  return series[nearest] ?? null;
}

export function computeRealitySnapshot(params: {
  record: CurrencyPpaRecord;
  pairRecord?: CurrencyPpaRecord | null;
  cpiByCountry: CpiDatasetByCountry;
  fxByCountry?: FxHistoryByCountry;
  macroByCountry?: Record<string, CountryMacroData>;
  commodities: CommoditiesDataset;
  refAmount: number;
  period: RealityPeriod;
  holding: RealityHolding;
}): RealitySnapshot {
  const {
    record,
    pairRecord = null,
    cpiByCountry,
    fxByCountry,
    macroByCountry,
    commodities,
    refAmount,
    period,
    holding,
  } = params;
  const safeAmount = Math.max(1, refAmount);
  const latestYear = Math.max(2026, Number(commodities.latestPeriod.slice(0, 4)) || 2026);
  const safePeriod = Math.min(latestYear, Math.max(1999, Math.round(period)));
  const isSameYearYtd = safePeriod >= latestYear;
  const effectivePair =
    pairRecord && pairRecord.countryCode !== record.countryCode ? pairRecord : null;

  const hasExactFxHistory = hasHistoricalFxCoverage(record, fxByCountry);
  const hasExactPairFxHistory = effectivePair
    ? hasHistoricalFxCoverage(effectivePair, fxByCountry)
    : false;

  // Use country CPI if available, else fallback to France/USA CPI so Reality always works cleanly
  const cpiSeries =
    cpiByCountry[record.countryCode] ??
    cpiByCountry['FRA'] ??
    cpiByCountry['USA'];
  const refCpiYoy = macroByCountry?.[record.countryCode]?.inflationYoYPct ?? null;

  const cpiStart = getCpiAtYear(cpiSeries, safePeriod, latestYear, refCpiYoy, false) ?? 100;
  const cpiNow = getCpiAtYear(cpiSeries, latestYear, latestYear, refCpiYoy, true) ?? cpiStart;
  const cpiFactor = cpiStart > 0 ? cpiNow / cpiStart : 1;

  // Exact historical FX drift for reference currency vs USD (1999 -> 2026 Live)
  const fxStart = isSameYearYtd
    ? (getHistoricalFxPerUsd(latestYear - 1, record, fxByCountry, latestYear) + record.liveFxPerUsd) / 2
    : getHistoricalFxPerUsd(safePeriod, record, fxByCountry, latestYear);
  const fxNow = record.liveFxPerUsd;
  const fxDrift = fxStart > 0 ? fxNow / fxStart : 1;

  const foodStart = getCommodityIndexAtYear(commodities, 'PFOOD', safePeriod, latestYear, false);
  const foodNow = getCommodityIndexAtYear(commodities, 'PFOOD', latestYear, latestYear, true);
  const foodUsdRatio = foodStart > 0 ? foodNow / foodStart : 1;
  const foodFactor = foodUsdRatio * fxDrift;

  const energyStart = getCommodityIndexAtYear(commodities, 'PNRG', safePeriod, latestYear, false);
  const energyNow = getCommodityIndexAtYear(commodities, 'PNRG', latestYear, latestYear, true);
  const energyUsdRatio = energyStart > 0 ? energyNow / energyStart : 1;
  const energyFactor = energyUsdRatio * fxDrift;

  const metalsStart = getCommodityIndexAtYear(commodities, 'PMETA', safePeriod, latestYear, false);
  const metalsNow = getCommodityIndexAtYear(commodities, 'PMETA', latestYear, latestYear, true);
  const metalsUsdRatio = metalsStart > 0 ? metalsNow / metalsStart : 1;
  const metalsFactor = metalsUsdRatio * fxDrift;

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

  // Gold purchasing power (using exact historical FX for this currency!)
  const goldStartLocal = getGoldPriceLocal(
    safePeriod,
    record,
    commodities,
    latestYear,
    fxByCountry,
    false,
  );
  const goldNowLocal = getGoldPriceLocal(
    latestYear,
    record,
    commodities,
    latestYear,
    fxByCountry,
    true,
  );
  const goldFactor = goldStartLocal > 0 ? goldNowLocal / goldStartLocal : 1;

  const goldOuncesBought = goldStartLocal > 0 ? safeAmount / goldStartLocal : 0;
  const goldGramsBought = goldOuncesBought * GRAMS_PER_TROY_OZ;
  const goldNominalValueToday = round2(safeAmount * goldFactor);
  const goldNominalChangePct = round1((goldFactor - 1) * 100);

  const goldTrueValueGeneral = round2(goldNominalValueToday / generalFactor);
  const goldPowerChangeGeneralPct = round1((goldFactor / generalFactor - 1) * 100);
  const goldTrueValueCpi = round2(goldNominalValueToday / cpiFactor);
  const goldPowerChangeCpiPct = round1((goldFactor / cpiFactor - 1) * 100);

  // Target Currency Pair comparison (e.g. holding CHF / USD / JPY instead of EUR from `period` to `latestYear`)
  let pairUnitsBought = safeAmount;
  let pairCrossRateStart = 1;
  let pairCrossRateNow = 1;
  let pairNominalFactor = 1;
  let pairNominalValueToday = safeAmount;
  let pairNominalChangePct = 0;
  let pairTrueValueGeneral = fiatTrueValueGeneral;
  let pairPowerChangeGeneralPct = fiatPowerChangeGeneralPct;
  let pairTrueValueCpi = fiatTrueValueCpi;
  let pairPowerChangeCpiPct = fiatPowerChangeCpiPct;
  let pairLocalOfficialCpiRisePct: number | null = null;
  let pairLocalGeneralInflationRisePct: number | null = null;
  let pairLocalPowerChangeGeneralPct: number | null = null;

  let pairFxStart = 1;
  if (effectivePair) {
    pairFxStart = isSameYearYtd
      ? (getHistoricalFxPerUsd(latestYear - 1, effectivePair, fxByCountry, latestYear) + effectivePair.liveFxPerUsd) / 2
      : getHistoricalFxPerUsd(safePeriod, effectivePair, fxByCountry, latestYear);
    const pairFxNow = effectivePair.liveFxPerUsd;

    // Cross rate = pair currency units per 1 unit of reference currency
    pairCrossRateStart = fxStart > 0 ? pairFxStart / fxStart : 1;
    pairCrossRateNow = fxNow > 0 ? pairFxNow / fxNow : 1;

    pairUnitsBought = safeAmount * pairCrossRateStart;
    pairNominalFactor = pairCrossRateNow > 0 ? pairCrossRateStart / pairCrossRateNow : 1;
    pairNominalValueToday = round2(safeAmount * pairNominalFactor);
    pairNominalChangePct = round1((pairNominalFactor - 1) * 100);

    pairTrueValueGeneral = round2(pairNominalValueToday / generalFactor);
    pairPowerChangeGeneralPct = round1((pairNominalFactor / generalFactor - 1) * 100);
    pairTrueValueCpi = round2(pairNominalValueToday / cpiFactor);
    pairPowerChangeCpiPct = round1((pairNominalFactor / cpiFactor - 1) * 100);

    // Also compute local inflation inside the target pair's own country
    const pairCpiSeries = cpiByCountry[effectivePair.countryCode];
    const pairCpiYoy = macroByCountry?.[effectivePair.countryCode]?.inflationYoYPct ?? null;
    const pCpiStart = getCpiAtYear(pairCpiSeries, safePeriod, latestYear, pairCpiYoy, false);
    const pCpiNow = getCpiAtYear(pairCpiSeries, latestYear, latestYear, pairCpiYoy, true);
    const pairFxDrift = pairFxStart > 0 ? pairFxNow / pairFxStart : 1;
    if (pCpiStart && pCpiNow && pCpiStart > 0) {
      const pCpiFactor = pCpiNow / pCpiStart;
      const pGeneralFactor =
        GENERAL_INFLATION_WEIGHTS.cpi * pCpiFactor +
        GENERAL_INFLATION_WEIGHTS.food * (foodUsdRatio * pairFxDrift) +
        GENERAL_INFLATION_WEIGHTS.energy * (energyUsdRatio * pairFxDrift) +
        GENERAL_INFLATION_WEIGHTS.metals * (metalsUsdRatio * pairFxDrift);
      pairLocalOfficialCpiRisePct = round1((pCpiFactor - 1) * 100);
      pairLocalGeneralInflationRisePct = round1((pGeneralFactor - 1) * 100);
      pairLocalPowerChangeGeneralPct = round1((1 / pGeneralFactor - 1) * 100);
    }
  }

  // Build transparent basket-by-basket breakdown for the active holding (Fiat, Pair, or Gold)
  const effectiveHolding: RealityHolding =
    holding === 'pair' && !effectivePair ? 'fiat' : holding;
  const holdingNominalFactor =
    effectiveHolding === 'gold'
      ? goldFactor
      : effectiveHolding === 'pair'
        ? pairNominalFactor
        : 1;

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
    makeBasket('cpi', `Panier officiel · ${record.countryNameFr} (IPC)`, cpiFactor, '40%'),
    makeBasket('food', 'Alimentation (FMI)', foodFactor, '25%'),
    makeBasket('energy', 'Énergie (Pétrole & Gaz)', energyFactor, '20%'),
    makeBasket('metals', 'Métaux (Cuivre, Alu…)', metalsFactor, '15%'),
  ];

  if (effectiveHolding === 'fiat') {
    if (effectivePair) {
      baskets.push(
        makeBasket(
          'pair',
          `Face à ${effectivePair.currencyCode} (${effectivePair.countryNameFr})`,
          pairNominalFactor,
        ),
      );
    }
    baskets.push(makeBasket('gold', 'Face à l’Or physique', goldFactor));
  } else if (effectiveHolding === 'pair') {
    baskets.push(makeBasket('fiat', `Face à ${record.currencyCode} (Cash)`, 1));
    baskets.push(makeBasket('gold', 'Face à l’Or physique', goldFactor));
  } else {
    baskets.push(makeBasket('fiat', `Face à ${record.currencyCode} (Cash)`, 1));
    if (effectivePair) {
      baskets.push(
        makeBasket(
          'pair',
          `Face à ${effectivePair.currencyCode} (${effectivePair.countryNameFr})`,
          pairNominalFactor,
        ),
      );
    }
  }

  // Year-by-year curve (base 100 = initial real purchasing power against General Inflation)
  const curve: RealityCurvePoint[] = [];
  if (isSameYearYtd) {
    curve.push(
      {
        year: latestYear,
        label: String(latestYear),
        fiatRealIndex: 100,
        goldRealIndex: 100,
        pairRealIndex: effectivePair ? 100 : null,
      },
      {
        year: latestYear,
        label: 'Live',
        fiatRealIndex: round1(100 / Math.max(generalFactor, 0.01)),
        goldRealIndex: round1((100 * goldFactor) / Math.max(generalFactor, 0.01)),
        pairRealIndex: effectivePair
          ? round1((100 * pairNominalFactor) / Math.max(generalFactor, 0.01))
          : null,
      },
    );
  } else {
    for (let yr = safePeriod; yr <= latestYear; yr += 1) {
      const isLivePoint = yr >= latestYear;
      const cY = getCpiAtYear(cpiSeries, yr, latestYear, refCpiYoy, isLivePoint) ?? cpiStart;
      const fxY = isLivePoint
        ? record.liveFxPerUsd
        : getHistoricalFxPerUsd(yr, record, fxByCountry, latestYear);
      const fxD = fxStart > 0 ? fxY / fxStart : 1;

      const fY =
        (getCommodityIndexAtYear(commodities, 'PFOOD', yr, latestYear, isLivePoint) / Math.max(foodStart, 0.01)) *
        fxD;
      const eY =
        (getCommodityIndexAtYear(commodities, 'PNRG', yr, latestYear, isLivePoint) / Math.max(energyStart, 0.01)) *
        fxD;
      const mY =
        (getCommodityIndexAtYear(commodities, 'PMETA', yr, latestYear, isLivePoint) / Math.max(metalsStart, 0.01)) *
        fxD;
      const cF = cY / Math.max(cpiStart, 0.01);

      const genY =
        GENERAL_INFLATION_WEIGHTS.cpi * cF +
        GENERAL_INFLATION_WEIGHTS.food * fY +
        GENERAL_INFLATION_WEIGHTS.energy * eY +
        GENERAL_INFLATION_WEIGHTS.metals * mY;

      const gY =
        getGoldPriceLocal(yr, record, commodities, latestYear, fxByCountry, isLivePoint) /
        Math.max(goldStartLocal, 0.01);

      let pairRealIndex: number | null = null;
      if (effectivePair) {
        const pFxY = isLivePoint
          ? effectivePair.liveFxPerUsd
          : getHistoricalFxPerUsd(yr, effectivePair, fxByCountry, latestYear);
        const crossY = fxY > 0 ? pFxY / fxY : 1;
        const pNomY = crossY > 0 ? pairCrossRateStart / crossY : 1;
        pairRealIndex = round1((100 * pNomY) / Math.max(genY, 0.01));
      }

      curve.push({
        year: yr,
        label: String(yr),
        fiatRealIndex: round1(100 / Math.max(genY, 0.01)),
        goldRealIndex: round1((100 * gY) / Math.max(genY, 0.01)),
        pairRealIndex,
      });
    }
  }

  return {
    period: safePeriod,
    latestYear,
    hasExactFxHistory,
    hasExactPairFxHistory,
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
    pairRecord: effectivePair,
    pairUnitsBought,
    pairCrossRateStart,
    pairCrossRateNow,
    pairNominalValueToday,
    pairNominalChangePct,
    pairTrueValueGeneral,
    pairPowerChangeGeneralPct,
    pairTrueValueCpi,
    pairPowerChangeCpiPct,
    pairLocalOfficialCpiRisePct,
    pairLocalGeneralInflationRisePct,
    pairLocalPowerChangeGeneralPct,
    baskets,
    curve,
  };
}
