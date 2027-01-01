import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Cpu, ExternalLink, Flame, HelpCircle, Layers, Pickaxe, Wheat, X } from 'lucide-react';
import type {
  CommoditiesDataset,
  CommodityCategory,
  CommodityPeriodPreset,
  CommodityRecord,
  CurrencyPpaRecord,
} from '../types/ppa';
import { computeCommodityChange } from '../services/commoditiesService';
import { formatSignedPct } from '../utils/ppaCalculations';

interface CommoditiesPanelProps {
  dataset: CommoditiesDataset;
  refRecord: CurrencyPpaRecord;
  refAmount: number;
  officialInflationPct: number | null;
  period: CommodityPeriodPreset;
  onChangePeriod: (p: CommodityPeriodPreset) => void;
  selectedId: string | null;
  onSelectId: (id: string | null) => void;
  isWideSidebar?: boolean;
}

type CategoryFilter = 'all' | 'energie' | 'alimentation' | 'metaux' | 'tech';

const PERIOD_OPTIONS: Array<{ id: CommodityPeriodPreset; label: string; tooltip?: string }> = [
  { id: 1999, label: '1999', tooltip: 'Depuis 1999 (lancement Euro)' },
  { id: 2002, label: '2002', tooltip: 'Depuis 2002 (billets Euro)' },
  { id: 2020, label: '2020', tooltip: 'Depuis 2020 (pré-COVID / Tech)' },
  { id: 2025, label: '2025', tooltip: 'Depuis 2025' },
  { id: 2026, label: '2026', tooltip: 'En 2026 (YTD → Live)' },
  { id: '1y', label: '1 an', tooltip: 'Variation glissante sur 12 mois' },
];

const COMMODITY_PRESET_YEARS = new Set<number>([1999, 2002, 2020, 2025, 2026]);
const ALL_COMMODITY_YEARS = Array.from({ length: 2026 - 1999 + 1 }, (_, i) => 1999 + i);

const CATEGORY_OPTIONS: Array<{ id: CategoryFilter; label: string }> = [
  { id: 'all', label: 'Tout' },
  { id: 'energie', label: 'Énergie' },
  { id: 'alimentation', label: 'Alimentation' },
  { id: 'metaux', label: 'Métaux' },
  { id: 'tech', label: 'Tech' },
];

function formatUnitPrice(val: number, symbol: string): string {
  if (!Number.isFinite(val)) return `— ${symbol}`;
  if (val >= 1000) return `${Math.round(val).toLocaleString('fr-FR')} ${symbol}`;
  if (val >= 10) return `${val.toFixed(1).replace('.', ',')} ${symbol}`;
  return `${val.toFixed(2).replace('.', ',')} ${symbol}`;
}

function formatQty(qty: number): string {
  if (!Number.isFinite(qty) || qty <= 0) return '0';
  if (qty >= 100) return Math.round(qty).toLocaleString('fr-FR');
  if (qty >= 10) return qty.toFixed(1).replace('.', ',');
  return qty.toFixed(2).replace('.', ',');
}

function getCategoryAccent(cat: CommodityCategory): string {
  if (cat === 'energie') return '#F59E0B';
  if (cat === 'alimentation') return '#2EC486';
  if (cat === 'metaux') return '#D4AF5F';
  if (cat === 'tech') return '#38BDF8';
  return '#4F8FF7';
}

function getCategoryLabel(cat: CommodityCategory): string {
  if (cat === 'energie') return 'Énergie';
  if (cat === 'alimentation') return 'Alimentation';
  if (cat === 'metaux') return 'Métaux';
  if (cat === 'tech') return 'Composants PC';
  return 'Indice';
}

function pluralizeUnitFr(unit: string, qty: number): string {
  if (qty < 2) return unit;
  if (unit === 'kit 32 Go') return 'kits 32 Go';
  if (unit === 'CPU' || unit === 'kg' || unit === 'MMBtu' || unit.endsWith('s')) return unit;
  return `${unit}s`;
}

