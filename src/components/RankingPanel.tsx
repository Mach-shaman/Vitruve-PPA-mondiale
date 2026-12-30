import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDownUp,
  ChevronLeft,
  ChevronRight,
  HelpCircle,
  List,
  Network,
  Search,
  Shield,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import type {
  CatalogScope,
  CurrencyPpaRecord,
  RankedCurrency,
  RankingFilter,
  RankingSort,
} from '../types/ppa';
import { getDisplayCode } from '../utils/ppaCalculations';
import {
  getCountryTaxTransparency,
  getCrsShortBadge,
  getFatcaShortBadge,
  type TaxTransparencyFilter,
} from '../data/taxTransparency';
import {
  getCountryBankingNetworks,
  type BankingNetworkFilter,
} from '../data/bankingNetworks';

interface RankingPanelProps {
  refRecord: CurrencyPpaRecord;
  refAmount: number;
  catalogScope: CatalogScope;
  items: RankedCurrency[];
  totalCount: number;
  countPlus10: number;
  countPlus50: number;
  avgPouvoirDeViePct: number;
  filter: RankingFilter;
  onChangeFilter: (f: RankingFilter) => void;
  taxFilter: TaxTransparencyFilter;
  onChangeTaxFilter: (f: TaxTransparencyFilter) => void;
  networkFilter: BankingNetworkFilter;
  onChangeNetworkFilter: (f: BankingNetworkFilter) => void;
  sort: RankingSort;
  onChangeSort: (s: RankingSort) => void;
  search: string;
  onChangeSearch: (q: string) => void;
  selectedCountryCode: string | null;
  onSelectCountry: (countryCode: string) => void;
  compactHeight?: boolean;
  compactHeader?: boolean;
  dockedSelectionOnly?: boolean;
  listExpandedWithDrawer?: boolean;
  onToggleListExpandedWithDrawer?: () => void;
}

const FILTER_OPTIONS: Array<{ id: RankingFilter; label: string }> = [
  { id: 'all', label: 'Toutes' },
  { id: 'plus10', label: '+10% et +' },
  { id: 'plus25', label: '+25% et +' },
  { id: 'plus50', label: '+50% et +' },
  { id: 'negative', label: 'En baisse' },
];

const TAX_FILTER_OPTIONS: Array<{ id: TaxTransparencyFilter; label: string }> = [
  { id: 'all', label: 'Tous' },
  { id: 'crs', label: 'CRS' },
  { id: 'non_crs', label: 'Hors CRS' },
  { id: 'fatca', label: 'FATCA' },
  { id: 'neither', label: 'Ni CRS ni IGA' },
];

const NETWORK_FILTER_OPTIONS: Array<{ id: BankingNetworkFilter; label: string }> = [
  { id: 'all', label: 'Tous' },
  { id: 'brics', label: 'BRICS+' },
  { id: 'cips', label: 'CIPS' },
  { id: 'sepa', label: 'SEPA' },
  { id: 'spfs', label: 'SPFS' },
  { id: 'mbridge', label: 'mBridge' },
  { id: 'swift_restricted', label: 'Hors SWIFT' },
];

const SORT_LABELS: Record<RankingSort, string> = {
  power_desc: 'Gain max',
  power_asc: 'Plus cher',
  trend_desc: 'Tendance',
  alpha: 'A → Z',
};

const SORT_CYCLE: RankingSort[] = ['power_desc', 'power_asc', 'trend_desc', 'alpha'];

