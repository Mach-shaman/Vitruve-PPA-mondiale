import { useEffect, useMemo, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Search, TrendingDown, TrendingUp, X } from 'lucide-react';
import type {
  BtcCurrencyComparison,
  BtcMarketData,
  BtcSort,
  CatalogScope,
  CurrencyPpaRecord,
} from '../types/ppa';
import {
  formatInCountryFr,
  formatSignedPct,
  getDisplayCode,
} from '../utils/ppaCalculations';
import {
  getCountryTaxTransparency,
  getCrsShortBadge,
  getFatcaShortBadge,
} from '../data/taxTransparency';

interface BtcComparisonPanelProps {
  refRecord: CurrencyPpaRecord;
  refAmount: number;
  catalogScope: CatalogScope;
  btc: BtcMarketData;
  items: BtcCurrencyComparison[];
  totalCount: number;
  sort: BtcSort;
  onChangeSort: (s: BtcSort) => void;
  search: string;
  onChangeSearch: (q: string) => void;
  selectedCountryCode: string | null;
  onSelectCountry: (countryCode: string) => void;
  isWideSidebar?: boolean;
}

const SORT_TABS: Array<{ id: BtcSort; label: string }> = [
  { id: 'btc_ppa_desc', label: 'Pouvoir 1 BTC (PPA)' },
  { id: 'vs_btc_1y_desc', label: 'Devise vs BTC (1 an)' },
  { id: 'vs_btc_2021_desc', label: 'Depuis 2021' },
];

function formatCompactPrice(val: number, symbol: string): string {
  if (!Number.isFinite(val)) return `— ${symbol}`;
  if (val >= 1_000_000) {
    return `${(val / 1_000_000).toFixed(2).replace('.', ',')} M ${symbol}`;
  }
  return `${Math.round(val).toLocaleString('fr-FR')} ${symbol}`;
}

