export type SwiftStatus = 'active' | 'restricted' | 'disconnected';
export type BricsStatus = 'member' | 'partner' | 'none';
export type CipsStatus = 'direct' | 'indirect' | 'none';

export type BankingNetworkFilter =
  | 'all'
  | 'brics'
  | 'cips'
  | 'sepa'
  | 'spfs'
  | 'mbridge'
  | 'swift_restricted';

export interface CountryBankingNetworks {
  swift: SwiftStatus;
  swiftLabelFr: string;
  brics: BricsStatus;
  bricsLabelFr: string | null;
  cips: CipsStatus;
  cipsLabelFr: string | null;
  spfs: boolean;
  sepa: boolean;
  mbridge: boolean;
  regionalRail: string | null;
  summaryFr: string;
}

/**
 * Pure static ISO-3 lookup tables (2025-2026 geopolitical banking & payment rails)
 * Parsed both by Vite frontend and server/vitruve-data.mjs (MCP/CLI).
 */
export const BANKING_NETWORK_DATA: {
  swiftDisconnected: readonly string[];
  swiftRestricted: readonly string[];
  bricsMembers: readonly string[];
  bricsPartners: readonly string[];
  cipsDirect: readonly string[];
  spfsConnected: readonly string[];
  sepaMembers: readonly string[];
  mbridgeMembers: readonly string[];
  regionalRails: Record<string, string>;
} = {
  // Countries completely cut off from SWIFT
  swiftDisconnected: ['IRN', 'PRK'],
  // Countries with major banks excluded from SWIFT or heavy international banking sanctions
  swiftRestricted: [
    'RUS', 'BLR', 'SYR', 'CUB', 'AFG', 'VEN', 'MMR', 'SDN', 'YEM', 'LBY', 'SOM',
  ],
  // 11 BRICS+ Full Member States (2025-2026, incl. Indonesia Jan 2025 & Saudi Arabia)
  bricsMembers: [
    'BRA', 'RUS', 'IND', 'CHN', 'ZAF', 'EGY', 'ETH', 'IRN', 'ARE', 'SAU', 'IDN',
  ],
  // 10 Official BRICS Partner Countries (Kazan 2024 -> 2025/2026)
  bricsPartners: [
    'BLR', 'BOL', 'CUB', 'KAZ', 'MYS', 'NGA', 'THA', 'UGA', 'UZB', 'VNM',
  ],
  // Key hubs & countries with Direct CIPS (China Cross-Border Interbank Payment System) participants / RMB clearing
  cipsDirect: [
    'CHN', 'HKG', 'MAC', 'TWN', 'SGP', 'GBR', 'DEU', 'FRA', 'LUX', 'CHE',
    'NLD', 'BEL', 'ITA', 'ESP', 'HUN', 'SRB', 'JPN', 'KOR', 'AUS', 'NZL',
    'CAN', 'USA', 'RUS', 'ARE', 'SAU', 'QAT', 'KWT', 'TUR', 'ZAF', 'BRA',
    'ARG', 'CHL', 'MYS', 'THA', 'IDN', 'VNM', 'KHM', 'LAO', 'KAZ', 'PAK',
    'EGY', 'NGA', 'MUS', 'IND',
  ],
  // Countries with banks connected to Russia's SPFS messaging system (~24 countries)
  spfsConnected: [
    'RUS', 'BLR', 'KAZ', 'ARM', 'KGZ', 'TJK', 'UZB', 'AZE', 'IRN', 'CHN',
    'IND', 'CUB', 'VEN', 'SYR', 'TUR', 'ARE', 'EGY', 'ETH', 'THA', 'VNM',
    'MNG', 'SRB', 'GEO', 'MDA',
  ],
  // 41 SEPA (Single Euro Payments Area) countries in 2026 (EU27 + EEA + UK/CH/Microstates + 2025/26 Balkans/Moldova)
  sepaMembers: [
    'FRA', 'DEU', 'ITA', 'ESP', 'NLD', 'BEL', 'AUT', 'PRT', 'GRC', 'IRL',
    'FIN', 'LUX', 'SVK', 'SVN', 'EST', 'LVA', 'LTU', 'CYP', 'HRV', 'MLT',
    'BGR', 'POL', 'CZE', 'HUN', 'ROU', 'SWE', 'DNK',
    'NOR', 'ISL', 'LIE', 'CHE', 'GBR', 'MCO', 'SMR', 'AND', 'VAT',
    'ALB', 'MNE', 'MKD', 'MDA', 'SRB',
  ],
  // Project mBridge wholesale multi-CBDC cross-border platform (MVP active participants)
  mbridgeMembers: ['CHN', 'HKG', 'THA', 'ARE', 'SAU'],
  // Notable regional / national instant or cross-border payment rails
  regionalRails: {
    USA: 'Fedwire / FedNow / CHIPS',
    CAN: 'Lynx / Interac',
    MEX: 'SPEI',
    BRA: 'Pix / BRICS Pay',
    ARG: 'Transferencias 3.0',
    GBR: 'CHAPS / Faster Payments',
    CHE: 'SIC / euroSIC',
    RUS: 'SPFS / Mir / SBP',
    BLR: 'BISS / Mir',
    CHN: 'CIPS / CNAPS / mBridge',
    HKG: 'FPS / CIPS / mBridge',
    SGP: 'FAST / PayNow / Nexus',
    JPN: 'Zengin / BOJ-NET',
    KOR: 'BOK-Wire+ / Open Banking',
    IND: 'UPI International / SFMS',
    IDN: 'BI-FAST / QRIS Cross-Border',
    MYS: 'DuitNow / Nexus',
    THA: 'PromptPay / mBridge / Nexus',
    PHL: 'InstaPay / PESONet',
    VNM: 'NAPAS 247',
    AUS: 'NPP (Osko)',
    NZL: 'ESAS / Payments NZ',
    ARE: 'Aani / Buna / mBridge',
    SAU: 'Sarie / Buna / mBridge',
    QAT: 'QIPS / Buna',
    BHR: 'Fawri+ / Buna',
    KWT: 'KASSIP / Buna',
    OMN: 'MPCSS / Buna',
    JOR: 'CliQ / Buna',
    EGY: 'InstaPay / Buna / PAPSS',
    MAR: 'SRBM / Buna / PAPSS',
    TUN: 'Buna / PAPSS',
    ZAF: 'PayShap / SADC-RTGS / PAPSS',
    NGA: 'NIP / PAPSS',
    GHA: 'GhIPSS / PAPSS',
    KEN: 'PesaLink / PAPSS',
    RWA: 'RIPPS / PAPSS',
    UGA: 'PAPSS',
    ZMB: 'PAPSS',
    ZWE: 'PAPSS',
    TUR: 'FAST / EFT',
    ISR: 'ZAHAV',
    IRN: 'Shetab / SEPAM',
    KAZ: 'KISC / Mir',
    ARM: 'ArCa / Mir',
    CUB: 'Mir',
    VEN: 'Mir / Pago Móvil',
    PER: 'UPI / CCE',
    LKA: 'LankaPay / UPI',
    NPL: 'Fonepay / UPI',
    MUS: 'MauCAS / UPI',
  },
};

