export type CrsStatus = 'active' | 'committed' | 'none';
export type FatcaStatus = 'origin' | 'iga1' | 'iga2' | 'none';
export type TaxTransparencyFilter = 'all' | 'crs' | 'non_crs' | 'fatca' | 'neither';

export interface CountryTaxTransparency {
  crs: CrsStatus;
  /** Optional target year for committed jurisdictions (e.g. 2028) */
  crsNoteFr: string;
  fatca: FatcaStatus;
  fatcaNoteFr: string;
}

/**
 * Official OECD Common Reporting Standard (CRS / AEOI) active participating jurisdictions
 * (first exchanges completed through 2025/2026).
 */
const CRS_ACTIVE = new Set<string>([
  // Europe (EU27 + EEA + UK + CH + microstates + Balkans/East participating)
  'FRA', 'DEU', 'ITA', 'ESP', 'NLD', 'BEL', 'AUT', 'PRT', 'GRC', 'IRL',
  'FIN', 'LUX', 'SVK', 'SVN', 'EST', 'LVA', 'LTU', 'CYP', 'HRV', 'MLT', 'BGR',
  'GBR', 'CHE', 'NOR', 'SWE', 'DNK', 'ISL', 'POL', 'CZE', 'HUN', 'ROU',
  'AND', 'SMR', 'FRO', 'GRL', 'ALB', 'MNE', 'TUR', 'RUS', 'GEO', 'UKR', 'MDA', 'ARM',
  // Americas & Caribbean
  'CAN', 'MEX', 'BRA', 'ARG', 'CHL', 'COL', 'CRI', 'PER', 'URY', 'PAN', 'ECU',
  'ABW', 'AIA', 'ATG', 'BHS', 'BRB', 'BLZ', 'BMU', 'CYM', 'CUW', 'DMA', 'GRD',
  'JAM', 'KNA', 'LCA', 'MSR', 'SXM', 'TCA', 'TTO', 'VCT', 'VGB',
  // Asia-Pacific
  'AUS', 'NZL', 'JPN', 'KOR', 'CHN', 'HKG', 'MAC', 'SGP', 'IND', 'IDN', 'MYS',
  'THA', 'BRN', 'KAZ', 'AZE', 'MDV', 'PAK', 'VUT', 'WSM', 'NCL', 'PYF', 'NRU',
  // Middle East & Africa
  'ISR', 'ARE', 'SAU', 'QAT', 'KWT', 'BHR', 'OMN', 'JOR', 'LBN',
  'ZAF', 'MAR', 'MUS', 'SYC', 'GHA', 'NGA', 'KEN', 'RWA', 'SEN', 'CMR',
]);

/**
 * Jurisdictions officially committed to future CRS first exchanges (2027-2028)
 */
const CRS_COMMITTED: Record<string, string> = {
  TUN: 'Engagé (2028)',
  PRY: 'Engagé (2027)',
  MNG: 'Engagé (2027)',
  UGA: 'Engagé (2027)',
  BWA: 'Engagé (2027)',
  CPV: 'Engagé (2027)',
  PHL: 'Engagé (2028)',
  BEN: 'Engagé (2027)',
  BFA: 'Engagé (2027)',
  TGO: 'Engagé (2027)',
};

/**
 * US Domestic / Territories (FATCA origin jurisdiction)
 */
const FATCA_ORIGIN = new Set<string>(['USA', 'PRI', 'GUM', 'VIR', 'ASM', 'MNP']);

/**
 * Official US Treasury FATCA Model 2 IGA jurisdictions
 * (Financial institutions report directly to IRS under IGA framework).
 */
const FATCA_IGA2 = new Set<string>([
  'AUT', 'BMU', 'CHL', 'HKG', 'JPN', 'MAC', 'MDA', 'SMR', 'IRQ', 'NIC', 'PRY', 'TWN',
]);

/**
 * Official US Treasury FATCA Model 1 IGA jurisdictions
 * (Financial institutions report to local tax authority -> automatic exchange with IRS).
 * Note: Switzerland signed transition agreement from Model 2 to Model 1.
 */
