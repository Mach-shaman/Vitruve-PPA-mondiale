import type {
  BtcCurrencyComparison,
  BtcMarketData,
  BtcSort,
  CatalogScope,
  CurrencyPpaRecord,
  MoodDescriptor,
  RankedCurrency,
  RankingFilter,
  RankingSort,
} from '../types/ppa';

const COUNTRY_IN_FR: Record<string, string> = {
  USA: 'aux États-Unis',
  GBR: 'au Royaume-Uni',
  JPN: 'au Japon',
  CAN: 'au Canada',
  DNK: 'au Danemark',
  MEX: 'au Mexique',
  CHL: 'au Chili',
  CRI: 'au Costa Rica',
  BRA: 'au Brésil',
  MAR: 'au Maroc',
  ISR: 'en Israël',
  NLD: 'aux Pays-Bas',
  PRT: 'au Portugal',
  LUX: 'au Luxembourg',
  CYP: 'à Chypre',
  MLT: 'à Malte',
  SGP: 'à Singapour',
  HKG: 'à Hong Kong',
  KAZ: 'au Kazakhstan',
  PER: 'au Pérou',
  SEN: 'au Sénégal',
  CMR: 'au Cameroun',
  CPV: 'au Cap-Vert',
  MDG: 'à Madagascar',
  VNM: 'au Vietnam',
  ARE: 'aux Émirats arabes unis',
  PHL: 'aux Philippines',
  PAK: 'au Pakistan',
  BGD: 'au Bangladesh',
  KHM: 'au Cambodge',
  LAO: 'au Laos',
  NGA: 'au Nigeria',
  KEN: 'au Kenya',
  GHA: 'au Ghana',
  QAT: 'au Qatar',
  KWT: 'au Koweït',
  BHR: 'à Bahreïn',
  OMN: 'à Oman',
  PAN: 'au Panama',
  PRY: 'au Paraguay',
  LKA: 'au Sri Lanka',
  NPL: 'au Népal',
  MUS: 'à Maurice',
  SYC: 'aux Seychelles',
  MDV: 'aux Maldives',
  MNE: 'au Monténégro',
  XKX: 'au Kosovo',
  BWA: 'au Botswana',
  GAB: 'au Gabon',
  COG: 'au Congo',
  TGO: 'au Togo',
  BEN: 'au Bénin',
  MLI: 'au Mali',
  NER: 'au Niger',
  TCD: 'au Tchad',
  BFA: 'au Burkina Faso',
  RWA: 'au Rwanda',
  BDI: 'au Burundi',
  MOZ: 'au Mozambique',
  MWI: 'au Malawi',
  LSO: 'au Lesotho',
  SLV: 'au Salvador',
  GTM: 'au Guatemala',
  HND: 'au Honduras',
  NIC: 'au Nicaragua',
  BLZ: 'au Belize',
  SUR: 'au Suriname',
  TJK: 'au Tadjikistan',
  TKM: 'au Turkménistan',
  KGZ: 'au Kirghizistan',
  MAC: 'à Macao',
  TWN: 'à Taïwan',
  BRN: 'au Brunei',
  BTN: 'au Bhoutan',
  BHS: 'aux Bahamas',
  BRB: 'à la Barbade',
  COM: 'aux Comores',
  FJI: 'aux Fidji',
};

const SHARED_MULTI_COUNTRY_CURRENCIES = new Set([
  'EUR',
  'USD',
  'XOF',
  'XAF',
  'XCD',
  'XPF',
  'DKK',
  'AUD',
  'ANG',
]);

export function formatInCountryFr(countryCode: string, countryNameFr: string): string {
  return COUNTRY_IN_FR[countryCode] ?? `en ${countryNameFr}`;
}

export function getDisplayCode(
  record: Pick<CurrencyPpaRecord, 'currencyCode' | 'countryCode' | 'alpha2'>,
  scope: CatalogScope,
): string {
  if (scope === 'countries' && SHARED_MULTI_COUNTRY_CURRENCIES.has(record.currencyCode)) {
    if (record.currencyCode === 'EUR') return `€·${record.alpha2}`;
    if (record.currencyCode === 'USD') return `$·${record.alpha2}`;
    return `${record.currencyCode}·${record.alpha2}`;
  }
  return record.currencyCode;
}

