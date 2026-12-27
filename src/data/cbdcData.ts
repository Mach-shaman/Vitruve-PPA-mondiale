import type { CbdcScope, CbdcStatus, CountryCbdcInfo } from '../types/ppa';

export interface CbdcStatusMeta {
  id: CbdcStatus;
  labelFr: string;
  shortLabelFr: string;
  dotHex: string;
  pillClass: string;
  sortOrder: number;
}

export const CBDC_STATUS_META: Record<CbdcStatus, CbdcStatusMeta> = {
  launched: {
    id: 'launched',
    labelFr: 'Lancée',
    shortLabelFr: 'Lancée',
    dotHex: '#E5534B',
    pillClass: 'border-[#E5534B]/45 bg-[#E5534B]/15 text-[#F27972]',
    sortOrder: 0,
  },
  pilot: {
    id: 'pilot',
    labelFr: 'Pilote actif',
    shortLabelFr: 'Pilote',
    dotHex: '#F59E0B',
    pillClass: 'border-[#F59E0B]/45 bg-[#F59E0B]/14 text-[#F7B955]',
    sortOrder: 1,
  },
  development: {
    id: 'development',
    labelFr: 'En projet',
    shortLabelFr: 'En projet',
    dotHex: '#4F8FF7',
    pillClass: 'border-[#4F8FF7]/45 bg-[#4F8FF7]/14 text-[#8AB8FF]',
    sortOrder: 2,
  },
  research: {
    id: 'research',
    labelFr: 'Recherche',
    shortLabelFr: 'Recherche',
    dotHex: '#9AA5B4',
    pillClass: 'border-white/20 bg-white/[0.06] text-[#9AA5B4]',
    sortOrder: 3,
  },
  cancelled: {
    id: 'cancelled',
    labelFr: 'Interdite / En pause',
    shortLabelFr: 'Interdite / Pause',
    dotHex: '#2EC486',
    pillClass: 'border-[#2EC486]/45 bg-[#2EC486]/14 text-[#2EC486]',
    sortOrder: 4,
  },
  none: {
    id: 'none',
    labelFr: 'Aucun projet actif',
    shortLabelFr: 'Aucun projet',
    dotHex: '#64748B',
    pillClass: 'border-white/10 bg-white/[0.03] text-[#9AA5B4]/75',
    sortOrder: 5,
  },
};

export const CBDC_SCOPE_LABEL: Record<CbdcScope, string> = {
  retail: 'Détail (grand public)',
  wholesale: 'Gros (banques)',
  both: 'Détail + Gros',
  none: '—',
};

const EUROZONE_DIGITAL_EURO: CountryCbdcInfo = {
  status: 'development',
  scope: 'both',
  projectNameFr: 'Euro numérique (BCE) & Pontes',
  centralBankFr: 'Banque Centrale Européenne (BCE)',
  timelineFr: 'Pilote 12 mois prévu S2 2027 → Sortie grand public visée ~2029',
  targetBadge: '~2029',
  summaryFr:
    'Phase de préparation avancée et négociations législatives UE. Un pilote grand public de 12 mois avec 36 prestataires démarre fin 2027 avant une éventuelle mise en circulation en 2029.',
};

const EUROZONE_ISO3 = [
  'FRA', 'DEU', 'ITA', 'ESP', 'NLD', 'BEL', 'AUT', 'PRT', 'GRC', 'IRL',
  'FIN', 'LUX', 'SVK', 'SVN', 'EST', 'LVA', 'LTU', 'CYP', 'HRV', 'MLT', 'BGR',
];

