import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  BookOpen,
  Check,
  ChevronDown,
  HelpCircle,
  Moon,
  Plug,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  CatalogScope,
  CountryMacroData,
  CurrencyPpaRecord,
  DataSourceMetadata,
  ThemeMode,
} from '../types/ppa';
import { getDisplayCode, matchesCountryQuery } from '../utils/ppaCalculations';
import {
  ALL_ECONOMIC_REGIMES,
  classifyEconomicRegime,
  formatSdrAmount,
  getSdrStatusMeta,
} from '../services/macroRegimeService';

interface TopCommandBarProps {
  records: CurrencyPpaRecord[];
  catalogScope: CatalogScope;
  refCountryCode: string;
  onChangeRefCountry: (countryCode: string) => void;
  refAmountText: string;
  refAmountError?: string | null;
  onChangeRefAmountText: (text: string) => void;
  onBlurRefAmount?: () => void;
  refMacro?: CountryMacroData;
  theme: ThemeMode;
  onToggleTheme: () => void;
  isMuted: boolean;
  onToggleMute: () => void;
  isLoading: boolean;
  onRefresh: () => void;
  hasUpdateAvailable?: boolean;
  onOpenConnect: () => void;
  onOpenMethod: () => void;
}

function formatMacroPct(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(1).replace('.', ',')}\u202F%`;
}

function formatQuarterPct(val: number): string {
  const decimals = val !== 0 && Math.abs(val) < 0.05 ? 2 : 1;
  const formatted = Math.abs(val) < 0.005 ? '0,0' : val.toFixed(decimals).replace('.', ',');
  return `${val > 0 ? '+' : ''}${formatted}\u202F%`;
}

export function TopCommandBar({
  records,
  catalogScope,
  refCountryCode,
  onChangeRefCountry,
  refAmountText,
  refAmountError,
  onChangeRefAmountText,
  onBlurRefAmount,
  refMacro,
  theme,
  onToggleTheme,
  isMuted,
  onToggleMute,
  isLoading,
  onRefresh,
  hasUpdateAvailable = false,
  onOpenConnect,
  onOpenMethod,
}: TopCommandBarProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [regimeOpen, setRegimeOpen] = useState(false);
  const [regimeCalcOpen, setRegimeCalcOpen] = useState(false);
  const [sdrHelpOpen, setSdrHelpOpen] = useState(false);
  const [query, setQuery] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);
  const regimeRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const refRegime = useMemo(() => classifyEconomicRegime(refMacro), [refMacro]);

  const refRecord = useMemo(
    () => records.find((r) => r.countryCode === refCountryCode) ?? records[0],
    [records, refCountryCode]
  );

  const filteredRecords = useMemo(() => {
    if (!query.trim()) return records;
    return records.filter((r) => matchesCountryQuery(r, query));
  }, [records, query]);

  useEffect(() => {
    if (!dropdownOpen) return;
    const timer = window.setTimeout(() => searchInputRef.current?.focus(), 60);
    const handlePointerDown = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDropdownOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [dropdownOpen]);

  useEffect(() => {
    if (!regimeOpen) {
      setRegimeCalcOpen(false);
      setSdrHelpOpen(false);
      return;
    }
    const handlePointerDown = (event: MouseEvent) => {
      if (regimeRef.current && !regimeRef.current.contains(event.target as Node)) {
        setRegimeOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setRegimeOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [regimeOpen]);

  return (
    <header className="relative z-30 flex flex-wrap items-center justify-between gap-2 border-b border-[#D4AF5F]/15 bg-[#0A0D12]/90 px-3 py-2 backdrop-blur-md sm:gap-2.5 sm:px-4 sm:py-2.5 lg:min-h-16 lg:flex-nowrap lg:px-5 lg:py-2 xl:h-16 xl:px-6 xl:py-0">
      {/* Brand identity */}
      <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
        <div
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#D4AF5F]/35 bg-[#11161F] text-[#F3EFE6] sm:h-9 sm:w-9"
          aria-hidden="true"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none">
            <circle cx="12" cy="12" r="9.5" stroke="#D4AF5F" strokeWidth="1.2" opacity="0.85" />
            <rect x="4.5" y="4.5" width="15" height="15" stroke="#D4AF5F" strokeWidth="1" opacity="0.45" />
            <circle cx="12" cy="7.5" r="1.4" fill="currentColor" />
            <path
              d="M6.2 10.2L12 11.4L17.8 10.2M12 11.4V15.4M12 15.4L8.6 19.2M12 15.4L15.4 19.2"
              stroke="currentColor"
              strokeWidth="1.3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <div className="leading-tight">
          <div className="flex items-baseline gap-1.5 whitespace-nowrap">
            <h1 className="font-display text-xl font-semibold leading-none tracking-tight text-[#F3EFE6] sm:text-2xl">
              Vitruve
            </h1>
            <span className="font-mono text-[11px] text-[#D4AF5F] sm:text-xs">PPA</span>
          </div>
          <p className="hidden whitespace-nowrap text-[11px] text-[#9AA5B4] 2xl:block">
            Observatoire du pouvoir d&apos;achat monétaire
          </p>
        </div>
      </div>

      {/* Reference currency selector + Reference amount input + Live Regime */}
      <div className="order-3 flex w-full min-w-0 flex-wrap items-center gap-1.5 sm:flex-nowrap sm:gap-2 lg:order-2 lg:w-auto lg:flex-1 lg:justify-center">
        <div className="relative min-w-0 flex-1 lg:flex-initial" ref={dropdownRef}>
          <button
            type="button"
            onClick={() => setDropdownOpen((prev) => !prev)}
            aria-haspopup="listbox"
            aria-expanded={dropdownOpen}
            className="pressable flex h-10 w-full min-w-0 cursor-pointer items-center justify-between gap-2 overflow-hidden rounded-xl border border-[#D4AF5F]/30 bg-[#11161F] px-2.5 py-1 text-left hover:border-[#D4AF5F]/60 hover:bg-[#171E2A] sm:h-[42px] sm:px-3 lg:w-[235px] xl:w-[295px]"
          >
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-6 min-w-[2.4rem] shrink-0 items-center justify-center rounded-md border border-[#D4AF5F]/25 bg-[#D4AF5F]/10 px-1.5 font-mono text-[11px] font-semibold text-[#D4AF5F] sm:h-7 sm:min-w-[2.65rem] sm:text-xs">
              {refRecord ? getDisplayCode(refRecord, catalogScope) : refCountryCode}
            </span>
            <div className="min-w-0 leading-tight">
              <div className="hidden text-[10px] text-[#9AA5B4] sm:block">
                {catalogScope === 'countries' ? 'Pays de référence' : 'Monnaie de référence'}
              </div>
              <div className="truncate text-xs font-medium text-[#F3EFE6] sm:text-sm">
                {refRecord
                  ? catalogScope === 'countries'
                    ? `${refRecord.countryNameFr} (${refRecord.currencyCode})`
                    : `${refRecord.currencyNameFr} (${refRecord.symbol})`
                  : refCountryCode}
              </div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {refRecord && (
              <span className="hidden rounded-md bg-[#0A0D12] px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-[#9AA5B4] xl:inline-block">
                CPL {refRecord.liveCplUsd.toFixed(0)}
              </span>
            )}
            <ChevronDown
              className={`h-3.5 w-3.5 shrink-0 text-[#D4AF5F] transition-transform duration-200 sm:h-4 sm:w-4 ${
                dropdownOpen ? 'rotate-180' : ''
              }`}
            />
          </div>
        </button>

        <AnimatePresence>
          {dropdownOpen && (
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: -4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: -4 }}
              transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
              style={{ transformOrigin: 'top center' }}
              className="absolute left-0 top-[calc(100%+8px)] z-50 w-[min(340px,calc(100vw-24px))] overflow-hidden rounded-xl border border-[#D4AF5F]/25 bg-[#11161F] shadow-2xl shadow-black/70"
              role="listbox"
              aria-label="Choisir la monnaie de référence"
            >
              <div className="border-b border-white/10 p-2.5">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9AA5B4]" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Rechercher EUR, Vietnam, Portugal, JPY…"
                    className="w-full rounded-lg border border-white/10 bg-[#0A0D12] py-1.5 pl-8 pr-7 text-sm text-[#F3EFE6] placeholder:text-[#9AA5B4]/80 focus:border-[#D4AF5F]/60 focus:outline-none"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuery('');
                        searchInputRef.current?.focus();
                      }}
                      aria-label="Effacer la recherche de devise"
                      className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded p-0.5 text-[#9AA5B4] hover:text-[#F3EFE6]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <div className="max-h-72 overflow-y-auto p-1.5">
                {filteredRecords.length === 0 ? (
                  <p className="px-3 py-6 text-center text-xs text-[#9AA5B4]">
                    Aucun résultat trouvé pour &laquo; {query} &raquo;.
                  </p>
                ) : (
                  filteredRecords.map((item) => {
                    const isSelected = item.countryCode === refCountryCode;
                    return (
                      <button
                        key={item.countryCode}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => {
                          onChangeRefCountry(item.countryCode);
                          setDropdownOpen(false);
                          setQuery('');
                        }}
                        className={`flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 text-left transition-colors ${
                          isSelected
                            ? 'bg-[#D4AF5F]/15 text-[#F3EFE6]'
                            : 'text-[#F3EFE6]/90 hover:bg-white/[0.05]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <span className="w-11 font-mono text-xs font-semibold text-[#D4AF5F]">
                            {getDisplayCode(item, catalogScope)}
                          </span>
                          <div>
                            <div className="text-sm font-medium leading-tight">
                              {catalogScope === 'countries' ? item.countryNameFr : item.currencyNameFr}
                            </div>
                            <div className="text-[11px] text-[#9AA5B4]">
                              {catalogScope === 'countries'
                                ? `${item.currencyNameFr} · ${item.region}`
                                : `${item.countryNameFr} · ${item.region}`}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs tabular-nums text-[#9AA5B4]">
                            {item.liveCplUsd.toFixed(0)}
                          </span>
                          {isSelected && <Check className="h-4 w-4 text-[#D4AF5F]" />}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
        </div>

        {/* Reference Amount Input */}
        <div className="relative shrink-0">
          <label
            className={`flex h-10 items-center gap-1 rounded-xl border bg-[#11161F] px-2 sm:h-[42px] sm:gap-1.5 sm:px-2.5 ${
              refAmountError
                ? 'border-[#E5534B]/80 ring-1 ring-[#E5534B]/40'
                : 'border-[#D4AF5F]/30 focus-within:border-[#D4AF5F]/70'
            }`}
          >
            <span className="hidden text-[11px] text-[#9AA5B4] sm:inline">Montant</span>
            <input
              type="text"
              inputMode="decimal"
              value={refAmountText}
              onChange={(e) => onChangeRefAmountText(e.target.value)}
              onBlur={onBlurRefAmount}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  onBlurRefAmount?.();
                  e.currentTarget.blur();
                }
              }}
              aria-label="Montant dans la monnaie de référence"
              aria-invalid={Boolean(refAmountError)}
              className="w-12 bg-transparent text-right font-mono text-xs font-semibold tabular-nums text-[#F3EFE6] focus:outline-none sm:w-16 sm:text-sm"
            />
            <span className="font-mono text-xs font-semibold text-[#D4AF5F]">
              {refRecord?.symbol ?? refCountryCode}
            </span>
          </label>
          {refAmountError && (
            <span
              role="alert"
              className="absolute left-0 top-[calc(100%+4px)] z-50 whitespace-nowrap rounded-md border border-[#E5534B]/50 bg-[#0A0D12] px-2 py-0.5 text-[10px] font-medium text-[#F27972] shadow-lg"
            >
              {refAmountError}
            </span>
          )}
        </div>

        {/* Live Economic Regime Badge (Normal / Inflation / Hyperinflation / Déflation / Stagflation / Récession) */}
        <div className="relative shrink-0" ref={regimeRef}>
          <button
            type="button"
            onClick={() => setRegimeOpen((prev) => !prev)}
            aria-expanded={regimeOpen}
            aria-haspopup="dialog"
            data-tooltip={`Régime économique en direct (${refRecord?.countryNameFr ?? ''}) — Cliquer pour les détails`}
            className={`pressable flex h-10 cursor-pointer items-center gap-1.5 rounded-xl border px-2 text-left transition-colors sm:h-[42px] sm:gap-2 sm:px-2.5 ${refRegime.pillClass}`}
          >
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{
                backgroundColor: refRegime.dotHex,
                boxShadow: `0 0 8px ${refRegime.dotHex}`,
              }}
            />
            <div className="leading-tight">
              <div className="hidden text-[10px] opacity-80 sm:block">Régime</div>
              <div className="flex items-center gap-1 text-[11px] font-semibold whitespace-nowrap sm:gap-1.5 sm:text-xs">
                <span>{refRegime.labelFr}</span>
                {refMacro?.inflationYoYPct !== null && refMacro?.inflationYoYPct !== undefined && (
                  <span className="hidden font-mono text-[11px] tabular-nums opacity-85 sm:inline">
                    {formatMacroPct(refMacro.inflationYoYPct)}
                  </span>
                )}
              </div>
            </div>
            <ChevronDown
              className={`h-3.5 w-3.5 shrink-0 opacity-75 transition-transform duration-200 ${
                regimeOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          <AnimatePresence>
            {regimeOpen && (
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: -4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: -4 }}
                transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
                style={{ transformOrigin: 'top right' }}
                role="dialog"
                aria-label={`Détail du régime économique pour ${refRecord?.countryNameFr ?? ''}`}
                className="absolute right-0 top-[calc(100%+8px)] z-50 max-h-[80vh] w-[min(356px,calc(100vw-24px))] overflow-y-auto rounded-xl border border-[#D4AF5F]/25 bg-[#11161F] p-3.5 shadow-2xl shadow-black/70 lg:left-0 lg:right-auto"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Activity className="h-3.5 w-3.5 text-[#D4AF5F]" />
                    <span className="text-xs font-semibold text-[#F3EFE6]">
                      {refRecord?.countryNameFr ?? refCountryCode} · {refRegime.labelFr}
                    </span>
                  </div>
                  <span
                    className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${refRegime.pillClass}`}
                  >
                    {refRegime.labelFr}
                  </span>
                </div>

                <p className="mt-1.5 text-[11px] leading-relaxed text-[#9AA5B4]">
                  {refRegime.explanationFr}
                </p>

                {/* Live Official Inflation & GDP Metrics */}
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  <div className="rounded-lg border border-white/10 bg-[#0A0D12]/70 p-2">
                    <div className="text-[10px] text-[#9AA5B4]">Inflation annuelle (IPC)</div>
                    <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#F3EFE6]">
                      {formatMacroPct(refMacro?.inflationYoYPct)}
                    </div>
                    <div className="font-mono text-[10px] text-[#9AA5B4]">
                      {refMacro?.inflationSource ?? 'FMI'} · {refMacro?.inflationPeriod || '2026'}
                    </div>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-[#0A0D12]/70 p-2">
                    <div className="text-[10px] text-[#9AA5B4]">Croissance PIB réel</div>
                    <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#F3EFE6]">
                      {formatMacroPct(refMacro?.gdpGrowthPct)}
                    </div>
                    <div className="font-mono text-[10px] text-[#9AA5B4]">
                      {refMacro?.gdpSource ?? 'FMI'} · {refMacro?.gdpPeriod || '2026'}
                    </div>
                  </div>
                </div>

                {/* Live Official Quarterly GDP Strip (4 latest quarters Q/Q: OCDE QNA / Eurostat / FMI QNEA) */}
                {refMacro?.quarterlyGdp && refMacro.quarterlyGdp.length > 0 && (
                  <div className="mt-2 rounded-lg border border-white/10 bg-[#0A0D12]/65 p-2">
                    <div className="flex items-center justify-between text-[10px] text-[#9AA5B4]">
                      <span>PIB trimestriel (T/T)</span>
                      <span className="font-mono">
                        {refMacro.quarterlyGdpSource ?? 'OCDE'} Live
                      </span>
                    </div>
                    <div className="mt-1.5 grid grid-cols-4 gap-1">
                      {refMacro.quarterlyGdp.map((q) => {
                        const shortLabel = q.period.replace(/^20(\d\d)-Q(\d)$/, 'T$2 $1');
                        const tone =
                          q.value < 0
                            ? 'border-[#E5534B]/40 bg-[#E5534B]/12 text-[#F27972]'
                            : q.value === 0
                              ? 'border-[#D4AF5F]/35 bg-[#D4AF5F]/10 text-[#D4AF5F]'
                              : 'border-[#2EC486]/35 bg-[#2EC486]/10 text-[#2EC486]';
                        return (
                          <div
                            key={q.period}
                            className={`rounded border px-1 py-1 text-center font-mono ${tone}`}
                          >
                            <div className="text-[10px] opacity-80">{shortLabel}</div>
                            <div className="text-[11px] font-bold tabular-nums">
                              {formatQuarterPct(q.value)}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Live Official IMF SDR (DTS) & Public Debt Strip */}
                {(refMacro?.sdrHoldingsBn !== undefined && refMacro?.sdrHoldingsBn !== null) ||
                (refMacro?.publicDebtPctGdp !== undefined && refMacro?.publicDebtPctGdp !== null) ? (
                  <div className="mt-2 space-y-1.5">
                    <div className="grid grid-cols-2 gap-2">
                      {refMacro?.sdrHoldingsBn !== undefined && refMacro?.sdrHoldingsBn !== null && (() => {
                        const sdrStatus = getSdrStatusMeta(refMacro.sdrRatioPct);
                        return (
                          <div className="rounded-lg border border-white/10 bg-[#0A0D12]/70 p-2">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[10px] text-[#9AA5B4]">Réserves DTS (FMI)</span>
                              <button
                                type="button"
                                onClick={() => setSdrHelpOpen((prev) => !prev)}
                                data-tooltip="C'est quoi les DTS ?"
                                aria-label="Explication des DTS (Droits de Tirage Spéciaux)"
                                className="inline-flex h-4 w-4 cursor-pointer items-center justify-center rounded-full border border-white/15 text-[10px] text-[#9AA5B4] hover:border-[#D4AF5F]/50 hover:text-[#D4AF5F]"
                              >
                                ?
                              </button>
                            </div>
                            <div className="mt-0.5 flex items-baseline gap-1.5">
                              <span className="font-mono text-xs font-bold tabular-nums text-[#F3EFE6]">
                                {formatSdrAmount(refMacro.sdrHoldingsBn)} DTS
                              </span>
                              {refMacro.sdrRatioPct !== null && refMacro.sdrRatioPct !== undefined && (
                                <span
                                  className={`rounded border px-1 py-px font-mono text-[10px] font-semibold ${sdrStatus.pillClass}`}
                                >
                                  {refMacro.sdrRatioPct.toFixed(1).replace('.', ',')}%
                                </span>
                              )}
                            </div>
                            <div className="font-mono text-[10px] text-[#9AA5B4]">
                              Alloc. {formatSdrAmount(refMacro.sdrAllocationBn)} · {refMacro.sdrPeriod || 'FMI'}
                            </div>
                          </div>
                        );
                      })()}

                      {refMacro?.publicDebtPctGdp !== undefined && refMacro?.publicDebtPctGdp !== null && (
                        <div className="rounded-lg border border-white/10 bg-[#0A0D12]/70 p-2">
                          <div className="text-[10px] text-[#9AA5B4]">Dette publique</div>
                          <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-[#F3EFE6]">
                            {refMacro.publicDebtPctGdp.toFixed(1).replace('.', ',')} % PIB
                          </div>
                          <div className="font-mono text-[10px] text-[#9AA5B4]">
                            Dette brute · FMI {refMacro.publicDebtPeriod || '2026'}
                          </div>
                        </div>
                      )}
                    </div>

                    {sdrHelpOpen && (
                      <div className="rounded-lg border border-[#D4AF5F]/25 bg-[#0A0D12]/80 p-2 text-[10px] leading-relaxed text-[#9AA5B4]">
                        <strong className="text-[#F3EFE6]">DTS (Droits de Tirage Spéciaux · XDR)</strong>{' '}
                        : actif de réserve international créé par le FMI (panier USD, EUR, CNY, JPY,
                        GBP). Un ratio <span className="font-mono text-[#2EC486]">&gt; 100 %</span>{' '}
                        indique un État excédentaire (prêteur net) ; sous{' '}
                        <span className="font-mono text-[#F27972]">30 %</span>, le pays a presque
                        épuisé ses réserves FMI.
                      </div>
                    )}
                  </div>
                ) : null}

                {/* Clear 6-Regime Legend with plain-French definitions + expandable calculation guide */}
                <div className="mt-2.5 border-t border-white/10 pt-2">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-medium text-[#9AA5B4]">
                      Comprendre les 6 régimes
                    </span>
                    <button
                      type="button"
                      onClick={() => setRegimeCalcOpen((prev) => !prev)}
                      aria-expanded={regimeCalcOpen}
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                        regimeCalcOpen
                          ? 'border-[#D4AF5F]/50 bg-[#D4AF5F]/15 text-[#D4AF5F]'
                          : 'border-white/10 bg-[#0A0D12]/70 text-[#9AA5B4] hover:border-[#D4AF5F]/40 hover:text-[#F3EFE6]'
                      }`}
                    >
                      <HelpCircle className="h-3 w-3" />
                      <span>Comment c&apos;est calculé ?</span>
                    </button>
                  </div>

                  {regimeCalcOpen && (
                    <div className="mb-2 space-y-1.5 rounded-lg border border-[#D4AF5F]/25 bg-[#0A0D12]/80 p-2.5 text-[11px] leading-relaxed text-[#9AA5B4]">
                      <p>
                        <strong className="text-[#F3EFE6]">Inflation (IPC sur 12 mois)</strong> : les
                        instituts (INSEE, OCDE, FMI) suivent un panier moyen (alimentation, logement,
                        énergie, transports, services) et calculent sa hausse sur 1 an :{' '}
                        <span className="font-mono text-[10px] text-[#D4AF5F]">
                          (IPC_t / IPC_t-12 − 1) × 100
                        </span>
                        .
                      </p>
                      <p>
                        <strong className="text-[#F3EFE6]">Récession (PIB réel &amp; T/T)</strong> :
                        richesse produite en volume (hors inflation et variations saisonnières). Un
                        pays passe en récession si son PIB annuel est{' '}
                        <span className="font-mono text-[10px] text-[#F27972]">&lt; 0 %</span>, s&apos;il
                        enchaîne{' '}
                        <strong className="text-[#F3EFE6]">2 trimestres négatifs</strong> ou subit un
                        recul cumulé{' '}
                        <span className="font-mono text-[10px] text-[#F27972]">≤ −0,2 %</span> sur 3
                        trimestres.
                      </p>
                      <p>
                        <strong className="text-[#F3EFE6]">Ordre de décision</strong> :
                        Hyperinflation → Stagflation → Récession → Déflation → Inflation → Normal.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setRegimeOpen(false);
                          onOpenMethod();
                        }}
                        className="mt-0.5 inline-flex cursor-pointer items-center gap-1 text-[10px] font-medium text-[#D4AF5F] hover:underline"
                      >
                        <BookOpen className="h-3 w-3" />
                        <span>Ouvrir le guide complet dans Méthode</span>
                      </button>
                    </div>
                  )}

                  <div className="space-y-1">
                    {ALL_ECONOMIC_REGIMES.map((r) => {
                      const isCurrent = r.id === refRegime.id;
                      return (
                        <div
                          key={r.id}
                          className={`rounded-md px-2 py-1.5 ${
                            isCurrent ? 'bg-[#171E2A] text-[#F3EFE6]' : 'text-[#9AA5B4]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span
                              className={`flex items-center gap-1.5 ${
                                isCurrent ? 'font-semibold text-[#F3EFE6]' : 'font-medium text-[#F3EFE6]/90'
                              }`}
                            >
                              <span
                                className="h-1.5 w-1.5 shrink-0 rounded-full"
                                style={{ backgroundColor: r.dotHex }}
                              />
                              <span>{r.labelFr}</span>
                            </span>
                            <span className="font-mono text-[10px] opacity-85">{r.shortRuleFr}</span>
                          </div>
                          <p className="mt-0.5 pl-3 text-[10px] leading-snug text-[#9AA5B4]">
                            {r.explanationFr}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Header actions */}
      <div className="order-2 flex shrink-0 items-center gap-1.5 lg:order-3">
        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          data-tooltip="Actualiser les données OCDE et les taux de change"
          aria-label="Actualiser les données OCDE"
          className="pressable flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#11161F] px-2 text-xs font-medium text-[#F3EFE6] hover:border-[#D4AF5F]/45 hover:bg-[#171E2A] disabled:opacity-50 sm:h-9 sm:px-2.5"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-[#D4AF5F] ${isLoading ? 'animate-spin' : ''}`} />
          <span className="hidden 2xl:inline">{isLoading ? 'Sync…' : 'Actualiser'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          data-tooltip={theme === 'dark' ? 'Passer en mode Jour (ivoire)' : 'Passer en mode Nuit (obsidienne)'}
          aria-label={theme === 'dark' ? 'Activer le mode Jour' : 'Activer le mode Nuit'}
          className="pressable flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#11161F] px-2 text-xs font-medium text-[#F3EFE6] hover:border-[#D4AF5F]/45 hover:bg-[#171E2A] sm:h-9 sm:px-2.5"
        >
          {theme === 'dark' ? (
            <Sun className="h-3.5 w-3.5 text-[#D4AF5F]" />
          ) : (
            <Moon className="h-3.5 w-3.5 text-[#D4AF5F]" />
          )}
          <span className="hidden xl:inline">{theme === 'dark' ? 'Jour' : 'Nuit'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleMute}
          data-tooltip={isMuted ? 'Activer les effets sonores' : 'Couper les effets sonores'}
          aria-label={isMuted ? 'Activer les effets sonores' : 'Couper les effets sonores'}
          className={`pressable flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2 text-xs font-medium sm:h-9 sm:px-2.5 ${
            isMuted
              ? 'border-white/10 bg-[#11161F] text-[#9AA5B4] hover:border-[#D4AF5F]/45 hover:text-[#F3EFE6]'
              : 'border-[#D4AF5F]/40 bg-[#D4AF5F]/12 text-[#D4AF5F] hover:bg-[#D4AF5F]/20'
          }`}
        >
          {isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          <span className="hidden xl:inline">{isMuted ? 'Muet' : 'Son'}</span>
        </button>

        <button
          type="button"
          onClick={onOpenConnect}
          data-tooltip={
            hasUpdateAvailable
              ? 'Nouvelle mise à jour disponible · Connecteurs IA, MCP et Mises à jour'
              : 'Connecteurs IA, MCP, CLI, Obsidian et Mises à jour'
          }
          data-tooltip-tone={hasUpdateAvailable ? 'green' : undefined}
          aria-label="Ouvrir Connecteurs IA, MCP et Mises à jour"
          className={`pressable relative flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2 text-xs font-medium sm:h-9 sm:px-2.5 ${
            hasUpdateAvailable
              ? 'border-[#2EC486]/55 bg-[#2EC486]/14 text-[#2EC486] hover:bg-[#2EC486]/22'
              : 'border-[#D4AF5F]/35 bg-[#D4AF5F]/10 text-[#D4AF5F] hover:border-[#D4AF5F]/60 hover:bg-[#D4AF5F]/18'
          }`}
        >
          <Plug className="h-3.5 w-3.5" />
          <span className={hasUpdateAvailable ? 'hidden xl:inline' : 'hidden 2xl:inline'}>
            {hasUpdateAvailable ? 'MàJ dispo' : 'Connecter & MàJ'}
          </span>
          {hasUpdateAvailable && (
            <span
              aria-hidden="true"
              className="absolute -right-1 -top-1 flex h-2.5 w-2.5"
            >
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#2EC486] opacity-75" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#2EC486]" />
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onOpenMethod}
          data-tooltip="Méthode de calcul PPA OCDE"
          aria-label="Ouvrir la méthode de calcul PPA OCDE"
          className="pressable flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#11161F] px-2 text-xs font-medium text-[#9AA5B4] hover:border-[#D4AF5F]/45 hover:text-[#F3EFE6] sm:h-9 sm:px-2.5"
        >
          <BookOpen className="h-3.5 w-3.5 text-[#D4AF5F]" />
          <span className="hidden xl:inline">Méthode</span>
        </button>

        <a
          href="https://github.com/Mach-shaman/Vitruve-PPA-mondiale"
          target="_blank"
          rel="noopener noreferrer"
          data-tooltip="Projet Vitruve PPA sur GitHub (Mach-shaman)"
          aria-label="Ouvrir le projet Vitruve PPA sur GitHub"
          className="pressable flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-[#11161F] text-[#9AA5B4] hover:border-[#D4AF5F]/45 hover:text-[#F3EFE6] sm:h-9 sm:w-9"
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
          >
            <path d="M12 .5C5.65.5.5 5.65.5 12a11.5 11.5 0 0 0 7.86 10.92c.58.1.79-.25.79-.56v-2.16c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.47.11-3.06 0 0 .97-.31 3.17 1.18a11.05 11.05 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.77.11 3.06.74.81 1.19 1.83 1.19 3.09 0 4.41-2.7 5.39-5.27 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
          </svg>
        </a>
      </div>
    </header>
  );
}

export function LiveSyncBanner({
  meta,
  isLoading,
}: {
  meta: DataSourceMetadata;
  isLoading: boolean;
}) {
  if (!isLoading && !meta.errorNote) return null;
  return (
    <div className="flex items-center justify-center gap-2 border-b border-[#D4AF5F]/15 bg-[#11161F]/80 px-4 py-1.5 text-xs text-[#9AA5B4]">
      <Sparkles className="h-3.5 w-3.5 text-[#D4AF5F]" />
      {isLoading ? (
        <span>Synchronisation en direct avec les flux OCDE, Banque Mondiale (ICP) et taux spot…</span>
      ) : (
        <span>{meta.errorNote}</span>
      )}
    </div>
  );
}