export function BtcComparisonPanel({
  refRecord,
  refAmount,
  catalogScope,
  btc,
  items,
  totalCount,
  sort,
  onChangeSort,
  search,
  onChangeSearch,
  selectedCountryCode,
  onSelectCountry,
  isWideSidebar = false,
}: BtcComparisonPanelProps) {
  const btcPriceInRef = btc.priceUsd * refRecord.liveFxPerUsd;
  const amountInBtc = btcPriceInRef > 0 ? refAmount / btcPriceInRef : 0;
  const amountInSats = Math.round(amountInBtc * 100_000_000);

  const selectedItem = useMemo(
    () => items.find((i) => i.record.countryCode === selectedCountryCode) ?? null,
    [items, selectedCountryCode]
  );

  const sourceLabel =
    btc.source === 'binance'
      ? 'Binance Spot Live'
      : btc.source === 'coinbase'
        ? 'Coinbase Spot Live'
        : 'Instantané BTC';

  const isSideBySide = isWideSidebar && Boolean(selectedItem);
  const compactBtcHeader = Boolean(selectedItem) && !isSideBySide;
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const selectedItemRef = useRef<HTMLLIElement | null>(null);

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
  }, [selectedCountryCode, compactBtcHeader]);

  return (
    <div
      className={`flex min-h-0 flex-1 overflow-hidden ${
        isSideBySide ? 'flex-row' : 'flex-col'
      }`}
    >
      {/* Selected Currency-vs-BTC Detail Drawer (top on mobile, bottom on narrow desktop, right column on wide sidebar) */}
      <AnimatePresence mode="wait">
        {selectedItem && (
          <div
            className={
              isSideBySide
                ? 'order-2 flex min-h-0 w-[46%] min-w-[330px] max-w-[460px] shrink-0 flex-col overflow-y-auto border-l border-[#F7931A]/25'
                : 'order-1 shrink-0 lg:order-2 lg:max-h-[48%] lg:min-h-0 lg:overflow-y-auto'
            }
          >
            <BtcDetailCard
              key={selectedItem.record.countryCode}
              item={selectedItem}
              refRecord={refRecord}
              refAmount={refAmount}
              amountInBtc={amountInBtc}
              amountInSats={amountInSats}
              sideBySide={isSideBySide}
              onClose={() => onSelectCountry(selectedItem.record.countryCode)}
            />
          </div>
        )}
      </AnimatePresence>

      {/* Left / Main Column: Live BTC Header + Scrollable Currency Ranking */}
      <div
        className={
          isSideBySide
            ? 'order-1 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden'
            : 'order-2 flex min-h-0 flex-1 flex-col overflow-hidden lg:order-1 lg:min-h-[180px]'
        }
      >
      {/* Live Bitcoin Ticker & Conversion Header */}
      <div
        className={`shrink-0 border-b border-white/10 px-4 ${
          compactBtcHeader ? 'py-2' : 'pb-3 pt-3'
        }`}
      >
        <div
          className={`rounded-xl border border-[#F7931A]/35 bg-gradient-to-br from-[#F7931A]/12 via-[#11161F] to-[#0A0D12] ${
            compactBtcHeader ? 'px-2.5 py-2' : 'p-3'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#F7931A]/50 bg-[#F7931A]/18 font-mono text-sm font-bold text-[#F7931A]">
                ₿
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="font-mono text-base font-semibold tabular-nums text-[#F3EFE6]">
                    {formatCompactPrice(btcPriceInRef, refRecord.symbol)}
                  </span>
                  <span
                    className={`font-mono text-[11px] font-semibold tabular-nums ${
                      btc.change24hPct >= 0 ? 'text-[#2EC486]' : 'text-[#E5534B]'
                    }`}
                  >
                    {formatSignedPct(btc.change24hPct)} 24h
                  </span>
                </div>
                <div className="truncate text-[11px] text-[#9AA5B4]">
                  1 BTC = {Math.round(btc.priceUsd).toLocaleString('fr-FR')} $ · {sourceLabel}
                </div>
              </div>
            </div>
            <span className="shrink-0 font-mono text-[11px] tabular-nums text-[#9AA5B4]">
              {items.length}/{totalCount}
            </span>
          </div>

          {!compactBtcHeader && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2 text-[11px]">
              <span className="text-[#9AA5B4]">
                Votre montant ({Math.round(refAmount).toLocaleString('fr-FR')} {refRecord.symbol}) :
              </span>
              <span className="font-mono font-semibold tabular-nums text-[#F7931A]">
                {amountInBtc.toFixed(5).replace('.', ',')} BTC ·{' '}
                <span className="text-[#F3EFE6]/85">
                  {amountInSats.toLocaleString('fr-FR')} sats
                </span>
              </span>
            </div>
          )}
        </div>

        {/* Sort Pills */}
        <div
          className={`${compactBtcHeader ? 'mt-1.5' : 'mt-2.5'} flex flex-wrap items-center gap-1.5`}
          role="tablist"
          aria-label="Mode de comparaison face au Bitcoin"
        >
          {SORT_TABS.map((tab) => {
            const active = sort === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChangeSort(tab.id)}
                className={`pressable cursor-pointer whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-[#F7931A] text-[#0A0D12] shadow-sm'
                    : 'border border-white/10 bg-[#0A0D12]/70 text-[#9AA5B4] hover:border-[#F7931A]/45 hover:text-[#F3EFE6]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Search Input */}
        <div className="relative mt-2">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9AA5B4]" />
          <input
            type="text"
            value={search}
            onChange={(e) => onChangeSearch(e.target.value)}
            placeholder="Filtrer une devise face au BTC…"
            aria-label="Filtrer les devises face au Bitcoin"
            className="w-full rounded-lg border border-white/10 bg-[#0A0D12]/80 py-1.5 pl-8 pr-7 text-xs text-[#F3EFE6] placeholder:text-[#9AA5B4]/80 focus:border-[#F7931A]/55 focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => onChangeSearch('')}
              aria-label="Effacer le filtre BTC"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer rounded p-1 text-[#9AA5B4] hover:text-[#F3EFE6]"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable BTC Ranking List */}
      <div
        ref={listScrollRef}
        className="max-h-[60vh] min-h-0 flex-1 overflow-y-auto px-3 py-2.5 lg:max-h-none"
      >
        <ul className="space-y-1.5" role="list">
          {items.map((item) => {
            const isSelected = item.record.countryCode === selectedCountryCode;
            const primaryPct =
              sort === 'vs_btc_1y_desc'
                ? item.fiatVsBtc1YPct
                : sort === 'vs_btc_2021_desc'
                  ? item.fiatVsBtcSince2021Pct
                  : item.btcLivingPowerVsRefPct;

            const isPositive = primaryPct >= 0;
            const badgeClass =
              primaryPct >= 50
                ? 'border-[#F7931A]/55 bg-[#F7931A]/16 text-[#F7931A]'
                : isPositive
                  ? 'border-[#2EC486]/45 bg-[#2EC486]/12 text-[#2EC486]'
                  : 'border-[#E5534B]/45 bg-[#E5534B]/12 text-[#F27972]';

            const barPct = Math.min(100, Math.max(4, (Math.abs(primaryPct) / 140) * 100));
            const barColor =
              primaryPct >= 50
                ? 'bg-gradient-to-r from-[#D4AF5F] to-[#F7931A]'
                : isPositive
                  ? 'bg-[#2EC486]'
                  : 'bg-[#E5534B]';

            return (
              <li
                key={item.record.countryCode}
                ref={isSelected ? selectedItemRef : undefined}
                className={isSelected && compactBtcHeader ? 'sticky bottom-0 top-0 z-10' : undefined}
              >
                <button
                  type="button"
                  onClick={() => onSelectCountry(item.record.countryCode)}
                  aria-pressed={isSelected}
                  className={`pressable group flex w-full cursor-pointer flex-col gap-1.5 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                    isSelected
                      ? 'vitruve-row-selected-btc'
                      : 'border-white/[0.06] bg-[#0A0D12]/55 hover:border-[#F7931A]/35 hover:bg-[#141B26]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="w-5 shrink-0 font-mono text-[11px] tabular-nums text-[#9AA5B4]">
                        #{item.rank}
                      </span>
                      <span className="flex h-7 w-12 shrink-0 items-center justify-center rounded-md border border-white/10 bg-[#11161F] font-mono text-[11px] font-semibold text-[#F3EFE6] group-hover:border-[#F7931A]/40">
                        {getDisplayCode(item.record, catalogScope)}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-[#F3EFE6]">
                          {item.record.countryNameFr}
                        </div>
                        <div className="truncate font-mono text-[11px] tabular-nums text-[#9AA5B4]">
                          1 BTC = {formatCompactPrice(item.btcPriceLocal, item.record.symbol)}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-0.5">
                      <span
                        className={`rounded-md border px-2 py-0.5 font-mono text-xs font-semibold tabular-nums ${badgeClass}`}
                      >
                        {formatSignedPct(primaryPct)}
                      </span>
                      <span className="flex items-center gap-0.5 font-mono text-[10px] tabular-nums text-[#9AA5B4]">
                        {item.fiatVsBtc1YPct >= 0 ? (
                          <TrendingUp className="h-2.5 w-2.5 text-[#2EC486]" />
                        ) : (
                          <TrendingDown className="h-2.5 w-2.5 text-[#E5534B]" />
                        )}
                        1a {formatSignedPct(item.fiatVsBtc1YPct)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2.5 pl-7">
                    <span className="shrink-0 font-mono text-[11px] tabular-nums text-[#F7931A]/90">
                      1 BTC ≈ {formatCompactPrice(item.oneBtcPpaPowerInRef, refRecord.symbol)} PPA
                    </span>
                    <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                        style={{ width: `${barPct}%` }}
                      />
                    </div>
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

function BtcDetailCard({
  item,
  refRecord,
  refAmount,
  amountInBtc,
  amountInSats,
  sideBySide = false,
  onClose,
}: {
  item: BtcCurrencyComparison;
  refRecord: CurrencyPpaRecord;
  refAmount: number;
  amountInBtc: number;
  amountInSats: number;
  sideBySide?: boolean;
  onClose: () => void;
}) {
  const svgChart = useMemo(() => {
    const pts = item.btcHistoryLocal;
    const width = 320;
    const height = 74;
    const padX = 14;
    const padY = 12;
    const values = pts.map((p) => p.btcPriceLocal);
    const minVal = Math.min(...values) * 0.9;
    const maxVal = Math.max(...values) * 1.06;
    const span = Math.max(maxVal - minVal, 1);

    const coords = pts.map((pt, idx) => {
      const x =
        pts.length === 1
          ? width / 2
          : padX + (idx / (pts.length - 1)) * (width - padX * 2);
      const y = height - padY - ((pt.btcPriceLocal - minVal) / span) * (height - padY * 2);
      return { ...pt, x, y };
    });

    const pathD = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const areaD =
      coords.length > 1
        ? `${pathD} L ${coords[coords.length - 1].x.toFixed(1)} ${height - padY} L ${coords[0].x.toFixed(1)} ${height - padY} Z`
        : '';

    return { width, height, coords, pathD, areaD };
  }, [item.btcHistoryLocal]);

  return (
    <motion.section
      initial={{ opacity: 0, y: 12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 10, scale: 0.98 }}
      transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
      className={`bg-[#11161F] px-4 py-3 ${
        sideBySide
          ? 'border-0'
          : 'border-b border-[#F7931A]/30 lg:border-b-0 lg:border-t'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2 text-xs text-[#9AA5B4]">
            <span className="font-mono font-semibold text-[#F7931A]">₿ BTC</span>
            <ArrowRight className="h-3.5 w-3.5 text-[#9AA5B4]" />
            <span className="font-mono font-semibold text-[#F3EFE6]">
              {item.record.currencyCode}
            </span>
            <span className="text-[#9AA5B4]/60">·</span>
            <span>{item.record.countryNameFr}</span>
            {(() => {
              const tax = getCountryTaxTransparency(item.record.countryCode);
              return (
                <>
                  <span className="rounded bg-[#4F8FF7]/14 px-1 py-0.2 font-mono text-[10px] text-[#8AB8FF]">
                    {getCrsShortBadge(tax.crs, item.record.countryCode)}
                  </span>
                  <span className="rounded bg-[#D4AF5F]/14 px-1 py-0.2 font-mono text-[10px] text-[#E8C97A]">
                    {getFatcaShortBadge(tax.fatca)}
                  </span>
                </>
              );
            })()}
          </div>
          <div className="mt-0.5 flex items-baseline gap-2">
            <span className="font-mono text-xl font-semibold tabular-nums text-[#F7931A]">
              {formatCompactPrice(item.btcPriceLocal, item.record.symbol)}
            </span>
            <span className="text-[11px] text-[#9AA5B4]">pour 1 BTC</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fermer la fiche Bitcoin"
          className="pressable flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-[#0A0D12] text-[#9AA5B4] hover:border-[#F7931A]/45 hover:text-[#F3EFE6]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <p className="mt-2 rounded-xl border border-white/10 bg-[#0A0D12]/80 p-2.5 text-xs leading-relaxed text-[#F3EFE6]/90">
        <strong className="font-mono text-[#F7931A]">1 BTC</strong> dépensé{' '}
        <strong className="text-[#F3EFE6]">
          {formatInCountryFr(item.record.countryCode, item.record.countryNameFr)}
        </strong>{' '}
        offre l&apos;équivalent de{' '}
        <span className="font-mono font-semibold text-[#2EC486]">
          {formatCompactPrice(item.oneBtcPpaPowerInRef, refRecord.symbol)}
        </span>{' '}
        de niveau de vie ({formatSignedPct(item.btcLivingPowerVsRefPct)} vs {refRecord.countryNameFr}).
        Vos {Math.round(refAmount).toLocaleString('fr-FR')} {refRecord.symbol} représentent{' '}
        <span className="font-mono text-[#F7931A]">
          {amountInBtc.toFixed(5).replace('.', ',')} BTC
        </span>{' '}
        ({amountInSats.toLocaleString('fr-FR')} sats).
      </p>

      <div className="mt-2 grid grid-cols-3 gap-2">
        <div className="rounded-lg border border-white/10 bg-[#0A0D12]/60 p-2">
          <div className="text-[11px] text-[#9AA5B4]">vs BTC (1 an)</div>
          <div
            className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
              item.fiatVsBtc1YPct >= 0 ? 'text-[#2EC486]' : 'text-[#E5534B]'
            }`}
          >
            {formatSignedPct(item.fiatVsBtc1YPct)}
          </div>
        </div>
        <div className="rounded-lg border border-white/10 bg-[#0A0D12]/60 p-2">
          <div className="text-[11px] text-[#9AA5B4]">vs BTC (2021)</div>
          <div
            className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
              item.fiatVsBtcSince2021Pct >= 0 ? 'text-[#2EC486]' : 'text-[#E5534B]'
            }`}
          >
            {formatSignedPct(item.fiatVsBtcSince2021Pct)}
          </div>
        </div>
        <div className="rounded-lg border border-white/10 bg-[#0A0D12]/60 p-2">
          <div className="text-[11px] text-[#9AA5B4]">1 {item.record.symbol} en sats</div>
          <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[#F3EFE6]">
            {item.satsPerUnitLocal >= 10
              ? Math.round(item.satsPerUnitLocal).toLocaleString('fr-FR')
              : item.satsPerUnitLocal.toFixed(1).replace('.', ',')}
          </div>
        </div>
      </div>

      {/* Historical 1 BTC Price in Local Currency */}
      <div className="mt-2 rounded-xl border border-white/10 bg-[#0A0D12]/60 p-2.5">
        <div className="flex items-center justify-between text-[11px] text-[#9AA5B4]">
          <span>Cours d&apos;1 BTC en {item.record.currencyCode} (2021 → Live)</span>
          <span className="font-mono text-[#F7931A]">₿ / {item.record.currencyCode}</span>
        </div>
        <svg
          viewBox={`0 0 ${svgChart.width} ${svgChart.height}`}
          className="mt-1 h-14 w-full overflow-visible"
          role="img"
          aria-label={`Évolution du cours du Bitcoin en ${item.record.currencyCode}`}
        >
          <defs>
            <linearGradient id="btcChartGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#F7931A" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#F7931A" stopOpacity="0.01" />
            </linearGradient>
          </defs>
          {svgChart.areaD && <path d={svgChart.areaD} fill="url(#btcChartGrad)" />}
          <path
            d={svgChart.pathD}
            fill="none"
            stroke="#F7931A"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {svgChart.coords.map((pt) => (
            <g key={pt.label}>
              <circle
                cx={pt.x}
                cy={pt.y}
                r={pt.label === 'Live' ? 3.6 : 2.4}
                fill={pt.label === 'Live' ? '#F3EFE6' : '#F7931A'}
                stroke="#0A0D12"
                strokeWidth="1.2"
              />
              <text
                x={pt.x}
                y={svgChart.height - 1}
                textAnchor="middle"
                fill="#9AA5B4"
                fontSize="8.5"
                fontFamily="JetBrains Mono, monospace"
              >
                {pt.label}
              </text>
            </g>
          ))}
        </svg>
      </div>
    </motion.section>
  );
}
