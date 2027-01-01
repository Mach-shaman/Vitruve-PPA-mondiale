export type MoodState =
  | 'prospere'
  | 'croissance'
  | 'equilibre'
  | 'erosion'
  | 'tension'
  | 'effondrement';

export type CharacterGender = 'homme' | 'femme';

export type CenterpieceMode = 'globe' | 'goldcore' | 'vitruve';

export type ThemeMode = 'dark' | 'light';

export type EconomicRegime =
  | 'normal'
  | 'inflation'
  | 'hyperinflation'
  | 'deflation'
  | 'stagflation'
  | 'recession';

export interface QuarterlyGdpPoint {
  period: string; // e.g. "2026-Q3"
  value: number;  // Q/Q volume change (%)
}

export interface CountryMacroData {
  /** Annual Consumer Price Inflation YoY (%) */
  inflationYoYPct: number | null;
  inflationPeriod: string;
  inflationSource: 'OCDE' | 'FMI' | 'BM';
  /** Annual Real GDP Growth YoY (%) */
  gdpGrowthPct: number | null;
  gdpPeriod: string;
  gdpSource: 'FMI' | 'BM';
  /** Latest official quarterly GDP volume changes Q/Q (%) from OECD QNA, Eurostat, or IMF QNEA */
  quarterlyGdp?: QuarterlyGdpPoint[];
  /** Official source providing the quarterly GDP series */
  quarterlyGdpSource?: 'OCDE' | 'Eurostat' | 'FMI';
  /** General Government Gross Debt (% of GDP) from IMF WEO */
  publicDebtPctGdp?: number | null;
  publicDebtPeriod?: string;
  /** IMF Special Drawing Rights (DTS / XDR) Holdings in billions of SDR */
  sdrHoldingsBn?: number | null;
  /** IMF Net Cumulative SDR Allocations in billions of SDR */
  sdrAllocationBn?: number | null;
  /** Ratio of SDR Holdings to Allocation (%) */
  sdrRatioPct?: number | null;
  /** Latest monthly IMF Fund Accounts period (e.g. "2026-11") */
  sdrPeriod?: string;
}

export interface MacroRegimeDataset {
  byCountry: Record<string, CountryMacroData>;
  oecdLive: boolean;
  oecdQnaLive: boolean;
  imfLive: boolean;
  imfQneaLive: boolean;
  imfSdrLive: boolean;
  eurostatLive: boolean;
  wbLive: boolean;
  updatedAt: string;
}

export type CameraPreset = 'vitruve' | 'neurones' | 'visage';

export type RankingFilter = 'all' | 'plus10' | 'plus25' | 'plus50' | 'positive' | 'negative';

export type RankingSort = 'power_desc' | 'power_asc' | 'trend_desc' | 'alpha';

export type PanelView = 'ppa' | 'reality' | 'inflation' | 'commodities' | 'tax' | 'visas' | 'cbdc' | 'btc';

export type ShortStayAccessType =
  | 'home'
  | 'visa_free'
  | 'eta'
  | 'voa'
  | 'e_visa'
  | 'visa_required'
  | 'no_admission';

export interface ShortStayVisaRule {
  access: ShortStayAccessType;
  days: number | null;
  labelFr: string;
  shortLabelFr: string;
  sourceInheritedFrom?: string;
}

export type LongStayVisaCategory =
  | 'digital_nomad'
  | 'retiree_passive'
  | 'golden_investor'
  | 'work_skilled'
  | 'entrepreneur_freelance'
  | 'student_whv';

export interface VisaProgram {
  id: string;
  category: LongStayVisaCategory;
  nameFr: string;
  officialCode?: string;
  durationFr: string;
  thresholdFr: string;
  minMonthlyEur?: number | null;
  minInvestmentEur?: number | null;
  workRightsFr: string;
  prPathFr: string;
  noteFr: string;
}

export interface CountryVisaProfile {
  officialPortalUrl?: string;
  summaryFr: string;
  hasDigitalNomad: boolean;
  hasRetireePassive: boolean;
  hasGoldenInvestor: boolean;
  hasWhv: boolean;
  prYearsFr: string;
  programs: VisaProgram[];
}

export type TaxSystemType =
  | 'zero'
  | 'territorial'
  | 'remittance'
  | 'worldwide'
  | 'citizenship';

export type ForeignIncomeRule =
  | 'exempt'
  | 'remittance_only'
  | 'special_regime'
  | 'taxed';