export function CommoditiesPanel({
  dataset,
  refRecord,
  refAmount,
  officialInflationPct,
  period,
  onChangePeriod,
  selectedId,
  onSelectId,
  isWideSidebar = false,
}: CommoditiesPanelProps) {
  const [catFilter, setCatFilter] = useState<CategoryFilter>('all');

  const fx = refRecord.liveFxPerUsd > 0 ? refRecord.liveFxPerUsd : 1;

  // 4 headline family indices (Energy, Food, Metals, Tech Hardware)
  const familySummaries = useMemo(() => {
    const ids = ['PNRG', 'PFOOD', 'PMETA', 'PTECH'] as const;
    return ids
      .map((id) => dataset.records.find((r) => r.id === id))
      .filter((r): r is CommodityRecord => Boolean(r))
      .map((item) => ({
        item,
        stats: computeCommodityChange(item, period),
      }));
  }, [dataset.records, period]);

  // Individual concrete commodities (readable list)
  const commodityRows = useMemo(() => {
    const items = dataset.records.filter(
      (r) => !r.isIndex && (catFilter === 'all' || r.category === catFilter),
    );
    return items
      .map((item) => ({
        item,
        stats: computeCommodityChange(item, period),
        priceRef: item.latestValueUsd * fx,
        startPriceRef: computeCommodityChange(item, period).startValueUsd * fx,
      }))
      .sort((a, b) => b.stats.priceChangePct - a.stats.priceChangePct);
  }, [dataset.records, catFilter, period, fx]);

  const selectedItem = useMemo(
    () => (selectedId ? dataset.records.find((r) => r.id === selectedId) ?? null : null),
    [dataset.records, selectedId],
  );

  const isSideBySide = isWideSidebar && Boolean(selectedItem);
  const pinSelectedCommodity = Boolean(selectedItem) && !isSideBySide;
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const selectedItemRef = useRef<HTMLLIElement | null>(null);

  useEffect(() => {
    if (!selectedId) return;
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
  }, [selectedId, pinSelectedCommodity]);

  return (
    <div
      className={`flex min-h-0 flex-1 overflow-hidden ${
        isSideBySide ? 'flex-row' : 'flex-col'
      }`}
    >
      {/* Selected Commodity History Drawer */}
      <AnimatePresence mode="wait">
        {selectedItem && (
          <div
            className={
              isSideBySide
                ? 'order-2 flex min-h-0 w-[44%] min-w-[310px] max-w-[440px] shrink-0 flex-col overflow-y-auto border-l border-[#D4AF5F]/25'
                : 'order-1 shrink-0 lg:order-2 lg:max-h-[42%] lg:min-h-0 lg:overflow-y-auto'
            }
          >
            <CommodityDetailCard
              key={`${selectedItem.id}-${period}`}
              item={selectedItem}
              refRecord={refRecord}
              period={period}
              sideBySide={isSideBySide}
              onClose={() => onSelectId(null)}
            />
          </div>
        )}
      </AnimatePresence>

      {/* Main Column: Header + Scrollable Commodity Cards */}
      <div
        className={
          isSideBySide
            ? 'order-1 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden'
            : 'order-2 flex min-h-0 flex-1 flex-col overflow-hidden lg:order-1 lg:min-h-[180px]'
        }
      >
      {/* Clean Header + 4 Family Summary Cards */}
      <div className="shrink-0 border-b border-white/10 px-4 pb-3 pt-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <Layers className="h-4 w-4 text-[#D4AF5F]" />
              <h2 className="font-display text-xl font-semibold leading-tight text-[#F3EFE6]">
                Matières &amp; Composants
              </h2>
            </div>
            <p className="mt-0.5 text-[11px] text-[#9AA5B4]">
              FMI ({dataset.latestPeriod}) · Or {dataset.goldSpotLive ? 'Live' : 'Instantané'} · Hardware 2020–2026
            </p>
          </div>
          {officialInflationPct !== null && period !== '1y' && (
            <div
              data-tooltip="IPC = Indice des Prix à la Consommation (inflation officielle mesurée par l'État / Banque Mondiale)."
              className="cursor-help rounded-lg border border-white/10 bg-[#0A0D12]/80 px-2 py-1 text-right"
            >
              <div className="flex items-center justify-end gap-1 text-[10px] text-[#9AA5B4]">
                <span>IPC officiel ({refRecord.countryNameFr})</span>
                <HelpCircle className="h-2.5 w-2.5 text-[#9AA5B4]" />
              </div>
              <div className="font-mono text-xs font-semibold tabular-nums text-[#F3EFE6]">
                +{officialInflationPct.toFixed(1).replace('.', ',')}{'\u202F%'}
              </div>
            </div>
          )}
        </div>

        {/* 4 Family Cards: Énergie / Alimentation / Métaux / Tech */}
        <div className="mt-2.5 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {familySummaries.map(({ item, stats }) => {
            const active = selectedId === item.id;
            const accent = getCategoryAccent(item.category);
            const isUp = stats.priceChangePct >= 0;
            const cardPeriodLabel =
              stats.effectiveStartYear === '1y'
                ? 'sur 1 an'
                : stats.effectiveStartYear >= 2026
                  ? 'en 2026 (YTD)'
                  : `depuis ${stats.effectiveStartYear}`;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectId(active ? null : item.id)}
                className={`pressable cursor-pointer rounded-xl border px-2 py-1.5 text-left transition-colors ${
                  active
                    ? 'border-[#D4AF5F]/70 bg-[#171E2A]'
                    : 'border-white/10 bg-[#0A0D12]/65 hover:border-white/25'
                }`}
              >
                <div className="flex items-center gap-1 text-[10px] text-[#9AA5B4]">
                  {item.category === 'energie' && <Flame className="h-3 w-3 shrink-0 text-[#F59E0B]" />}
                  {item.category === 'alimentation' && <Wheat className="h-3 w-3 shrink-0 text-[#2EC486]" />}
                  {item.category === 'metaux' && <Pickaxe className="h-3 w-3 shrink-0 text-[#D4AF5F]" />}
                  {item.category === 'tech' && <Cpu className="h-3 w-3 shrink-0 text-[#38BDF8]" />}
                  <span className="truncate">{item.shortFr}</span>
                </div>
                <div
                  className="mt-0.5 font-mono text-xs font-bold tabular-nums"
                  style={{ color: isUp ? accent : '#2EC486' }}
                >
                  {formatSignedPct(stats.priceChangePct)}
                </div>
                <div className="truncate text-[10px] text-[#9AA5B4]">{cardPeriodLabel}</div>
              </button>
            );
          })}
        </div>

        {/* Period Pills (1999 -> 2026 + 1 an) + Exact Year Picker */}
        <div
          className="mt-2.5 flex flex-wrap items-center gap-1"
          role="group"
          aria-label="Période matières premières"
        >
          {PERIOD_OPTIONS.map((opt) => {
            const active = period === opt.id;
            return (
              <button
                key={String(opt.id)}
                type="button"
                onClick={() => onChangePeriod(opt.id)}
                data-tooltip={opt.tooltip}
                className={`pressable flex-1 min-w-[42px] cursor-pointer rounded-lg px-1.5 py-1 font-mono text-[11px] font-medium tabular-nums transition-colors ${
                  active
                    ? 'bg-[#D4AF5F] text-[#0A0D12] shadow-sm'
                    : 'border border-white/10 bg-[#0A0D12]/70 text-[#9AA5B4] hover:border-[#D4AF5F]/45 hover:text-[#F3EFE6]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
          <select
            aria-label="Choisir une année de départ de 1999 à 2026"
            value={typeof period === 'number' ? period : 2025}
            onChange={(e) => onChangePeriod(Number(e.target.value))}
            data-tooltip="Toutes les années disponibles (1999 → 2026)"
            className={`w-[70px] shrink-0 cursor-pointer rounded-lg border px-1.5 py-1 font-mono text-[11px] font-medium tabular-nums transition-colors focus:outline-none ${
              typeof period === 'number' && !COMMODITY_PRESET_YEARS.has(period)
                ? 'border-[#D4AF5F] bg-[#D4AF5F] text-[#0A0D12] shadow-sm'
                : 'border-white/10 bg-[#0A0D12]/70 text-[#9AA5B4] hover:border-[#D4AF5F]/45 hover:text-[#F3EFE6]'
            }`}
          >
            {ALL_COMMODITY_YEARS.map((yr) => (
              <option key={yr} value={yr} className="bg-[#11161F] text-[#F3EFE6]">
                {yr}
              </option>
            ))}
          </select>
        </div>

        {/* Category Filter Tabs */}
        <div className="mt-2 flex flex-wrap items-center gap-1 sm:flex-nowrap" role="tablist" aria-label="Filtrer par famille de matières et composants">
          {CATEGORY_OPTIONS.map((opt) => {
            const active = catFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCatFilter(opt.id)}
                className={`pressable flex-1 cursor-pointer whitespace-nowrap rounded-lg px-2 py-1 text-[11px] font-medium transition-colors ${
                  active
                    ? 'bg-[#171E2A] text-[#F3EFE6] ring-1 ring-[#D4AF5F]/45'
                    : 'bg-[#0A0D12]/50 text-[#9AA5B4] hover:text-[#F3EFE6]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable, Super-Readable Commodity Cards */}
      <div
        ref={listScrollRef}
        className="min-h-0 flex-1 overflow-y-auto px-3 py-2.5"
      >
        <ul className="space-y-1.5" role="list">
          {commodityRows.map(({ item, stats, priceRef, startPriceRef }) => {
            const isSelected = item.id === selectedId;
            const accent = getCategoryAccent(item.category);
            const qtyNow = priceRef > 0 ? refAmount / priceRef : 0;
            const qtyStart = startPriceRef > 0 ? refAmount / startPriceRef : 0;
            const fasterThanCpi =
              officialInflationPct !== null &&
              period !== '1y' &&
              stats.priceChangePct > officialInflationPct;

            const badgeClass =
              stats.priceChangePct >= 150
                ? 'border-[#E5534B]/50 bg-[#E5534B]/14 text-[#F27972]'
                : stats.priceChangePct >= 0
                  ? 'border-[#F59E0B]/45 bg-[#F59E0B]/12 text-[#F7B955]'
                  : 'border-[#2EC486]/45 bg-[#2EC486]/12 text-[#2EC486]';

            return (
              <li
                key={item.id}
                ref={isSelected ? selectedItemRef : undefined}
                className={isSelected && pinSelectedCommodity ? 'sticky bottom-0 top-0 z-10' : undefined}
              >
                <button
                  type="button"
                  onClick={() => onSelectId(isSelected ? null : item.id)}
                  aria-pressed={isSelected}
                  className={`pressable flex w-full cursor-pointer flex-col gap-1.5 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                    isSelected
                      ? 'vitruve-row-selected'
                      : 'border-white/[0.06] bg-[#0A0D12]/55 hover:border-[#D4AF5F]/35 hover:bg-[#141B26]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: accent }}
                        />
                        <span className="truncate text-sm font-medium text-[#F3EFE6]">
                          {item.nameFr}
                        </span>
                        {item.isSpotLive && (
                          <span className="rounded bg-[#2EC486]/15 px-1 py-0.2 font-mono text-[10px] font-semibold text-[#2EC486]">
                            LIVE
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] tabular-nums text-[#9AA5B4]">
                        {formatUnitPrice(priceRef, refRecord.symbol)} / {item.unitLabelFr}
                        <span className="text-[#9AA5B4]/45"> · </span>
                        <span>{getCategoryLabel(item.category)}</span>
                      </div>
                      {item.modelsNoteFr && (
                        <div className="mt-0.5 truncate text-[10px] text-[#9AA5B4]">
                          {item.modelsNoteFr}
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-0.5">
                      <span
                        className={`rounded-md border px-2 py-0.5 font-mono text-xs font-semibold tabular-nums ${badgeClass}`}
                      >
                        {formatSignedPct(stats.priceChangePct)}
                      </span>
                      {fasterThanCpi && (
                        <span className="text-[10px] text-[#F27972]/90">
                          &gt; inflation officielle
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Concrete Everyday Buying Power Comparison */}
                  <div className="flex items-center justify-between gap-2 border-t border-white/[0.05] pt-1.5 text-[11px] text-[#9AA5B4]">
                    <span className="truncate">
                      Pour {Math.round(refAmount).toLocaleString('fr-FR')} {refRecord.symbol} :{' '}
                      <strong className="font-mono text-[#F3EFE6]">
                        {formatQty(qtyNow)} {pluralizeUnitFr(item.unitLabelFr, qtyNow)}
                      </strong>
                    </span>
                    <span className="shrink-0 font-mono text-[10px] tabular-nums text-[#9AA5B4]">
                      vs {formatQty(qtyStart)} (
                      {stats.effectiveStartYear === '1y'
                        ? 'il y a 1 an'
                        : stats.effectiveStartYear}
                      )
                    </span>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      </div>
    </div>
  );
}

function CommodityDetailCard({
  item,
  refRecord,
  period,
  sideBySide = false,
  onClose,
}: {
  item: CommodityRecord;
  refRecord: CurrencyPpaRecord;
  period: CommodityPeriodPreset;
  sideBySide?: boolean;
  onClose: () => void;
}) {
  const stats = useMemo(() => computeCommodityChange(item, period), [item, period]);
  const fx = refRecord.liveFxPerUsd > 0 ? refRecord.liveFxPerUsd : 1;
  const accent = getCategoryAccent(item.category);

  const chart = useMemo(() => {
    const startYr = period === '1y' ? 2020 : period;
    const rawPts: Array<{ year: number; label: string; value: number }> = Object.entries(item.yearlyUsd)
      .map(([yr, v]) => ({
        year: Number(yr),
        label: String(yr),
        value: item.isIndex ? v : v * fx,
      }))
      .filter((p) => p.year >= startYr && p.value > 0)
      .sort((a, b) => a.year - b.year);

    // When only the latest year (e.g. 2026) is selected, show a clean 2-point YTD -> Live curve
    const pts =
      rawPts.length === 1
        ? [
            rawPts[0],
            {
              year: rawPts[0].year,
              label: 'Live',
              value: item.isIndex ? item.latestValueUsd : item.latestValueUsd * fx,
            },
          ]
        : rawPts;

    if (pts.length < 2) return null;

    const width = 320;
    const height = 74;
    const padX = 12;
    const padY = 10;
    const vals = pts.map((p) => p.value);
    const minV = Math.min(...vals) * 0.92;
    const maxV = Math.max(...vals) * 1.05;
    const span = Math.max(maxV - minV, 0.01);

    const coords = pts.map((p, idx) => ({
      ...p,
      x: padX + (idx / (pts.length - 1)) * (width - padX * 2),
      y: height - padY - ((p.value - minV) / span) * (height - padY * 2),
    }));

    const pathD = coords
      .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const areaD = `${pathD} L ${coords[coords.length - 1].x.toFixed(1)} ${height - padY} L ${coords[0].x.toFixed(1)} ${height - padY} Z`;

    return {
      width,
      height,
      pathD,
      areaD,
      first: coords[0],
      last: coords[coords.length - 1],
    };
  }, [item, period, fx]);

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 10 }}
      transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
      className={`bg-[#11161F] px-4 py-3 ${
        sideBySide
          ? 'border-0'
          : 'border-b border-[#D4AF5F]/30 lg:border-b-0 lg:border-t'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2 text-xs text-[#9AA5B4]">
            <span className="font-semibold text-[#F3EFE6]">{item.nameFr}</span>
            <span>·</span>
            <span className="font-mono text-[11px]">
              {item.isIndex
                ? `${item.latestValueUsd.toFixed(1).replace('.', ',')} pts`
                : `${formatUnitPrice(item.latestValueUsd * fx, refRecord.symbol)} / ${item.unitLabelFr}`}
            </span>
          </div>
          <div className="mt-0.5 flex items-baseline gap-2">
            <span
              className="font-mono text-lg font-bold tabular-nums"
              style={{ color: stats.priceChangePct >= 0 ? '#F27972' : '#2EC486' }}
            >
              {formatSignedPct(stats.priceChangePct)}
            </span>
            <span className="text-[11px] text-[#9AA5B4]">
              {stats.priceChangePct >= 0 ? 'de hausse' : 'de baisse'} (
              {stats.effectiveStartYear === '1y'
                ? 'sur 1 an'
                : stats.effectiveStartYear >= 2026
                  ? 'en 2026 (YTD)'
                  : `depuis ${stats.effectiveStartYear}`}
              ) · Pouvoir d&apos;achat{' '}
              <span className="font-mono font-semibold text-[#F3EFE6]">
                {formatSignedPct(stats.fiatPowerChangePct)}
              </span>
            </span>
          </div>
          {item.modelsNoteFr && (
            <p className="mt-1 text-[10px] text-[#9AA5B4]">{item.modelsNoteFr}</p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer le graphique matière première ou composant"
          className="pressable flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-[#0A0D12] text-[#9AA5B4] hover:text-[#F3EFE6]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {chart && (
        <div className="mt-2 rounded-xl border border-white/10 bg-[#0A0D12]/65 p-2.5">
          <div className="flex items-center justify-between text-[10px] text-[#9AA5B4]">
            <span>
              {item.category === 'tech' ? 'Évolution marché' : 'Évolution FMI'} ({chart.first.label} → {chart.last.label})
            </span>
            {item.category === 'tech' ? (
              <span className="font-mono text-[#38BDF8]">
                {item.sourceLabelFr ?? 'Marché PC · MSRP & Retail USD'}
              </span>
            ) : (
              <a
                href="https://www.imf.org/en/Research/commodity-prices"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[#D4AF5F] hover:underline"
              >
                Source FMI PCPS
                <ExternalLink className="h-2.5 w-2.5" />
              </a>
            )}
          </div>
          <svg viewBox={`0 0 ${chart.width} ${chart.height}`} className="mt-1 h-14 w-full overflow-visible">
            <defs>
              <linearGradient id="commodityFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={accent} stopOpacity="0.32" />
                <stop offset="100%" stopColor={accent} stopOpacity="0.02" />
              </linearGradient>
            </defs>
            <path d={chart.areaD} fill="url(#commodityFill)" />
            <path
              d={chart.pathD}
              fill="none"
              stroke={accent}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx={chart.last.x} cy={chart.last.y} r="3.4" fill="#F3EFE6" stroke={accent} strokeWidth="1.5" />
            <text x={chart.first.x} y={chart.height - 1} fill="#9AA5B4" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
              {chart.first.label}
            </text>
            <text x={chart.last.x} y={chart.height - 1} textAnchor="end" fill="#9AA5B4" fontSize="8.5" fontFamily="JetBrains Mono, monospace">
              {chart.last.label}
            </text>
          </svg>
        </div>
      )}
    </motion.section>
  );
}