export function getSphereSigle(
  record: Pick<CurrencyPpaRecord, 'currencyCode' | 'symbol' | 'alpha2'>,
  scope: CatalogScope,
): string {
  if (scope === 'countries' && SHARED_MULTI_COUNTRY_CURRENCIES.has(record.currencyCode)) {
    if (record.currencyCode === 'EUR') return `€·${record.alpha2}`;
    if (record.currencyCode === 'USD') return `$·${record.alpha2}`;
    return `${record.symbol}·${record.alpha2}`;
  }
  return record.symbol;
}

export function matchesCountryQuery(
  record: Pick<
    CurrencyPpaRecord,
    'currencyCode' | 'countryCode' | 'alpha2' | 'countryNameFr' | 'currencyNameFr' | 'region' | 'symbol'
  >,
  rawQuery: string,
): boolean {
  const q = normalizeSearchToken(rawQuery);
  if (!q) return true;
  const haystack = normalizeSearchToken(
    `${record.currencyCode} ${record.countryCode} ${record.alpha2} ${record.countryNameFr} ${record.currencyNameFr} ${record.region} ${record.symbol}`,
  );
  if (haystack.includes(q)) return true;
  const compactQ = q.replace(/[\s'-]+/g, '');
  if (compactQ.length >= 2) {
    return haystack.replace(/[\s'-]+/g, '').includes(compactQ);
  }
  return false;
}

export interface GlobalRefScore {
  avgPouvoirDeViePct: number;
  countPlus10: number;
  countPlus50: number;
  countNegative: number;
  topDestination: RankedCurrency | null;
  toughestDestination: RankedCurrency | null;
}

const PCT_FORMATTER = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const AMOUNT_WHOLE_FORMATTER = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const AMOUNT_DEC_FORMATTER = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const RATE_0_FORMATTER = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const RATE_1_FORMATTER = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

const RATE_2_FORMATTER = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const RATE_3_FORMATTER = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
});

const RATE_4_FORMATTER = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 4,
  maximumFractionDigits: 4,
});

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function normalizeSearchToken(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function getMoodFromScore(scorePct: number): MoodDescriptor {
  const safeScore = Number.isFinite(scorePct) ? scorePct : 0;

  if (safeScore >= 30) {
    return {
      state: 'prospere',
      labelFr: 'Prospère',
      subtitleFr: "Pouvoir d'achat largement supérieur",
      accentHex: '#2EC486',
      secondaryHex: '#D4AF5F',
      intensity: clamp(safeScore / 80, 0.55, 1),
    };
  }

  if (safeScore >= 8) {
    const t = (safeScore - 8) / 22;
    return {
      state: 'croissance',
      labelFr: 'Croissance',
      subtitleFr: 'Gain notable de niveau de vie',
      accentHex: '#3FD69B',
      secondaryHex: '#4F8FF7',
      intensity: clamp(0.2 + t * 0.35, 0.2, 0.55),
    };
  }

  if (safeScore > -8) {
    return {
      state: 'equilibre',
      labelFr: 'Équilibre',
      subtitleFr: 'Parité proche de la référence',
      accentHex: '#D4AF5F',
      secondaryHex: '#4F8FF7',
      intensity: clamp((safeScore / 8) * 0.18, -0.18, 0.18),
    };
  }

  if (safeScore > -25) {
    const t = (-8 - safeScore) / 17;
    return {
      state: 'erosion',
      labelFr: 'Érosion',
      subtitleFr: "Pouvoir d'achat en retrait",
      accentHex: '#F08A4B',
      secondaryHex: '#E5534B',
      intensity: clamp(-0.2 - t * 0.38, -0.58, -0.2),
    };
  }

  if (safeScore > -65) {
    const t = (-25 - safeScore) / 40;
    return {
      state: 'tension',
      labelFr: 'Tension',
      subtitleFr: "Forte perte de pouvoir d'achat",
      accentHex: '#E5534B',
      secondaryHex: '#B92B27',
      intensity: clamp(-0.6 - t * 0.25, -0.85, -0.6),
    };
  }

  const t = (-65 - safeScore) / 35;
  return {
    state: 'effondrement',
    labelFr: 'Effondrement',
    subtitleFr: "Choc monétaire majeur · Perte critique de pouvoir d'achat",
    accentHex: '#D94A2B',
    secondaryHex: '#7A2018',
    intensity: clamp(-0.85 - t * 0.15, -1, -0.85),
  };
}

/**
 * Smooth survival/apocalypse factor in [0, 1]:
 * 0 above -60%, ramping fluidly to 1.0 at -100%.
 */
export function getSurvivalFactor(scorePct: number): number {
  if (!Number.isFinite(scorePct) || scorePct >= -60) return 0;
  return clamp((-60 - scorePct) / 40, 0, 1);
}

export function computeRankings(
  records: CurrencyPpaRecord[],
  refCountryCode: string,
): RankedCurrency[] {
  if (records.length === 0) {
    return [];
  }

  const normalizedRef = refCountryCode.trim().toUpperCase();
  const refRecord =
    records.find((r) => r.countryCode.toUpperCase() === normalizedRef) ??
    records.find((r) => r.currencyCode.toUpperCase() === normalizedRef) ??
    records.find((r) => r.countryCode === 'FRA') ??
    records[0];

  const refCpl = refRecord.liveCplUsd > 0 ? refRecord.liveCplUsd : 100;
  const refFx = refRecord.liveFxPerUsd > 0 ? refRecord.liveFxPerUsd : 1;
  const refPpp = refRecord.oecdAnnualPpp > 0 ? refRecord.oecdAnnualPpp : 1;

  const computed: RankedCurrency[] = records
    .filter((target) => target.countryCode !== refRecord.countryCode)
    .map((target) => {
      const targetCpl = target.liveCplUsd > 0 ? target.liveCplUsd : 100;
      const targetFx = target.liveFxPerUsd > 0 ? target.liveFxPerUsd : 1;
      const targetPpp = target.oecdAnnualPpp > 0 ? target.oecdAnnualPpp : 1;

      const purchasingPowerRatio = refCpl / targetCpl;
      const pouvoirDeViePct = round2((purchasingPowerRatio - 1) * 100);
      const relativePriceIndex = round2((targetCpl / refCpl) * 100);
      const equivalent1000Ref = round2(1000 * purchasingPowerRatio);

      const marketCrossRate = targetFx / refFx;
      const pppFairCrossRate = targetPpp / refPpp;
      const valuationGapPct =
        pppFairCrossRate > 0
          ? round2(((marketCrossRate - pppFairCrossRate) / pppFairCrossRate) * 100)
          : 0;

      const deltaTrendPct = round2(refRecord.oecdMomentumPct - target.oecdMomentumPct);
      const mood = getMoodFromScore(pouvoirDeViePct).state;

      return {
        ...target,
        rank: 0,
        pouvoirDeViePct,
        relativePriceIndex,
        equivalent1000Ref,
        marketCrossRate,
        pppFairCrossRate,
        valuationGapPct,
        deltaTrendPct,
        mood,
      };
    });

  computed.sort((a, b) => {
    const diff = b.pouvoirDeViePct - a.pouvoirDeViePct;
    if (diff !== 0) {
      return diff;
    }
    return a.currencyCode.localeCompare(b.currencyCode);
  });

  return computed.map((item, index) => ({
    ...item,
    rank: index + 1,
  }));
}

export function filterAndSortRankings(
  ranked: RankedCurrency[],
  filter: RankingFilter,
  sort: RankingSort,
  search: string,
  customMinPct?: number | null,
): RankedCurrency[] {
  const normalizedQuery = normalizeSearchToken(search);
  const minThreshold: number | null =
    typeof customMinPct === 'number' && Number.isFinite(customMinPct)
      ? customMinPct
      : null;

  const filtered = ranked.filter((item) => {
    switch (filter) {
      case 'plus10':
        if (item.pouvoirDeViePct < 10) return false;
        break;
      case 'plus25':
        if (item.pouvoirDeViePct < 25) return false;
        break;
      case 'plus50':
        if (item.pouvoirDeViePct < 50) return false;
        break;
      case 'positive':
        if (item.pouvoirDeViePct <= 0) return false;
        break;
      case 'negative':
        if (item.pouvoirDeViePct >= 0) return false;
        break;
      case 'all':
      default:
        break;
    }

    if (minThreshold !== null && item.pouvoirDeViePct < minThreshold) {
      return false;
    }

    if (normalizedQuery.length > 0 && !matchesCountryQuery(item, normalizedQuery)) {
      return false;
    }

    return true;
  });

  const sorted = [...filtered];

  switch (sort) {
    case 'power_asc':
      sorted.sort((a, b) => a.pouvoirDeViePct - b.pouvoirDeViePct);
      break;
    case 'trend_desc':
      sorted.sort((a, b) => b.deltaTrendPct - a.deltaTrendPct);
      break;
    case 'alpha':
      sorted.sort((a, b) =>
        a.countryNameFr.localeCompare(b.countryNameFr, 'fr', { sensitivity: 'base' }),
      );
      break;
    case 'power_desc':
    default:
      sorted.sort((a, b) => b.pouvoirDeViePct - a.pouvoirDeViePct);
      break;
  }

  return sorted;
}

export function computeGlobalRefScore(ranked: RankedCurrency[]): GlobalRefScore {
  if (ranked.length === 0) {
    return {
      avgPouvoirDeViePct: 0,
      countPlus10: 0,
      countPlus50: 0,
      countNegative: 0,
      topDestination: null,
      toughestDestination: null,
    };
  }

  let sum = 0;
  let countPlus10 = 0;
  let countPlus50 = 0;
  let countNegative = 0;
  let topDestination = ranked[0];
  let toughestDestination = ranked[0];

  for (const item of ranked) {
    sum += item.pouvoirDeViePct;
    if (item.pouvoirDeViePct >= 10) countPlus10 += 1;
    if (item.pouvoirDeViePct >= 50) countPlus50 += 1;
    if (item.pouvoirDeViePct < 0) countNegative += 1;

    if (item.pouvoirDeViePct > topDestination.pouvoirDeViePct) {
      topDestination = item;
    }
    if (item.pouvoirDeViePct < toughestDestination.pouvoirDeViePct) {
      toughestDestination = item;
    }
  }

  return {
    avgPouvoirDeViePct: round2(sum / ranked.length),
    countPlus10,
    countPlus50,
    countNegative,
    topDestination,
    toughestDestination,
  };
}

export function formatSignedPct(val: number): string {
  if (!Number.isFinite(val) || Math.abs(val) < 0.05) {
    return '0,0\u202F%';
  }
  const formattedAbs = PCT_FORMATTER.format(Math.abs(val));
  return val > 0 ? `+${formattedAbs}\u202F%` : `-${formattedAbs}\u202F%`;
}

export function formatTaxPctFr(val: number): string {
  return `${String(val).replace('.', ',')}\u202F%`;
}

export function formatCurrencyAmount(val: number, symbol: string): string {
  if (!Number.isFinite(val)) {
    return `0 ${symbol}`;
  }
  const formatter =
    Math.abs(val) >= 100 ? AMOUNT_WHOLE_FORMATTER : AMOUNT_DEC_FORMATTER;
  return `${formatter.format(val)} ${symbol}`;
}

export function formatCrossRate(val: number): string {
  if (!Number.isFinite(val)) {
    return '—';
  }
  const abs = Math.abs(val);
  if (abs >= 1000) return RATE_0_FORMATTER.format(val);
  if (abs >= 100) return RATE_1_FORMATTER.format(val);
  if (abs >= 10) return RATE_2_FORMATTER.format(val);
  if (abs >= 1) return RATE_3_FORMATTER.format(val);
  return RATE_4_FORMATTER.format(val);
}

/**
 * Computes live comparison of all currencies against Bitcoin (BTC):
 * - Local price of 1 BTC in each fiat currency
 * - Real-world PPA purchasing power of 1 BTC in each country expressed in Reference Currency basket
 * - 1-year and since-2021 purchasing power change (%) of each fiat currency against BTC
 */
export function computeBtcComparisons(
  records: CurrencyPpaRecord[],
  refCountryCode: string,
  btc: BtcMarketData,
  sort: BtcSort,
  search: string,
): BtcCurrencyComparison[] {
  const normalizedRef = refCountryCode.trim().toUpperCase();
  const refRecord =
    records.find((r) => r.countryCode.toUpperCase() === normalizedRef) ??
    records.find((r) => r.currencyCode.toUpperCase() === normalizedRef) ??
    records[0];
  if (!refRecord) return [];

  const oneBtcInRefMarket = btc.priceUsd * refRecord.liveFxPerUsd;
  const normalizedQuery = normalizeSearchToken(search);

  const items: BtcCurrencyComparison[] = records.map((rec) => {
    const btcPriceLocal = btc.priceUsd * rec.liveFxPerUsd;
    const satsPerUnitLocal = btcPriceLocal > 0 ? 100_000_000 / btcPriceLocal : 0;

    // Spending 1 BTC in `rec` country gives living standard boost = ref.liveCplUsd / rec.liveCplUsd
    const livingMultiplier =
      rec.liveCplUsd > 0 ? refRecord.liveCplUsd / rec.liveCplUsd : 1;
    const oneBtcPpaPowerInRef = oneBtcInRefMarket * livingMultiplier;
    const btcLivingPowerVsRefPct = round2((livingMultiplier - 1) * 100);

    // Historical 1 BTC price in local currency (2021 -> 2025 -> Live)
    const btcHistoryLocal: Array<{ label: string; btcPriceLocal: number }> = [];
    for (const pt of rec.history) {
      const avgBtcUsd = btc.yearlyAvgUsd[pt.year];
      if (avgBtcUsd && pt.fx > 0) {
        btcHistoryLocal.push({
          label: pt.year,
          btcPriceLocal: avgBtcUsd * pt.fx,
        });
      }
    }
    btcHistoryLocal.push({
      label: 'Live',
      btcPriceLocal,
    });

    // Fiat purchasing power change vs BTC = ((priceOld / priceLive) - 1) * 100
    // If BTC price in local currency doubled, the fiat lost -50% purchasing power vs BTC!
    const price2025 =
      btcHistoryLocal.find((h) => h.label === '2025')?.btcPriceLocal ??
      (btc.yearlyAvgUsd['2025'] ?? btc.priceUsd) * rec.oecdAnnualFx;
    const price2021 =
      btcHistoryLocal.find((h) => h.label === '2021')?.btcPriceLocal ??
      (btc.yearlyAvgUsd['2021'] ?? btc.priceUsd) * rec.oecdAnnualFx;

    const fiatVsBtc1YPct =
      btcPriceLocal > 0 && price2025 > 0
        ? round2(((price2025 / btcPriceLocal) - 1) * 100)
        : 0;
    const fiatVsBtcSince2021Pct =
      btcPriceLocal > 0 && price2021 > 0
        ? round2(((price2021 / btcPriceLocal) - 1) * 100)
        : 0;

    return {
      record: rec,
      rank: 0,
      btcPriceLocal,
      satsPerUnitLocal,
      oneBtcPpaPowerInRef,
      btcLivingPowerVsRefPct,
      fiatVsBtc1YPct,
      fiatVsBtcSince2021Pct,
      btcHistoryLocal,
    };
  });

  const filtered = normalizedQuery
    ? items.filter((item) => matchesCountryQuery(item.record, normalizedQuery))
    : items;

  switch (sort) {
    case 'vs_btc_1y_desc':
      filtered.sort((a, b) => b.fiatVsBtc1YPct - a.fiatVsBtc1YPct);
      break;
    case 'vs_btc_2021_desc':
      filtered.sort((a, b) => b.fiatVsBtcSince2021Pct - a.fiatVsBtcSince2021Pct);
      break;
    case 'price_asc':
      filtered.sort((a, b) => a.btcPriceLocal - b.btcPriceLocal);
      break;
    case 'btc_ppa_desc':
    default:
      filtered.sort((a, b) => b.btcLivingPowerVsRefPct - a.btcLivingPowerVsRefPct);
      break;
  }

  return filtered.map((item, idx) => ({ ...item, rank: idx + 1 }));
}