export interface CountryTaxInfo {
  system: TaxSystemType;
  foreignIncome: ForeignIncomeRule;
  /** Short answer to "Revenus internationaux taxés ?" */
  foreignIncomeLabelFr: string;
  /** Top Personal Income Tax rate (%) for local/taxable income */
  pitTopPct: number;
  /** Statutory Corporate Income Tax rate (%) */
  citPct: number;
  /** Standard VAT / GST rate (%) */
  vatPct: number;
  /** Short Capital Gains summary (e.g. "0 %", "30 % PFU", "15–20 %") */
  capitalGainsFr: string;
  /** Standard tax residency threshold (e.g. "183 j/an", "60 j (règle spéciale)") */
  residencyRuleFr: string;
  /** Plain-French 2026 summary specifically for expats & foreign income */
  expatNoteFr: string;
}

export type CbdcStatus =
  | 'launched'
  | 'pilot'
  | 'development'
  | 'research'
  | 'cancelled'
  | 'none';

export type CbdcScope = 'retail' | 'wholesale' | 'both' | 'none';

export interface CountryCbdcInfo {
  status: CbdcStatus;
  scope: CbdcScope;
  projectNameFr: string;
  centralBankFr: string;
  /** Target or actual launch timeline (e.g. "Pilote S2 2027 · Sortie ~2029", "Lancé sept. 2026") */
  timelineFr: string;
  /** Short year/horizon badge for compact display (e.g. "2029", "2026", "Interdit") */
  targetBadge: string;
  summaryFr: string;
}

export type RealityHolding = 'fiat' | 'gold' | 'pair';

/** Start year for the Reality tab (any year from 1999 up to current year 2026) */
export type RealityPeriod = number;

export type InflationStrategy = 'cash' | 'livretA' | 'gold' | 'btc';

export type CommodityCategory = 'index' | 'energie' | 'alimentation' | 'metaux' | 'tech';

/** Start year (1999..2026) or trailing 1-year ('1y') window for Commodities & Hardware */
export type CommodityPeriodPreset = number | '1y';

export interface CommodityCatalogItem {
  id: string;
  nameFr: string;
  shortFr: string;
  category: CommodityCategory;
  isIndex: boolean;
  unitLabelFr: string;
  /** Factor converting raw IMF USD value to clear metric unit (e.g. cents/lb -> USD/kg) */
  unitScale: number;
  /** Optional generation / best-seller model lineage (used for tech hardware benchmarks) */
  modelsNoteFr?: string;
  /** Optional source label overriding IMF PCPS for non-IMF market series */
  sourceLabelFr?: string;
}

export interface CommodityRecord {
  id: string;
  nameFr: string;
  shortFr: string;
  category: CommodityCategory;
  isIndex: boolean;
  unitLabelFr: string;
  latestValueUsd: number;
  prevYearValueUsd: number;
  latestPeriod: string;
  isSpotLive: boolean;
  change24hPct: number | null;
  yearlyUsd: Record<number, number>;
  modelsNoteFr?: string;
  sourceLabelFr?: string;
}

export interface CommoditiesDataset {
  records: CommodityRecord[];
  imfLive: boolean;
  goldSpotLive: boolean;
  goldSpotUsd: number;
  latestPeriod: string;
  updatedAt: string;
}

export type CatalogScope = 'currencies' | 'countries';

export type PpaDataSource = 'oecd' | 'worldbank';

export type BtcSort = 'btc_ppa_desc' | 'vs_btc_1y_desc' | 'vs_btc_2021_desc' | 'price_asc';

export interface BtcMarketData {
  priceUsd: number;
  change24hPct: number;
  yearlyAvgUsd: Record<string, number>;
  source: 'binance' | 'coinbase' | 'snapshot';
  updatedAt: string;
}

export interface BtcCurrencyComparison {
  record: CurrencyPpaRecord;
  rank: number;
  /** Live market price of 1 BTC in this currency */
  btcPriceLocal: number;
  /** Satoshis per 1 unit of this local currency */
  satsPerUnitLocal: number;
  /** Real-world purchasing power of 1 BTC in this country expressed in Reference Currency domestic basket */
  oneBtcPpaPowerInRef: number;
  /** Real-world living standard advantage (%) of spending BTC here vs Reference country */
  btcLivingPowerVsRefPct: number;
  /** 1-year fiat purchasing power change (%) vs BTC (negative = fiat lost value vs BTC) */
  fiatVsBtc1YPct: number;
  /** Multi-year (since 2021) fiat purchasing power change (%) vs BTC */
  fiatVsBtcSince2021Pct: number;
  /** Historical 1 BTC price in local currency (2021 -> 2025 -> Live) */
  btcHistoryLocal: Array<{ label: string; btcPriceLocal: number }>;
}