const DIRECT_CBDC_DATA: Record<string, CountryCbdcInfo> = {
  // --- LANCÉES (EN CIRCULATION) ---
  RUS: {
    status: 'launched',
    scope: 'retail',
    projectNameFr: 'Rouble numérique',
    centralBankFr: 'Banque de Russie (CBR)',
    timelineFr: 'Lancé le 1er sept. 2026 (extension progressive jusqu’en 2028)',
    targetBadge: 'Lancé 2026',
    summaryFr:
      'Déploiement commercial lancé en septembre 2026 avec intégration obligatoire pour les grandes banques et enseignes (>120 M RUB), étendu aux autres acteurs jusqu’en 2028.',
  },
  BHS: {
    status: 'launched',
    scope: 'retail',
    projectNameFr: 'Sand Dollar',
    centralBankFr: 'Central Bank of The Bahamas',
    timelineFr: 'Lancé en octobre 2020 (première MNBC mondiale)',
    targetBadge: 'Lancé 2020',
    summaryFr:
      'Première MNBC grand public officiellement lancée au monde, utilisable dans tout l’archipel via portefeuilles agréés avec mode hors ligne.',
  },
  NGA: {
    status: 'launched',
    scope: 'retail',
    projectNameFr: 'eNaira',
    centralBankFr: 'Central Bank of Nigeria (CBN)',
    timelineFr: 'Lancé en octobre 2021',
    targetBadge: 'Lancé 2021',
    summaryFr:
      'Première MNBC africaine. Face à une adoption grand public lente, la banque centrale l’oriente désormais vers les paiements publics et transferts transfrontaliers.',
  },
  JAM: {
    status: 'launched',
    scope: 'retail',
    projectNameFr: 'JAM-DEX',
    centralBankFr: 'Bank of Jamaica',
    timelineFr: 'Lancé en juin 2022',
    targetBadge: 'Lancé 2022',
    summaryFr:
      'Monnaie numérique à cours légal en circulation en Jamaïque, adossée 1:1 au dollar jamaïcain sans frais bancaires de base.',
  },
  ZWE: {
    status: 'launched',
    scope: 'retail',
    projectNameFr: 'Jetons numériques adossés à l’or / ZiG',
    centralBankFr: 'Reserve Bank of Zimbabwe',
    timelineFr: 'Lancé en 2023–2024',
    targetBadge: 'Lancé 2023',
    summaryFr:
      'Système de jetons numériques souverains adossés aux réserves d’or lancé pour tenter de stabiliser les paiements face à l’hyperinflation.',
  },

  // --- PILOTES ACTIFS ---
  CHN: {
    status: 'pilot',
    scope: 'both',
    projectNameFr: 'e-CNY (Yuan numérique) & mBridge',
    centralBankFr: 'Banque Populaire de Chine (PBOC)',
    timelineFr: 'Pilote massif depuis 2020 · Version 2026 élargie (généralisation continue)',
    targetBadge: 'Pilote massif',
    summaryFr:
      'Plus vaste pilote MNBC au monde (centaines de millions de portefeuilles). En 2026, intégration des dépôts rémunérés et extension des règlements transfrontaliers (mBridge / CBETS).',
  },
  IND: {
    status: 'pilot',
    scope: 'both',
    projectNameFr: 'e₹ (Roupie numérique)',
    centralBankFr: 'Reserve Bank of India (RBI)',
    timelineFr: 'Pilote actif depuis déc. 2022 · Déploiement graduel continu',
    targetBadge: 'Pilote actif',
    summaryFr:
      'Pilotes détail et gros actifs dans de nombreux États, interopérables avec les QR codes UPI, avec tests de paiements hors ligne et transferts programmables.',
  },
  BRA: {
    status: 'pilot',
    scope: 'both',
    projectNameFr: 'Drex (Réal numérique)',
    centralBankFr: 'Banco Central do Brasil',
    timelineFr: 'Pilote Phase 2 · Sortie publique visée 2026–2027',
    targetBadge: '2026–2027',
    summaryFr:
      'Initialement prévu fin 2024 puis décalé pour résoudre les enjeux de confidentialité sur registre distribué ; déploiement progressif visé sur 2026–2027.',
  },
  KOR: {
    status: 'pilot',
    scope: 'both',
    projectNameFr: 'Projet Hangang (Won numérique)',
    centralBankFr: 'Bank of Korea (BOK)',
    timelineFr: 'Pilote Phase 2 actif en 2026 (~500 000 comptes) · Décision ~2027',
    targetBadge: '~2027',
    summaryFr:
      'Architecture hybride (wCBDC + jetons de dépôt bancaires) testée à grande échelle avec 9 banques commerciales pour achats courants et aides publiques.',
  },
  ARE: {
    status: 'pilot',
    scope: 'both',
    projectNameFr: 'Digital Dirham & mBridge',
    centralBankFr: 'Central Bank of the UAE (CBUAE)',
    timelineFr: 'Plateforme gros mBridge active · Pilote détail 2026–2027',
    targetBadge: '2026–2027',
    summaryFr:
      'Membre clé de la plateforme transfrontalière mBridge déjà opérationnelle (MVP) et déploiement progressif du Dirham numérique dans le programme FIT.',
  },
  KAZ: {
    status: 'pilot',
    scope: 'both',
    projectNameFr: 'Digital Tenge',
    centralBankFr: 'National Bank of Kazakhstan',
    timelineFr: 'Phases pilotes finalisées · Extension nationale 2026',
    targetBadge: '2026',
    summaryFr:
      'Paiements programmables (TVA, marchés publics, cartes Visa/Mastercard liées) testés avec succès ; extension progressive en cours.',
  },
  JPN: {
    status: 'pilot',
    scope: 'retail',
    projectNameFr: 'Yen numérique (Pilote BoJ)',
    centralBankFr: 'Banque du Japon (BoJ)',
    timelineFr: 'Pilote technique en cours · Décision attendue ~2026–2027',
    targetBadge: 'Décision 2027',
    summaryFr:
      'Expérimentations techniques continues de la BoJ, en parallèle d’un fort essor des dépôts bancaires tokenisés privés (DCJPY) et stablecoins yen régulés.',
  },
  CHE: {
    status: 'pilot',
    scope: 'wholesale',
    projectNameFr: 'Projet Helvetia Phase III (wCBDC)',
    centralBankFr: 'Banque Nationale Suisse (BNS)',
    timelineFr: 'Pilote interbancaire prolongé · Pas de MNBC grand public',
    targetBadge: 'Gros seul',
    summaryFr:
      'Pilote réel de MNBC de gros sur SIX pour le règlement d’actifs tokenisés entre banques. La BNS exclut pour l’instant un franc numérique grand public.',
  },
  HKG: {
    status: 'pilot',
    scope: 'wholesale',
    projectNameFr: 'e-HKD & Project Ensemble',
    centralBankFr: 'Hong Kong Monetary Authority (HKMA)',
    timelineFr: 'Pilotes institutionnels 24/7 actifs · Priorité gros',
    targetBadge: 'Gros actif',
    summaryFr:
      'Après la phase 2 de l’e-HKD, priorité donnée à la MNBC de gros (Project Ensemble, règlements 24/7 HKEX) et à mBridge.',
  },
  TWN: {
    status: 'pilot',
    scope: 'retail',
    projectNameFr: 'Dollar taïwanais numérique (CBC)',
    centralBankFr: 'Banque centrale de Taïwan (CBC)',
    timelineFr: 'Prototype détail testé · Consultations publiques en cours',
    targetBadge: 'Pilote actif',
    summaryFr:
      'La CBC a achevé ses prototypes techniques gros et détail (paiements hors ligne, portefeuilles plafonnés) et mène des consultations publiques sans date de lancement contraignante.',
  },
  SGP: {
    status: 'pilot',
    scope: 'wholesale',
    projectNameFr: 'Project Orchid & Ubin+',
    centralBankFr: 'Monetary Authority of Singapore (MAS)',
    timelineFr: 'Pilotes gros & monnaie programmable actifs · Détail non prioritaire',
    targetBadge: 'Gros actif',
    summaryFr:
      'Singapour privilégie la MNBC interbancaire (wCBDC), les dépôts tokenisés et la monnaie à usage défini (PBM) plutôt qu’une MNBC grand public.',
  },
  THA: {
    status: 'pilot',
    scope: 'both',
    projectNameFr: 'Retail CBDC & mBridge',
    centralBankFr: 'Bank of Thailand (BOT)',
    timelineFr: 'Pilote détail mené · Plateforme gros mBridge active',
    targetBadge: 'Pilote actif',
    summaryFr:
      'Tests détail menés avec banques commerciales et participation active aux règlements transfrontaliers multi-MNBC via mBridge.',
  },
  SAU: {
    status: 'pilot',
    scope: 'wholesale',
    projectNameFr: 'mBridge & Projet Aber',
    centralBankFr: 'Saudi Central Bank (SAMA)',
    timelineFr: 'Pilote transfrontalier mBridge actif · Pas de date détail',
    targetBadge: 'Gros actif',
    summaryFr:
      'Membre à part entière de mBridge pour les règlements internationaux interbancaires ; aucune date annoncée pour le grand public.',
  },
  TUR: {
    status: 'pilot',
    scope: 'retail',
    projectNameFr: 'Livre turque numérique',
    centralBankFr: 'Banque centrale de Turquie (CBRT)',
    timelineFr: 'Pilotes avancés & intégration fintech · Horizon ~2027+',
    targetBadge: '~2027+',
    summaryFr:
      'Simulations et ouverture de l’écosystème aux banques/fintechs pour paiements programmables, mode hors ligne et actifs tokenisés.',
  },
  ISR: {
    status: 'pilot',
    scope: 'wholesale',
    projectNameFr: 'Shekel numérique (pivot wCBDC)',
    centralBankFr: 'Banque d’Israël (BOI)',
    timelineFr: 'Détail mis en pause · Pilote gros sur 2 ans (2026–2028)',
    targetBadge: 'Gros 2026–28',
    summaryFr:
      'Projet grand public suspendu faute de besoin immédiat ; lancement d’un pilote interbancaire sur 2 ans ciblant les titres d’État tokenisés.',
  },
  SWE: {
    status: 'pilot',
    scope: 'retail',
    projectNameFr: 'e-Krona',
    centralBankFr: 'Sveriges Riksbank',
    timelineFr: '4 phases pilotes achevées · En attente de vote législatif (~2028+)',
    targetBadge: 'En attente',
    summaryFr:
      'Un des projets pilotes les plus anciens d’Europe ; la décision d’émission dépend désormais du Parlement suédois et de l’avancée de l’euro numérique.',
  },
  ZAF: {
    status: 'pilot',
    scope: 'wholesale',
    projectNameFr: 'Projet Khokha / Dunbar',
    centralBankFr: 'South African Reserve Bank (SARB)',
    timelineFr: 'Pilotes interbancaires actifs · Détail en étude',
    targetBadge: 'Gros actif',
    summaryFr:
      'Expérimentations avancées en MNBC de gros et paiements transfrontaliers ; pas de calendrier fixé pour le grand public.',
  },
  GHA: {
    status: 'pilot',
    scope: 'retail',
    projectNameFr: 'e-Cedi',
    centralBankFr: 'Bank of Ghana',
    timelineFr: 'Post-pilote (tests hors ligne réussis) · Date non fixée',
    targetBadge: 'Post-pilote',
    summaryFr:
      'Pilote détail avec cartes/portefeuilles hors ligne complété ; le lancement officiel dépend de la stabilisation macroéconomique.',
  },
  UKR: {
    status: 'pilot',
    scope: 'retail',
    projectNameFr: 'e-Hryvnia',
    centralBankFr: 'National Bank of Ukraine (NBU)',
    timelineFr: 'Pilote ouvert préparé · Lancement reporté après-guerre',
    targetBadge: 'Reporté',
    summaryFr:
      'Tests techniques réalisés ; la NBU prévoit des essais élargis avant toute décision définitive une fois le contexte sécuritaire stabilisé.',
  },
  MYS: {
    status: 'pilot',
    scope: 'wholesale',
    projectNameFr: 'Projet Dunbar (wCBDC)',
    centralBankFr: 'Bank Negara Malaysia (BNM)',
    timelineFr: 'Pilote gros transfrontalier · Pas de MNBC détail prévue',
    targetBadge: 'Gros seul',
    summaryFr:
      'Focalisation sur les paiements internationaux de gros (BRI/Dunbar) ; la banque centrale estime les paiements détail existants suffisants.',
  },
  IRN: {
    status: 'pilot',
    scope: 'retail',
    projectNameFr: 'Crypto-Rial',
    centralBankFr: 'Central Bank of Iran',
    timelineFr: 'Pilote bancaire actif',
    targetBadge: 'Pilote actif',
    summaryFr:
      'Tests en conditions réelles dans plusieurs banques nationales pour paiements QR et contournement des contraintes sur le cash.',
  },
  URY: {
    status: 'pilot',
    scope: 'retail',
    projectNameFr: 'e-Peso',
    centralBankFr: 'Banco Central del Uruguay',
    timelineFr: 'Pilote pionnier achevé · Nouvelle phase à l’étude',
    targetBadge: 'Post-pilote',
    summaryFr:
      'Pilote réussi dès 2017–2018 ; la banque centrale évalue les suites technologiques sans date de sortie arrêtée.',
  },

  // --- EN PROJET / DÉVELOPPEMENT ---
  GBR: {
    status: 'development',
    scope: 'retail',
    projectNameFr: 'Digital Pound (Britcoin)',
    centralBankFr: 'Bank of England & HM Treasury',
    timelineFr: 'Phase de conception (Digital Pound Lab) · Pas avant ~2028–2030',
    targetBadge: '~2029+',
    summaryFr:
      'Conception technique et évaluation de la confidentialité en cours ; aucune décision formelle d’émission n’est prise avant la fin de la phase blueprint.',
  },
  IDN: {
    status: 'development',
    scope: 'both',
    projectNameFr: 'Projet Garuda (Digital Rupiah)',
    centralBankFr: 'Bank Indonesia',
    timelineFr: 'Développement phase gros 2026–2028 · Détail ultérieur',
    targetBadge: '2026–2028',
    summaryFr:
      'Feuille de route en 3 étapes démarrant par la roupie numérique de gros (émission/règlement) avant une éventuelle extension grand public.',
  },
  VNM: {
    status: 'development',
    scope: 'both',
    projectNameFr: 'Programme pilote monnaie numérique (SBV)',
    centralBankFr: 'State Bank of Vietnam (SBV)',
    timelineFr: 'Étude et cadre pilote 2026–2028',
    targetBadge: '2026–2028',
    summaryFr:
      'Le gouvernement vietnamien a mandaté la banque centrale pour étudier et cadrer un pilote de monnaie numérique nationale.',
  },
  MAR: {
    status: 'development',
    scope: 'retail',
    projectNameFr: 'e-Dirham',
    centralBankFr: 'Bank Al-Maghrib (BAM)',
    timelineFr: 'Étude avancée & cadre légal en cours · Horizon ~2027+',
    targetBadge: '~2027+',
    summaryFr:
      'Évaluation approfondie de l’inclusion financière et des paiements transfrontaliers avec le FMI et la Banque Mondiale.',
  },
  EGY: {
    status: 'development',
    scope: 'retail',
    projectNameFr: 'e-Pound',
    centralBankFr: 'Central Bank of Egypt (CBE)',
    timelineFr: 'Développement annoncé · Horizon ~2028–2030',
    targetBadge: '~2029',
    summaryFr:
      'Projet de livre égyptienne numérique annoncé pour moderniser les paiements et réduire la part du cash informel.',
  },
  MEX: {
    status: 'development',
    scope: 'retail',
    projectNameFr: 'Peso numérique',
    centralBankFr: 'Banco de México (Banxico)',
    timelineFr: 'Développement ralenti · Horizon repoussé (~2027+)',
    targetBadge: '~2027+',
    summaryFr:
      'Annoncé initialement pour 2024–2025 puis fortement ralenti au profit de l’amélioration des paiements instantanés SPEI/DiMo.',
  },
  PHL: {
    status: 'development',
    scope: 'wholesale',
    projectNameFr: 'Project Agila (wCBDC)',
    centralBankFr: 'Bangko Sentral ng Pilipinas (BSP)',
    timelineFr: 'Développement interbancaire · Horizon ~2026–2027',
    targetBadge: 'Gros 2026–27',
    summaryFr:
      'Développement d’une MNBC de gros pour sécuriser et accélérer les transferts interbancaires ; pas de projet détail prioritaire.',
  },
  GEO: {
    status: 'development',
    scope: 'retail',
    projectNameFr: 'Digital Lari',
    centralBankFr: 'National Bank of Georgia',
    timelineFr: 'Développement pilote contrôlé · Horizon ~2026–2027',
    targetBadge: '2026–2027',
    summaryFr:
      'Tests d’infrastructure DLT avec partenaires technologiques pour paiements programmables et tokenisation.',
  },
  PAK: {
    status: 'development',
    scope: 'retail',
    projectNameFr: 'Roupie numérique (SBP)',
    centralBankFr: 'State Bank of Pakistan',
    timelineFr: 'Cadre technique & réglementaire en préparation (~2027+)',
    targetBadge: '~2027+',
    summaryFr:
      'Préparation d’un pilote réglementaire visant l’inclusion financière et la traçabilité des flux.',
  },
  TUN: {
    status: 'development',
    scope: 'retail',
    projectNameFr: 'e-Dinar / projet BCT',
    centralBankFr: 'Banque Centrale de Tunisie',
    timelineFr: 'Travaux exploratoires avancés · Date non fixée',
    targetBadge: 'À définir',
    summaryFr:
      'Études techniques autour d’une monnaie numérique nationale pour compléter les services de paiement mobiles.',
  },
  CHL: {
    status: 'development',
    scope: 'retail',
    projectNameFr: 'Peso numérique (BCCh)',
    centralBankFr: 'Banco Central de Chile',
    timelineFr: 'Évaluation approfondie & prototypes · Pas de date d’émission',
    targetBadge: 'À définir',
    summaryFr:
      'Travaux techniques et consultations publiques en cours avant toute décision de lancement.',
  },
  COL: {
    status: 'development',
    scope: 'retail',
    projectNameFr: 'Peso numérique colombien',
    centralBankFr: 'Banco de la República',
    timelineFr: 'Analyse technique & juridique · Horizon ~2027+',
    targetBadge: '~2027+',
    summaryFr:
      'Étude des impacts sur la lutte contre la fraude fiscale et l’inclusion financière.',
  },
  PER: {
    status: 'development',
    scope: 'retail',
    projectNameFr: 'Sol numérique (BCRP)',
    centralBankFr: 'Banco Central de Reserva del Perú',
    timelineFr: 'Stratégie pilote inclusion financière (~2026–2027)',
    targetBadge: '2026–2027',
    summaryFr:
      'Expérimentations ciblées pour les zones rurales non bancarisées avec l’assistance technique du FMI.',
  },
  KEN: {
    status: 'development',
    scope: 'retail',
    projectNameFr: 'Shilling numérique',
    centralBankFr: 'Central Bank of Kenya',
    timelineFr: 'Consultation achevée · Priorité paiements mobiles existants',
    targetBadge: 'À définir',
    summaryFr:
      'Analyse prudente face au succès déjà massif de M-Pesa ; aucun calendrier contraignant.',
  },
  KHM: {
    status: 'pilot',
    scope: 'retail',
    projectNameFr: 'Bakong (système DLT souverain)',
    centralBankFr: 'National Bank of Cambodia',
    timelineFr: 'Opérationnel depuis 2020 (quasi-MNBC / paiement DLT)',
    targetBadge: 'Actif 2020',
    summaryFr:
      'Système de paiement national sur blockchain opéré par la banque centrale, très utilisé au quotidien (souvent classé quasi-MNBC).',
  },

  // --- INTERDITES / ABANDONNÉES / EN PAUSE ---
  USA: {
    status: 'cancelled',
    scope: 'none',
    projectNameFr: 'Dollar numérique détail interdit',
    centralBankFr: 'Federal Reserve / Maison-Blanche',
    timelineFr: 'Interdit par décret présidentiel 14178 (23 janv. 2025)',
    targetBadge: 'Interdit',
    summaryFr:
      'Le décret exécutif 14178 interdit aux agences fédérales de créer ou promouvoir une MNBC grand public aux États-Unis (priorité donnée aux stablecoins privés adossés au dollar).',
  },
  CAN: {
    status: 'cancelled',
    scope: 'none',
    projectNameFr: 'Dollar canadien numérique (en pause)',
    centralBankFr: 'Banque du Canada',
    timelineFr: 'Suspendu depuis sept. 2024 · Aucune émission prévue',
    targetBadge: 'En pause',
    summaryFr:
      'La Banque du Canada a officiellement mis en pause ses travaux sur une MNBC grand public, jugeant le système de paiement actuel suffisant.',
  },
  AUS: {
    status: 'cancelled',
    scope: 'wholesale',
    projectNameFr: 'eAUD détail écarté (Projet Acacia gros)',
    centralBankFr: 'Reserve Bank of Australia (RBA)',
    timelineFr: 'MNBC détail écartée (2024–2026) · Focus gros/tokenisation',
    targetBadge: 'Détail écarté',
    summaryFr:
      'La RBA a conclu à l’absence d’intérêt immédiat pour un dollar numérique grand public et concentre ses essais sur la tokenisation interbancaire.',
  },
  NOR: {
    status: 'cancelled',
    scope: 'wholesale',
    projectNameFr: 'Couronne numérique détail non retenue',
    centralBankFr: 'Norges Bank',
    timelineFr: 'Pas de MNBC détail jugée nécessaire (2025–2026)',
    targetBadge: 'Non retenue',
    summaryFr:
      'Après plusieurs phases de tests, Norges Bank estime qu’une MNBC grand public n’est pas nécessaire à moyen terme et privilégie le gros.',
  },
  DNK: {
    status: 'cancelled',
    scope: 'none',
    projectNameFr: 'E-krone danoise (abandonnée en détail)',
    centralBankFr: 'Danmarks Nationalbank',
    timelineFr: 'Projet détail abandonné · Aucune sortie prévue',
    targetBadge: 'Abandonnée',
    summaryFr:
      'La banque centrale danoise considère que les risques d’une MNBC grand public dépassent ses avantages compte tenu de la numérisation déjà quasi totale.',
  },
  ECU: {
    status: 'cancelled',
    scope: 'none',
    projectNameFr: 'Dinero Electrónico (annulé)',
    centralBankFr: 'Banco Central del Ecuador',
    timelineFr: 'Abandonné officiellement en 2018',
    targetBadge: 'Annulée',
    summaryFr:
      'Premier système numérique géré par une banque centrale (2014), fermé en 2018 faute de confiance et d’adoption.',
  },

  // --- RECHERCHE / ÉTUDE ---
  POL: {
    status: 'research',
    scope: 'retail',
    projectNameFr: 'Étude Złoty numérique',
    centralBankFr: 'Narodowy Bank Polski (NBP)',
    timelineFr: 'Recherche exploratoire · Pas de projet d’émission',
    targetBadge: 'Étude',
    summaryFr: 'La NBP suit les travaux européens mais ne voit pas de besoin immédiat de lancer un złoty numérique.',
  },
  CZE: {
    status: 'research',
    scope: 'retail',
    projectNameFr: 'Veille Couronne numérique',
    centralBankFr: 'Banque nationale tchèque (CNB)',
    timelineFr: 'Recherche & veille BCE · Pas de sortie prévue',
    targetBadge: 'Étude',
    summaryFr: 'Suivi analytique sans projet de déploiement grand public.',
  },
  HUN: {
    status: 'research',
    scope: 'retail',
    projectNameFr: 'Diákpénz / recherche MNB',
    centralBankFr: 'Magyar Nemzeti Bank (MNB)',
    timelineFr: 'Expérimentations éducatives · Pas de date de lancement',
    targetBadge: 'Étude',
    summaryFr: 'Tests de portefeuilles éducatifs et recherche théorique sans feuille de route de généralisation.',
  },
  ROU: {
    status: 'research',
    scope: 'retail',
    projectNameFr: 'Veille Euro numérique / Leu',
    centralBankFr: 'Banque nationale de Roumanie',
    timelineFr: 'Observation des travaux BCE',
    targetBadge: 'Étude',
    summaryFr: 'Suivi institutionnel lié au projet d’euro numérique.',
  },
  NZL: {
    status: 'research',
    scope: 'retail',
    projectNameFr: 'Digital Cash (consultation RBNZ)',
    centralBankFr: 'Reserve Bank of New Zealand',
    timelineFr: 'Consultations publiques · Décision pas avant ~2028–2030',
    targetBadge: '~2030',
    summaryFr: 'Phase de consultation sur un éventuel « Digital Cash » sans engagement d’émission.',
  },
  ARG: {
    status: 'research',
    scope: 'retail',
    projectNameFr: 'Débat Peso numérique (en veille)',
    centralBankFr: 'BCRA',
    timelineFr: 'Évoqué politiquement mais aucune feuille de route active',
    targetBadge: 'Étude',
    summaryFr: 'Priorité donnée à la désinflation et à la concurrence des devises plutôt qu’à une MNBC.',
  },
  QAT: {
    status: 'research',
    scope: 'wholesale',
    projectNameFr: 'Projet QCB CBDC (gros)',
    centralBankFr: 'Qatar Central Bank',
    timelineFr: 'Infrastructure de test interbancaire en étude',
    targetBadge: 'Étude gros',
    summaryFr: 'Travaux exploratoires centrés sur les règlements bancaires de gros.',
  },
  KWT: {
    status: 'research',
    scope: 'wholesale',
    projectNameFr: 'Étude Dinar numérique',
    centralBankFr: 'Central Bank of Kuwait',
    timelineFr: 'Recherche exploratoire',
    targetBadge: 'Étude',
    summaryFr: 'Évaluation interne sans pilote public annoncé.',
  },
  BHR: {
    status: 'research',
    scope: 'wholesale',
    projectNameFr: 'Tests règlements numériques',
    centralBankFr: 'Central Bank of Bahrain',
    timelineFr: 'Recherche & bac à sable réglementaire',
    targetBadge: 'Étude',
    summaryFr: 'Tests de paiements instantanés tokenisés avec des banques partenaires.',
  },
  SEN: {
    status: 'research',
    scope: 'retail',
    projectNameFr: 'Étude Franc CFA numérique (BCEAO)',
    centralBankFr: 'BCEAO (UEMOA)',
    timelineFr: 'Recherche exploratoire régionale · Pas de date',
    targetBadge: 'Étude',
    summaryFr: 'Réflexion régionale à l’échelle de l’UEMOA sans calendrier de lancement.',
  },
  CMR: {
    status: 'research',
    scope: 'retail',
    projectNameFr: 'Étude Franc CFA numérique (BEAC)',
    centralBankFr: 'BEAC (CEMAC)',
    timelineFr: 'Études préliminaires · Pas de date',
    targetBadge: 'Étude',
    summaryFr: 'Travaux préliminaires d’encadrement des actifs numériques en zone CEMAC.',
  },
  DZA: {
    status: 'research',
    scope: 'retail',
    projectNameFr: 'Dinar numérique algérien (évoqué)',
    centralBankFr: 'Banque d’Algérie',
    timelineFr: 'Cadre législatif ouvert (2023) · Aucune date de sortie',
    targetBadge: 'Étude',
    summaryFr: 'La loi monétaire autorise le principe d’un dinar numérique mais aucun pilote public n’est lancé.',
  },
  ISL: {
    status: 'research',
    scope: 'retail',
    projectNameFr: 'Rafkróna (étude)',
    centralBankFr: 'Banque centrale d’Islande',
    timelineFr: 'Étude théorique · Aucun lancement prévu',
    targetBadge: 'Étude',
    summaryFr: 'Publication de rapports exploratoires sans projet opérationnel.',
  },
};

export const CBDC_BY_COUNTRY: Record<string, CountryCbdcInfo> = {
  ...Object.fromEntries(EUROZONE_ISO3.map((cc) => [cc, EUROZONE_DIGITAL_EURO])),
  ...DIRECT_CBDC_DATA,
};

const DEFAULT_NO_CBDC: CountryCbdcInfo = {
  status: 'none',
  scope: 'none',
  projectNameFr: 'Aucun projet MNBC officiel recensé',
  centralBankFr: 'Banque centrale locale',
  timelineFr: 'Aucune date de sortie prévue',
  targetBadge: 'Aucun',
  summaryFr:
    'Aucun projet public de monnaie numérique de banque centrale n’est actuellement annoncé ou actif pour ce pays.',
};

export function getCountryCbdcInfo(countryCode: string): CountryCbdcInfo {
  return CBDC_BY_COUNTRY[countryCode.trim().toUpperCase()] ?? DEFAULT_NO_CBDC;
}