function formatSigned(val: number): string {
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(1).replace('.', ',')}\u202F%`;
}

export function RankingPanel({
  refRecord,
  refAmount,
  catalogScope,
  items,
  totalCount,
  countPlus10,
  countPlus50,
  avgPouvoirDeViePct,
  filter,
  onChangeFilter,
  taxFilter,
  onChangeTaxFilter,
  networkFilter,
  onChangeNetworkFilter,
  sort,
  onChangeSort,
  search,
  onChangeSearch,
  selectedCountryCode,
  onSelectCountry,
  compactHeight = false,
  compactHeader = false,
  dockedSelectionOnly = false,
  listExpandedWithDrawer = false,
  onToggleListExpandedWithDrawer,
}: RankingPanelProps) {
  const [taxHelpOpen, setTaxHelpOpen] = useState(false);
  const [networkHelpOpen, setNetworkHelpOpen] = useState(false);
  const [ppaHelpOpen, setPpaHelpOpen] = useState(false);
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const selectedItemRef = useRef<HTMLLIElement | null>(null);
  const showFullHeader = !compactHeader || filtersExpanded;
  const activeFilterCount =
    (filter !== 'all' ? 1 : 0) +
    (taxFilter !== 'all' ? 1 : 0) +
    (networkFilter !== 'all' ? 1 : 0);
  const unitLabel = catalogScope === 'countries' ? 'pays' : 'devises';
  const refBadge = getDisplayCode(refRecord, catalogScope);
  const nextSort = () => {
    const idx = SORT_CYCLE.indexOf(sort);
    onChangeSort(SORT_CYCLE[(idx + 1) % SORT_CYCLE.length]);
  };

  const selectedIdx = selectedCountryCode
    ? items.findIndex((i) => i.countryCode === selectedCountryCode)
    : -1;
  const prevItem = selectedIdx > 0 ? items[selectedIdx - 1] : null;
  const nextItem = selectedIdx >= 0 && selectedIdx < items.length - 1 ? items[selectedIdx + 1] : null;
  const displayedItems =
    dockedSelectionOnly && selectedIdx >= 0 ? [items[selectedIdx]] : items;

  // Keep selected country scrolled cleanly into view inside the ranking list
  useEffect(() => {
    if (!selectedCountryCode) return;
    const timer = window.setTimeout(() => {
      const container = listScrollRef.current;
      const el = selectedItemRef.current;
      if (!container || !el) return;
      const cRect = container.getBoundingClientRect();
      const eRect = el.getBoundingClientRect();
      if (eRect.top < cRect.top + 4 || eRect.bottom > cRect.bottom - 4) {
        const targetTop = container.scrollTop + (eRect.top - cRect.top) - 8;
        container.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [selectedCountryCode, compactHeader]);

  return (
    <div
      className={
        compactHeight
          ? 'flex shrink-0 flex-col overflow-hidden'
          : 'flex min-h-0 flex-1 flex-col overflow-hidden'
      }
    >
      {/* Ranking Header & Summary Strip */}
      <div
        className={`shrink-0 border-b border-white/10 px-4 ${
          showFullHeader ? 'pb-3.5 pt-4' : 'py-2'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <h2
              className={`truncate font-display font-semibold leading-tight text-[#F3EFE6] ${
                showFullHeader ? 'text-xl' : 'text-lg'
              }`}
            >
              Classement niveau de vie
            </h2>
            {showFullHeader && (
              <button
                type="button"
                onClick={() => setPpaHelpOpen((prev) => !prev)}
                aria-expanded={ppaHelpOpen}
                aria-label="Comprendre PPA et CPL"
                data-tooltip="Qu'est-ce que PPA et CPL ?"
                className={`flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors ${
                  ppaHelpOpen
                    ? 'bg-[#D4AF5F]/25 text-[#D4AF5F]'
                    : 'text-[#9AA5B4] hover:bg-white/10 hover:text-[#F3EFE6]'
                }`}
              >
                <HelpCircle className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {compactHeader && selectedIdx >= 0 && (
              <div className="flex items-center rounded-md border border-white/10 bg-[#0A0D12]/70 p-0.5">
                <button
                  type="button"
                  disabled={!prevItem}
                  onClick={() => prevItem && onSelectCountry(prevItem.countryCode)}
                  aria-label="Pays précédent dans le classement"
                  data-tooltip={prevItem ? `Précédent : ${prevItem.countryNameFr}` : 'Début du classement'}
                  className="flex h-5 w-5 cursor-pointer items-center justify-center rounded text-[#9AA5B4] hover:bg-white/10 hover:text-[#F3EFE6] disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!nextItem}
                  onClick={() => nextItem && onSelectCountry(nextItem.countryCode)}
                  aria-label="Pays suivant dans le classement"
                  data-tooltip={nextItem ? `Suivant : ${nextItem.countryNameFr}` : 'Fin du classement'}
                  className="flex h-5 w-5 cursor-pointer items-center justify-center rounded text-[#9AA5B4] hover:bg-white/10 hover:text-[#F3EFE6] disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            {compactHeader && onToggleListExpandedWithDrawer && (
              <button
                type="button"
                onClick={onToggleListExpandedWithDrawer}
                aria-expanded={listExpandedWithDrawer}
                data-tooltip={
                  listExpandedWithDrawer
                    ? 'Recoller la fiche directement sous le pays sélectionné'
                    : 'Afficher la liste complète au-dessus de la fiche'
                }
                className={`pressable inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  listExpandedWithDrawer
                    ? 'border-[#D4AF5F]/50 bg-[#D4AF5F]/15 text-[#D4AF5F]'
                    : 'border-white/10 bg-[#0A0D12]/70 text-[#9AA5B4] hover:border-[#D4AF5F]/40 hover:text-[#F3EFE6]'
                }`}
              >
                <List className="h-3 w-3" />
                <span>Liste</span>
              </button>
            )}
            {compactHeader ? (
              <button
                type="button"
                onClick={() => {
                  const nextOpen = !filtersExpanded;
                  setFiltersExpanded(nextOpen);
                  if (nextOpen && !listExpandedWithDrawer && onToggleListExpandedWithDrawer) {
                    onToggleListExpandedWithDrawer();
                  }
                }}
                aria-expanded={filtersExpanded}
                data-tooltip={
                  filtersExpanded ? 'Masquer les filtres pour voir la liste' : 'Afficher les seuils et filtres CRS/FATCA'
                }
                className={`pressable inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  filtersExpanded || activeFilterCount > 0
                    ? 'border-[#D4AF5F]/50 bg-[#D4AF5F]/15 text-[#D4AF5F]'
                    : 'border-white/10 bg-[#0A0D12]/70 text-[#9AA5B4] hover:border-[#D4AF5F]/40 hover:text-[#F3EFE6]'
                }`}
              >
                <SlidersHorizontal className="h-3 w-3" />
                <span>Filtres{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
              </button>
            ) : (
              <span className="font-mono text-xs tabular-nums text-[#9AA5B4]">
                {items.length} / {totalCount} {unitLabel}
              </span>
            )}
          </div>
        </div>
        {showFullHeader && (
          <>
        <AnimatePresence initial={false}>
          {ppaHelpOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
              className="overflow-hidden"
            >
              <div className="mt-2 space-y-1 rounded-xl border border-[#D4AF5F]/30 bg-[#0A0D12]/85 p-2.5 text-[11px] leading-relaxed text-[#F3EFE6]/85">
                <p>
                  <strong className="font-mono text-[#D4AF5F]">PPA</strong>{' '}
                  <span className="text-[#9AA5B4]">(Parité de Pouvoir d&apos;Achat)</span> : mesure
                  ce que votre argent permet réellement d&apos;acheter dans un autre pays, au-delà du
                  simple taux de change.
                </p>
                <p>
                  <strong className="font-mono text-[#D4AF5F]">CPL</strong>{' '}
                  <span className="text-[#9AA5B4]">(Niveau de Prix Comparé)</span> : coût de la vie
                  sur base <strong>100</strong>. Ex. un <strong>CPL 80</strong> signifie des prix
                  20 % moins chers que chez vous (+25 % de pouvoir d&apos;achat).
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        <p className="mt-0.5 text-xs text-[#9AA5B4]">
          Écarts pour{' '}
          <span className="font-mono font-semibold tabular-nums text-[#F3EFE6]">
            {Math.round(refAmount).toLocaleString('fr-FR')} {refRecord.symbol}
          </span>{' '}
          par rapport à{' '}
          <span className="font-medium text-[#F3EFE6]">
            {catalogScope === 'countries' ? refRecord.countryNameFr : refRecord.currencyNameFr}
          </span>{' '}
          (base 100).
        </p>

        {/* Interactive Summary Metrics */}
        <div className="mt-3 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => onChangeFilter(filter === 'plus10' ? 'all' : 'plus10')}
            className={`pressable cursor-pointer rounded-xl border p-2.5 text-left transition-colors ${
              filter === 'plus10'
                ? 'border-[#2EC486]/60 bg-[#2EC486]/12'
                : 'border-white/10 bg-[#0A0D12]/60 hover:border-[#2EC486]/40'
            }`}
          >
            <div className="text-[11px] text-[#9AA5B4]">Seuil +10%</div>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className="font-mono text-lg font-semibold tabular-nums text-[#2EC486]">
                {countPlus10}
              </span>
              <span className="text-[11px] text-[#9AA5B4]">{unitLabel}</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onChangeFilter(filter === 'plus50' ? 'all' : 'plus50')}
            className={`pressable cursor-pointer rounded-xl border p-2.5 text-left transition-colors ${
              filter === 'plus50'
                ? 'border-[#D4AF5F]/70 bg-[#D4AF5F]/15'
                : 'border-white/10 bg-[#0A0D12]/60 hover:border-[#D4AF5F]/45'
            }`}
          >
            <div className="text-[11px] text-[#9AA5B4]">Seuil +50%</div>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className="font-mono text-lg font-semibold tabular-nums text-[#D4AF5F]">
                {countPlus50}
              </span>
              <span className="text-[11px] text-[#9AA5B4]">{unitLabel}</span>
            </div>
          </button>

          <div className="rounded-xl border border-white/10 bg-[#0A0D12]/60 p-2.5">
            <div className="text-[11px] text-[#9AA5B4]">Moyenne {refBadge}</div>
            <div
              className={`mt-0.5 font-mono text-lg font-semibold tabular-nums ${
                avgPouvoirDeViePct >= 0 ? 'text-[#2EC486]' : 'text-[#E5534B]'
              }`}
            >
              {formatSigned(avgPouvoirDeViePct)}
            </div>
          </div>
        </div>

        {/* Filter Chips */}
        <div
          className="mt-3 flex flex-wrap items-center gap-1.5"
          role="tablist"
          aria-label="Filtrer par seuil de pouvoir de vie"
        >
          {FILTER_OPTIONS.map((opt) => {
            const active = filter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChangeFilter(opt.id)}
                className={`pressable cursor-pointer whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#D4AF5F] text-[#0A0D12] shadow-sm'
                    : 'border border-white/10 bg-[#0A0D12]/70 text-[#9AA5B4] hover:border-[#D4AF5F]/40 hover:text-[#F3EFE6]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* CRS / FATCA Quick Filter Row */}
        <div
          className="mt-2 flex flex-wrap items-center gap-1"
          role="group"
          aria-label="Filtrer par statut CRS et FATCA"
        >
          <span className="mr-0.5 flex items-center gap-1 text-[11px] text-[#9AA5B4]">
            <Shield className="h-3 w-3 text-[#4F8FF7]" />
            <span>CRS/FATCA</span>
            <button
              type="button"
              onClick={() => setTaxHelpOpen((prev) => !prev)}
              aria-expanded={taxHelpOpen}
              aria-label="Comprendre CRS, FATCA et IGA"
              data-tooltip="Qu'est-ce que CRS, FATCA et IGA ?"
              className={`ml-0.5 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full transition-colors ${
                taxHelpOpen
                  ? 'bg-[#4F8FF7]/25 text-[#8AB8FF]'
                  : 'text-[#9AA5B4] hover:bg-white/10 hover:text-[#F3EFE6]'
              }`}
            >
              <HelpCircle className="h-3.5 w-3.5" />
            </button>
          </span>
          {TAX_FILTER_OPTIONS.map((opt) => {
            const active = taxFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeTaxFilter(opt.id)}
                className={`pressable cursor-pointer whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  active
                    ? 'bg-[#4F8FF7] text-[#0A0D12] shadow-sm'
                    : 'border border-white/10 bg-[#0A0D12]/65 text-[#9AA5B4] hover:border-[#4F8FF7]/45 hover:text-[#F3EFE6]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Plain-French Glossary Box for CRS / FATCA / IGA */}
        <AnimatePresence initial={false}>
          {taxHelpOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
              className="overflow-hidden"
            >
              <div className="mt-2 space-y-1.5 rounded-xl border border-[#4F8FF7]/30 bg-[#0A0D12]/85 p-2.5 text-[11px] leading-relaxed text-[#F3EFE6]/85">
                <p>
                  <strong className="font-mono text-[#8AB8FF]">CRS</strong>{' '}
                  <span className="text-[#9AA5B4]">(OCDE)</span> : échange automatique
                  d&apos;informations bancaires entre pays. Les banques transmettent vos comptes au
                  fisc de votre pays de résidence.
                </p>
                <p>
                  <strong className="font-mono text-[#E8C97A]">FATCA / IGA</strong>{' '}
                  <span className="text-[#9AA5B4]">(États-Unis)</span> : loi fiscale américaine
                  visant les citoyens/résidents US. Un <strong>IGA</strong> est un accord d&apos;État
                  avec les USA (<strong>M1</strong> : via le fisc local · <strong>M2</strong> : en
                  direct vers l&apos;IRS).
                </p>
                <p>
                  <strong className="font-mono text-[#7CE5B5]">Ni CRS ni IGA</strong> : pays hors
                  échange automatique CRS et sans accord d&apos;État FATCA{' '}
                  <span className="text-[#9AA5B4]">
                    (les banques privées peuvent toutefois déclarer individuellement à l&apos;IRS).
                  </span>
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        {/* Banking & Payment Network Quick Filter Row (SWIFT / BRICS+ / CIPS / SEPA / SPFS / mBridge) */}
        <div
          className="mt-1.5 flex flex-wrap items-center gap-1"
          role="group"
          aria-label="Filtrer par réseau bancaire international"
        >
          <span className="mr-0.5 flex items-center gap-1 text-[11px] text-[#9AA5B4]">
            <Network className="h-3 w-3 text-[#D4AF5F]" />
            <span>Réseaux</span>
            <button
              type="button"
              onClick={() => setNetworkHelpOpen((prev) => !prev)}
              aria-expanded={networkHelpOpen}
              aria-label="Comprendre SWIFT, BRICS+, CIPS, SEPA, SPFS et mBridge"
              data-tooltip="Qu'est-ce que SWIFT, BRICS+, CIPS, SPFS, SEPA et mBridge ?"
              className={`ml-0.5 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full transition-colors ${
                networkHelpOpen
                  ? 'bg-[#D4AF5F]/25 text-[#D4AF5F]'
                  : 'text-[#9AA5B4] hover:bg-white/10 hover:text-[#F3EFE6]'
              }`}
            >
              <HelpCircle className="h-3.5 w-3.5" />
            </button>
          </span>
          {NETWORK_FILTER_OPTIONS.map((opt) => {
            const active = networkFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeNetworkFilter(opt.id)}
                className={`pressable cursor-pointer whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  active
                    ? 'bg-[#D4AF5F] text-[#0A0D12] shadow-sm'
                    : 'border border-white/10 bg-[#0A0D12]/65 text-[#9AA5B4] hover:border-[#D4AF5F]/45 hover:text-[#F3EFE6]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Plain-French Glossary Box for Banking Networks */}
        <AnimatePresence initial={false}>
          {networkHelpOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
              className="overflow-hidden"
            >
              <div className="mt-2 space-y-1.5 rounded-xl border border-[#D4AF5F]/30 bg-[#0A0D12]/85 p-2.5 text-[11px] leading-relaxed text-[#F3EFE6]/85">
                <p>
                  <strong className="font-mono text-[#2EC486]">SWIFT</strong> : messagerie
                  interbancaire mondiale (200+ pays).{' '}
                  <strong className="font-mono text-[#8AB8FF]">SEPA</strong> : virements directs en
                  euros (41 pays européens).
                </p>
                <p>
                  <strong className="font-mono text-[#D4AF5F]">BRICS+</strong> : 11 membres &amp; 10
                  partenaires développant <strong>BRICS Pay</strong> (règlements en devises locales).
                </p>
                <p>
                  <strong className="font-mono text-[#38BDF8]">CIPS</strong> : réseau chinois de
                  compensation du yuan (RMB).{' '}
                  <strong className="font-mono text-[#F27972]">SPFS</strong> : messagerie bancaire
                  russe alternative.{' '}
                  <strong className="font-mono text-[#D8B4FE]">mBridge</strong> : pont multi-MNBC
                  (Chine, HK, Thaïlande, Émirats, Arabie saoudite).
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
          </>
        )}

        {/* Search & Sort Row */}
        <div className={`${showFullHeader ? 'mt-2.5' : 'mt-1.5'} flex items-center gap-2`}>
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9AA5B4]" />
            <input
              type="text"
              value={search}
              onChange={(e) => onChangeSearch(e.target.value)}
              placeholder="Filtrer une devise ou un pays…"
              aria-label="Filtrer les devises du classement"
              className="w-full rounded-lg border border-white/10 bg-[#0A0D12]/80 py-1.5 pl-8 pr-7 text-xs text-[#F3EFE6] placeholder:text-[#9AA5B4]/80 focus:border-[#D4AF5F]/55 focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => onChangeSearch('')}
                aria-label="Effacer le filtre du classement"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer rounded p-1 text-[#9AA5B4] hover:text-[#F3EFE6]"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={nextSort}
            data-tooltip="Changer l'ordre de tri"
            className="pressable flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#0A0D12]/80 px-2.5 text-xs text-[#9AA5B4] hover:border-[#D4AF5F]/45 hover:text-[#F3EFE6]"
          >
            <ArrowDownUp className="h-3.5 w-3.5 text-[#D4AF5F]" />
            <span>{SORT_LABELS[sort]}</span>
          </button>
        </div>
      </div>

      {/* Scrollable Ranking List (or Docked Selected Card directly fused to Detail Drawer) */}
      <div
        ref={listScrollRef}
        className={
          dockedSelectionOnly
            ? 'shrink-0 px-3 pb-0 pt-2'
            : compactHeight
              ? 'overflow-y-auto px-3 py-2'
              : 'max-h-[60vh] min-h-0 flex-1 overflow-y-auto px-3 py-2.5 lg:max-h-none'
        }
      >
        {items.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/10 px-4 py-12 text-center">
            <p className="text-sm font-medium text-[#F3EFE6]">Aucune devise dans ce palier</p>
            <p className="mt-1 text-xs text-[#9AA5B4]">
              Essayez un seuil inférieur ou changez la monnaie de référence.
            </p>
            <button
              type="button"
              onClick={() => {
                onChangeFilter('all');
                onChangeTaxFilter('all');
                onChangeNetworkFilter('all');
                onChangeSearch('');
              }}
              className="pressable mt-3 cursor-pointer rounded-lg border border-[#D4AF5F]/40 bg-[#D4AF5F]/15 px-3 py-1.5 text-xs font-medium text-[#D4AF5F] hover:bg-[#D4AF5F]/25"
            >
              Afficher toutes les devises
            </button>
          </div>
        ) : (
          <ul className={dockedSelectionOnly ? '' : 'space-y-1.5'} role="list">
            {displayedItems.map((item) => {
              const isSelected = item.countryCode === selectedCountryCode;
              const isPlus50 = item.pouvoirDeViePct >= 50;
              const isPlus10 = item.pouvoirDeViePct >= 10 && item.pouvoirDeViePct < 50;
              const isPositive = item.pouvoirDeViePct >= 0;

              // Visual bar normalized to [-60%, +180%]
              const barPct = Math.min(100, Math.max(4, (Math.abs(item.pouvoirDeViePct) / 140) * 100));

              const badgeColor = isPlus50
                ? 'border-[#D4AF5F]/50 bg-[#D4AF5F]/15 text-[#D4AF5F]'
                : isPlus10
                  ? 'border-[#2EC486]/45 bg-[#2EC486]/12 text-[#2EC486]'
                  : isPositive
                    ? 'border-[#4F8FF7]/35 bg-[#4F8FF7]/10 text-[#9CC2FF]'
                    : 'border-[#E5534B]/45 bg-[#E5534B]/12 text-[#F27972]';

              const barColor = isPlus50
                ? 'bg-gradient-to-r from-[#2EC486] to-[#D4AF5F]'
                : isPositive
                  ? 'bg-[#2EC486]'
                  : 'bg-[#E5534B]';

              return (
                <li
                  key={item.countryCode}
                  ref={isSelected ? selectedItemRef : undefined}
                  className={isSelected && compactHeader ? 'sticky bottom-0 top-0 z-10' : undefined}
                >
                  <button
                    type="button"
                    onClick={() => onSelectCountry(item.countryCode)}
                    aria-pressed={isSelected}
                    className={`pressable group flex w-full cursor-pointer flex-col gap-1.5 border px-3 py-2.5 text-left transition-colors ${
                      dockedSelectionOnly && isSelected
                        ? 'vitruve-row-selected rounded-t-xl rounded-b-none border-b-0'
                        : isSelected
                          ? 'vitruve-row-selected rounded-xl'
                          : 'rounded-xl border-white/[0.06] bg-[#0A0D12]/55 hover:border-[#D4AF5F]/30 hover:bg-[#141B26]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="w-5 shrink-0 font-mono text-[11px] tabular-nums text-[#9AA5B4]">
                          #{item.rank}
                        </span>
                        <span
                          className={`flex h-7 min-w-[3rem] shrink-0 items-center justify-center rounded-md border px-1.5 font-mono text-[11px] font-semibold ${
                            isSelected
                              ? 'border-[#D4AF5F]/75 bg-[#D4AF5F]/20 text-[#D4AF5F]'
                              : 'border-white/10 bg-[#11161F] text-[#F3EFE6] group-hover:border-[#D4AF5F]/35'
                          }`}
                        >
                          {getDisplayCode(item, catalogScope)}
                        </span>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-medium text-[#F3EFE6]">
                              {item.countryNameFr}
                            </span>
                            {isSelected && (
                              <span className="shrink-0 rounded-full border border-[#D4AF5F]/60 bg-[#D4AF5F]/20 px-1.5 py-px font-mono text-[10px] font-semibold text-[#D4AF5F]">
                                Actif
                              </span>
                            )}
                            <span
                              data-tooltip={
                                item.dataSource === 'oecd'
                                  ? 'Source officielle : OCDE'
                                  : 'Source officielle : Banque Mondiale (ICP)'
                              }
                              className={`shrink-0 rounded px-1 py-0.2 font-mono text-[10px] font-medium ${
                                item.dataSource === 'oecd'
                                  ? 'bg-[#D4AF5F]/12 text-[#D4AF5F]/85'
                                  : 'bg-[#4F8FF7]/12 text-[#8AB8FF]'
                              }`}
                            >
                              {item.dataSource === 'oecd' ? 'OCDE' : 'BM'}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1 text-[11px] text-[#9AA5B4]">
                            <span className="max-w-[115px] truncate">{item.currencyNameFr}</span>
                            <span className="text-[#9AA5B4]/40">·</span>
                            <span className="font-mono tabular-nums">
                              CPL {item.relativePriceIndex.toFixed(0)}
                            </span>
                            {(() => {
                              const tax = getCountryTaxTransparency(item.countryCode);
                              const crsClass =
                                tax.crs === 'active'
                                  ? 'bg-[#4F8FF7]/14 text-[#8AB8FF]'
                                  : tax.crs === 'committed'
                                    ? 'bg-[#F59E0B]/15 text-[#F7B955]'
                                    : 'bg-[#2EC486]/12 text-[#7CE5B5]';
                              const fatcaClass =
                                tax.fatca === 'none'
                                  ? 'bg-white/[0.06] text-[#9AA5B4]'
                                  : 'bg-[#D4AF5F]/14 text-[#E8C97A]';
                              return (
                                <>
                                  <span
                                    data-tooltip={tax.crsNoteFr}
                                    data-tooltip-tone="blue"
                                    className={`rounded px-1 py-0.2 font-mono text-[10px] font-medium ${crsClass}`}
                                  >
                                    {getCrsShortBadge(tax.crs, item.countryCode)}
                                  </span>
                                  <span
                                    data-tooltip={tax.fatcaNoteFr}
                                    className={`rounded px-1 py-0.2 font-mono text-[10px] font-medium ${fatcaClass}`}
                                  >
                                    {getFatcaShortBadge(tax.fatca)}
                                  </span>
                                </>
                              );
                            })()}
                            {(() => {
                              const net = getCountryBankingNetworks(item.countryCode);
                              return (
                                <>
                                  {net.swift !== 'active' && (
                                    <span
                                      data-tooltip={net.summaryFr}
                                      data-tooltip-tone="red"
                                      className="rounded bg-[#E5534B]/16 px-1 py-0.2 font-mono text-[10px] font-semibold text-[#F27972]"
                                    >
                                      {net.swift === 'disconnected' ? 'Hors SWIFT' : 'SWIFT restreint'}
                                    </span>
                                  )}
                                  {net.brics !== 'none' && (
                                    <span
                                      data-tooltip={net.summaryFr}
                                      className="rounded bg-[#D4AF5F]/16 px-1 py-0.2 font-mono text-[10px] font-semibold text-[#D4AF5F]"
                                    >
                                      {net.brics === 'member' ? 'BRICS+' : 'BRICS part.'}
                                    </span>
                                  )}
                                  {net.cips === 'direct' && (
                                    <span
                                      data-tooltip="Participant direct CIPS (compensation internationale en yuan RMB)"
                                      data-tooltip-tone="blue"
                                      className="rounded bg-[#38BDF8]/14 px-1 py-0.2 font-mono text-[10px] font-medium text-[#38BDF8]"
                                    >
                                      CIPS
                                    </span>
                                  )}
                                  {net.sepa && net.brics === 'none' && net.cips !== 'direct' && (
                                    <span
                                      data-tooltip="Zone SEPA (virements européens en euros)"
                                      data-tooltip-tone="blue"
                                      className="rounded bg-[#4F8FF7]/14 px-1 py-0.2 font-mono text-[10px] font-medium text-[#8AB8FF]"
                                    >
                                      SEPA
                                    </span>
                                  )}
                                </>
                              );
                            })()}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-col items-end gap-0.5">
                        <span
                          className={`rounded-md border px-2 py-0.5 font-mono text-xs font-semibold tabular-nums ${badgeColor}`}
                        >
                          {formatSigned(item.pouvoirDeViePct)}
                        </span>
                        <span className="flex items-center gap-0.5 font-mono text-[10px] tabular-nums text-[#9AA5B4]">
                          {item.deltaTrendPct >= 0 ? (
                            <TrendingUp className="h-2.5 w-2.5 text-[#2EC486]" />
                          ) : (
                            <TrendingDown className="h-2.5 w-2.5 text-[#E5534B]" />
                          )}
                          {formatSigned(item.deltaTrendPct)}
                        </span>
                      </div>
                    </div>

                    {/* Living Standard Equivalent + Proportional Bar */}
                    {(() => {
                      const equiv = Math.max(0, refAmount * (1 + item.pouvoirDeViePct / 100));
                      const delta = equiv - refAmount;
                      const dSign = delta >= 0 ? '+' : '-';
                      const textTone = isPlus50
                        ? 'text-[#D4AF5F]'
                        : isPositive
                          ? 'text-[#2EC486]'
                          : 'text-[#F27972]';
                      return (
                        <div className="flex items-center justify-between gap-2.5 pl-7">
                          <span className={`shrink-0 font-mono text-[11px] tabular-nums ${textTone}`}>
                            Équiv. {Math.round(equiv).toLocaleString('fr-FR')} {refRecord.symbol} (
                            {dSign}
                            {Math.round(Math.abs(delta)).toLocaleString('fr-FR')} {refRecord.symbol})
                          </span>
                          <div className="flex flex-1 items-center gap-1.5">
                            <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                                style={{ width: `${barPct}%` }}
                              />
                            </div>
                            {isPlus50 && (
                              <span className="font-mono text-[10px] font-medium text-[#D4AF5F]">
                                +50%
                              </span>
                            )}
                            {isPlus10 && (
                              <span className="font-mono text-[10px] font-medium text-[#2EC486]">
                                +10%
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })()}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