export interface HistoricalPoint {
  year: string;
  ppp: number; // National currency per USD
  fx: number;  // Market exchange rate per USD
  cplUsd: number; // Comparative Price Level vs USD=100
}

export interface CurrencyPpaRecord {
  currencyCode: string;     // ISO 4217 e.g. EUR, USD, JPY, CHF
  countryCode: string;      // ISO 3166-1 alpha-3 e.g. FRA, USA, JPN, CHE (unique key)
  alpha2: string;           // ISO 3166-1 alpha-2 e.g. FR, US, JP, PT
  currencyNameFr: string;   // e.g. "Euro (Zone Euro)" or "Euro (Portugal)"
  countryNameFr: string;    // e.g. "France", "Portugal"
  symbol: string;           // e.g. "€", "$", "¥", "CHF"
  region: 'Europe' | 'Amériques' | 'Asie-Pacifique' | 'Moyen-Orient & Afrique';
  oecdMember: boolean;
  dataSource: PpaDataSource;
  /** True for each unique-currency representative (shown in 'Devises' mode) */
  isPrimaryCurrencyRep: boolean;
  /** Official OECD Monthly Comparative Price Level (USA = 100) if available */
  oecdMonthlyCplUsd: number | null;
  oecdMonthlyPeriod: string | null;
  /** Latest OECD Annual PPP (Household Consumption or GDP, national currency per USD) */
  oecdAnnualPpp: number;
  oecdAnnualYear: string;
  /** OECD Annual Exchange Rate (national currency per USD) */
  oecdAnnualFx: number;
  /** Live Spot FX Rate (national currency per USD) */
  liveFxPerUsd: number;
  /**
   * Real-time Comparative Price Level (USA = 100):
   * Derived from live FX + OECD PPP, calibrated against OECD Monthly CPL.
   */
  liveCplUsd: number;
  /** Previous period CPL (USA = 100) to compute real purchasing power momentum */
  previousCplUsd: number;
  /** Annualized local purchasing power momentum (%) */
  oecdMomentumPct: number;
  /** Multi-year history from OECD Table 4 */
  history: HistoricalPoint[];
}

export interface RankedCurrency extends CurrencyPpaRecord {
  rank: number;
  /**
   * Relative Living Standard / Purchasing Power Gain (%) when holding the Reference Currency
   * and spending in this target currency's economy.
   * Formula: ((ref.liveCplUsd / target.liveCplUsd) - 1) * 100
   * Positive (+50%) => +50% more purchasing power / living standard!
   * Negative (-25%) => -25% less purchasing power!
   */
  pouvoirDeViePct: number;
  /** Price level of target economy relative to Reference = 100 */
  relativePriceIndex: number;
  /** Equivalent living standard value of 1,000 units of reference currency */
  equivalent1000Ref: number;
  /** Live market exchange rate: 1 REF = X TARGET */
  marketCrossRate: number;
  /** Implied OECD PPP fair exchange rate: 1 REF = X TARGET */
  pppFairCrossRate: number;
  /** Undervaluation (+) or overvaluation (-) of target currency vs Reference */
  valuationGapPct: number;
  /** Recent purchasing power change (%) of Reference vs Target */
  deltaTrendPct: number;
  /** Mood evoked by this pair or level */
  mood: MoodState;
}

export interface DataSourceMetadata {
  status: 'live' | 'hybrid' | 'snapshot';
  oecdMonthlyPeriod: string;
  oecdAnnualYear: string;
  worldBankYear: string;
  fxUpdatedAt: string;
  fetchedAt: string;
  oecdMonthlyLive: boolean;
  oecdAnnualLive: boolean;
  worldBankLive: boolean;
  fxLive: boolean;
  totalCurrencies: number;
  errorNote?: string;
}

export interface PpaDataset {
  records: CurrencyPpaRecord[];
  btc: BtcMarketData;
  meta: DataSourceMetadata;
}

export interface MoodDescriptor {
  state: MoodState;
  labelFr: string;
  subtitleFr: string;
  accentHex: string;
  secondaryHex: string;
  /** Normalized intensity in [-1, 1] for 3D morphing */
  intensity: number;
}