const FATCA_IGA1 = new Set<string>([
  // Europe
  'FRA', 'DEU', 'ITA', 'ESP', 'NLD', 'BEL', 'PRT', 'GRC', 'IRL', 'FIN',
  'LUX', 'SVK', 'SVN', 'EST', 'LVA', 'LTU', 'CYP', 'HRV', 'MLT', 'BGR',
  'GBR', 'CHE', 'NOR', 'SWE', 'DNK', 'ISL', 'POL', 'CZE', 'HUN', 'ROU',
  'GRL', 'SRB', 'MNE', 'TUR', 'GEO', 'UKR', 'BLR', 'XKX', 'AZE',
  // Americas & Caribbean
  'CAN', 'MEX', 'BRA', 'COL', 'CRI', 'PER', 'PAN', 'DOM', 'HND', 'BRB',
  'BHS', 'CYM', 'VGB', 'TCA', 'CUW', 'JAM', 'TTO', 'ATG', 'DMA', 'GRD',
  'KNA', 'LCA', 'VCT', 'AIA', 'MSR', 'GUY',
  // Asia-Pacific
  'AUS', 'NZL', 'KOR', 'CHN', 'SGP', 'IND', 'IDN', 'MYS', 'THA', 'VNM',
  'PHL', 'KHM', 'UZB', 'TKM', 'KAZ',
  // Middle East & Africa
  'ISR', 'ARE', 'SAU', 'QAT', 'KWT', 'BHR', 'ZAF', 'MUS', 'SYC', 'DZA',
  'TUN', 'AGO', 'CPV', 'BWA', 'GHA',
]);

export function getCountryTaxTransparency(countryCode: string): CountryTaxTransparency {
  const code = countryCode.trim().toUpperCase();

  let crs: CrsStatus = 'none';
  let crsNoteFr = "Hors échange automatique CRS (OCDE)";
  if (CRS_ACTIVE.has(code)) {
    crs = 'active';
    crsNoteFr = "Échange bancaire automatique OCDE (CRS) actif";
  } else if (CRS_COMMITTED[code]) {
    crs = 'committed';
    crsNoteFr = `CRS ${CRS_COMMITTED[code]} (OCDE)`;
  } else if (code === 'USA') {
    crs = 'none';
    crsNoteFr = "Non signataire CRS (les USA appliquent FATCA à la place)";
  } else if (code === 'TWN') {
    crs = 'none';
    crsNoteFr = "CRS bilatéral limité (Japon, Australie, UK) · hors échange automatique UE/France";
  }

  let fatca: FatcaStatus = 'none';
  let fatcaNoteFr = "Sans accord d'État IGA (les banques peuvent déclarer directement à l'IRS)";
  if (FATCA_ORIGIN.has(code)) {
    fatca = 'origin';
    fatcaNoteFr = "Juridiction émettrice de la loi FATCA (États-Unis)";
  } else if (FATCA_IGA1.has(code)) {
    fatca = 'iga1';
    fatcaNoteFr = "Accord FATCA Modèle 1 (banques → fisc local → IRS)";
  } else if (FATCA_IGA2.has(code)) {
    fatca = 'iga2';
    fatcaNoteFr = "Accord FATCA Modèle 2 (banques → IRS en direct)";
  }

  return { crs, crsNoteFr, fatca, fatcaNoteFr };
}

export function getCrsShortBadge(crs: CrsStatus, countryCode: string): string {
  if (crs === 'active') return 'CRS';
  if (crs === 'committed') return CRS_COMMITTED[countryCode.toUpperCase()]?.includes('2028') ? 'CRS 28' : 'CRS 27';
  return 'Hors CRS';
}

export function getFatcaShortBadge(fatca: FatcaStatus): string {
  if (fatca === 'origin') return 'FATCA US';
  if (fatca === 'iga1') return 'FATCA M1';
  if (fatca === 'iga2') return 'FATCA M2';
  return 'Sans IGA';
}

export function matchesTaxTransparencyFilter(
  countryCode: string,
  filter: TaxTransparencyFilter,
): boolean {
  if (filter === 'all') return true;
  const info = getCountryTaxTransparency(countryCode);
  const isCrs = info.crs === 'active';
  const isFatca = info.fatca === 'iga1' || info.fatca === 'iga2' || info.fatca === 'origin';
  switch (filter) {
    case 'crs':
      return isCrs;
    case 'non_crs':
      return !isCrs;
    case 'fatca':
      return isFatca;
    case 'neither':
      return !isCrs && !isFatca;
    default:
      return true;
  }
}