const SWIFT_DISCONNECTED = new Set<string>(BANKING_NETWORK_DATA.swiftDisconnected);
const SWIFT_RESTRICTED = new Set<string>(BANKING_NETWORK_DATA.swiftRestricted);
const BRICS_MEMBERS = new Set<string>(BANKING_NETWORK_DATA.bricsMembers);
const BRICS_PARTNERS = new Set<string>(BANKING_NETWORK_DATA.bricsPartners);
const CIPS_DIRECT = new Set<string>(BANKING_NETWORK_DATA.cipsDirect);
const SPFS_CONNECTED = new Set<string>(BANKING_NETWORK_DATA.spfsConnected);
const SEPA_MEMBERS = new Set<string>(BANKING_NETWORK_DATA.sepaMembers);
const MBRIDGE_MEMBERS = new Set<string>(BANKING_NETWORK_DATA.mbridgeMembers);

export function getCountryBankingNetworks(countryCode: string): CountryBankingNetworks {
  const code = countryCode.trim().toUpperCase();

  let swift: SwiftStatus = 'active';
  let swiftLabelFr = 'SWIFT';
  if (SWIFT_DISCONNECTED.has(code)) {
    swift = 'disconnected';
    swiftLabelFr = 'Hors SWIFT';
  } else if (SWIFT_RESTRICTED.has(code)) {
    swift = 'restricted';
    swiftLabelFr = 'SWIFT restreint';
  }

  let brics: BricsStatus = 'none';
  let bricsLabelFr: string | null = null;
  if (BRICS_MEMBERS.has(code)) {
    brics = 'member';
    bricsLabelFr = 'BRICS+';
  } else if (BRICS_PARTNERS.has(code)) {
    brics = 'partner';
    bricsLabelFr = 'Partenaire BRICS';
  }

  let cips: CipsStatus = 'none';
  let cipsLabelFr: string | null = null;
  if (CIPS_DIRECT.has(code)) {
    cips = 'direct';
    cipsLabelFr = 'CIPS direct';
  } else if (swift !== 'disconnected' && code !== 'PRK') {
    cips = 'indirect';
    cipsLabelFr = 'CIPS indirect';
  }

  const spfs = SPFS_CONNECTED.has(code);
  const sepa = SEPA_MEMBERS.has(code);
  const mbridge = MBRIDGE_MEMBERS.has(code);
  const regionalRail = BANKING_NETWORK_DATA.regionalRails[code] ?? null;

  // Build concise, factual 1-line geopolitical summary in French
  const parts: string[] = [];
  if (swift === 'disconnected') {
    parts.push('Banques déconnectées du réseau SWIFT (sanctions internationales)');
  } else if (swift === 'restricted') {
    if (code === 'RUS' || code === 'BLR') {
      parts.push('Grandes banques exclues de SWIFT (sanctions UE/US)');
    } else {
      parts.push('Accès SWIFT fortement restreint par des sanctions bancaires');
    }
  } else {
    parts.push('Réseau interbancaire SWIFT actif');
  }

  if (sepa) {
    parts.push('zone SEPA (virements EUR directs)');
  }
  if (brics === 'member') {
    parts.push('membre BRICS+ (initiative BRICS Pay en devises locales)');
  } else if (brics === 'partner') {
    parts.push('État partenaire BRICS+');
  }
  if (cips === 'direct') {
    parts.push('compensation directe CIPS (RMB)');
  }
  if (spfs) {
    parts.push('banques connectées au réseau russe SPFS');
  }
  if (mbridge) {
    parts.push('participant mBridge (multi-MNBC)');
  }
  if (regionalRail && !sepa) {
    parts.push(`rail régional ${regionalRail}`);
  }

  const summaryFr = `${parts.join(' · ')}.`;

  return {
    swift,
    swiftLabelFr,
    brics,
    bricsLabelFr,
    cips,
    cipsLabelFr,
    spfs,
    sepa,
    mbridge,
    regionalRail,
    summaryFr,
  };
}

export function matchesBankingNetworkFilter(
  countryCode: string,
  filter: BankingNetworkFilter,
): boolean {
  if (filter === 'all') return true;
  const net = getCountryBankingNetworks(countryCode);
  switch (filter) {
    case 'brics':
      return net.brics === 'member' || net.brics === 'partner';
    case 'cips':
      return net.cips === 'direct';
    case 'sepa':
      return net.sepa;
    case 'spfs':
      return net.spfs;
    case 'mbridge':
      return net.mbridge;
    case 'swift_restricted':
      return net.swift !== 'active';
    default:
      return true;
  }
}
