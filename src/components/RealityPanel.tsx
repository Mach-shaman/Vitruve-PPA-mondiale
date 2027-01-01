import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeftRight,
  Check,
  ChevronDown,
  Coins,
  Eye,
  HelpCircle,
  Scale,
  Search,
  Wallet,
  X,
} from 'lucide-react';
import type {
  CurrencyPpaRecord,
  RealityHolding,
  RealityPeriod,
} from '../types/ppa';
import type { RealitySnapshot } from '../utils/realityCalculator';
import { formatSignedPct, matchesCountryQuery } from '../utils/ppaCalculations';

interface RealityPanelProps {
  refRecord: CurrencyPpaRecord;
  pairRecord: CurrencyPpaRecord | null;
  availableRecords: CurrencyPpaRecord[];
  onChangePairCountry: (countryCode: string) => void;
  refAmount: number;
  holding: RealityHolding;
  onChangeHolding: (h: RealityHolding) => void;
  period: RealityPeriod;
  onChangePeriod: (p: RealityPeriod) => void;
  snapshot: RealitySnapshot;
  fxHistoryLive: boolean;
}

const PERIOD_PRESETS: Array<{ id: number; label: string; tooltip?: string }> = [
  { id: 1999, label: '1999', tooltip: '1999 · Lancement de l’Euro' },
  { id: 2002, label: '2002', tooltip: '2002 · Billets & pièces Euro' },
  { id: 2010, label: '2010', tooltip: '2010 · Post-crise financière' },
  { id: 2020, label: '2020', tooltip: '2020 · Pré-choc COVID / inflation' },
  { id: 2025, label: '2025', tooltip: '2025 → 2026 (sur 1 an)' },
  { id: 2026, label: '2026', tooltip: '2026 (YTD → Live)' },
];

const PRESET_YEAR_SET = new Set(PERIOD_PRESETS.map((p) => p.id));
const ALL_START_YEARS = Array.from({ length: 2026 - 1999 + 1 }, (_, i) => 1999 + i);

const QUICK_PAIR_COUNTRIES = ['CHE', 'USA', 'JPN', 'GBR', 'CAD', 'CHN', 'TRY'];

function formatMoney(val: number, symbol: string): string {
  if (!Number.isFinite(val)) return `— ${symbol}`;
  if (Math.abs(val) >= 1_000_000) {
    return `${(val / 1_000_000).toFixed(2).replace('.', ',')} M ${symbol}`;
  }
  return `${Math.round(val).toLocaleString('fr-FR')} ${symbol}`;
}

function formatCrossRate(rate: number): string {
  if (!Number.isFinite(rate) || rate <= 0) return '—';
  if (rate >= 100) return Math.round(rate).toLocaleString('fr-FR');
  if (rate >= 10) return rate.toFixed(1).replace('.', ',');
  return rate.toFixed(3).replace('.', ',');
}

export function RealityPanel({
  refRecord,
  pairRecord,
  availableRecords,
  onChangePairCountry,
  refAmount,
  holding,
  onChangeHolding,
  period,
  onChangePeriod,
  snapshot,
  fxHistoryLive,
}: RealityPanelProps) {
  const [ipcHelpOpen, setIpcHelpOpen] = useState(false);
  const [pairMenuOpen, setPairMenuOpen] = useState(false);
  const [pairQuery, setPairQuery] = useState('');
  const pairDropdownRef = useRef<HTMLDivElement>(null);
  const pairSearchInputRef = useRef<HTMLInputElement>(null);

  const effectivePair = snapshot.pairRecord ?? pairRecord;
  const activeHolding: RealityHolding =
    holding === 'pair' && !effectivePair ? 'fiat' : holding;
  const isGold = activeHolding === 'gold';
  const isPair = activeHolding === 'pair';

  const primaryTrueValue = isGold
    ? snapshot.goldTrueValueGeneral
    : isPair
      ? snapshot.pairTrueValueGeneral
      : snapshot.fiatTrueValueGeneral;
  const primaryChangePct = isGold
    ? snapshot.goldPowerChangeGeneralPct
    : isPair
      ? snapshot.pairPowerChangeGeneralPct
      : snapshot.fiatPowerChangeGeneralPct;
  const officialTrueValue = isGold
    ? snapshot.goldTrueValueCpi
    : isPair
      ? snapshot.pairTrueValueCpi
      : snapshot.fiatTrueValueCpi;
  const officialChangePct = isGold
    ? snapshot.goldPowerChangeCpiPct
    : isPair
      ? snapshot.pairPowerChangeCpiPct
      : snapshot.fiatPowerChangeCpiPct;

  const selectablePairs = useMemo(
    () =>
      availableRecords
        .filter((r) => r.countryCode !== refRecord.countryCode)
        .sort((a, b) => a.countryNameFr.localeCompare(b.countryNameFr, 'fr')),
    [availableRecords, refRecord.countryCode],
  );

  const filteredPairs = useMemo(() => {
    if (!pairQuery.trim()) return selectablePairs;
    return selectablePairs.filter((r) => matchesCountryQuery(r, pairQuery));
  }, [selectablePairs, pairQuery]);

  useEffect(() => {
    if (!pairMenuOpen) {
      setPairQuery('');
      return;
    }
    const timer = window.setTimeout(() => pairSearchInputRef.current?.focus(), 40);
    const handlePointerDown = (event: MouseEvent) => {
      if (pairDropdownRef.current && !pairDropdownRef.current.contains(event.target as Node)) {
        setPairMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPairMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [pairMenuOpen]);

  const quickPairRecords = useMemo(() => {
    const out: CurrencyPpaRecord[] = [];
    for (const cc of QUICK_PAIR_COUNTRIES) {
      if (cc === refRecord.countryCode) continue;
      const found = availableRecords.find((r) => r.countryCode === cc);
      if (found && found.currencyCode !== refRecord.currencyCode) {
        out.push(found);
      }
      if (out.length >= 4) break;
    }
    return out;
  }, [availableRecords, refRecord.countryCode, refRecord.currencyCode]);

  // Triple curve: Fiat vs Pair Currency vs Gold true purchasing power (base 100)
  const chart = useMemo(() => {
    const pts = snapshot.curve;
    if (pts.length < 2) return null;

    const width = 336;
    const height = 98;
    const padL = 28;
    const padR = 12;
    const padT = 12;
    const padB = 18;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;

    const allVals = pts.flatMap((p) => {
      const arr = [p.fiatRealIndex, p.goldRealIndex, 100];
      if (p.pairRealIndex !== null && Number.isFinite(p.pairRealIndex)) {
        arr.push(p.pairRealIndex);
      }
      return arr;
    });
    const maxV = Math.max(...allVals) * 1.06;
    const minV = 0;
    const span = Math.max(maxV - minV, 50);

    const xOf = (idx: number) => padL + (idx / (pts.length - 1)) * plotW;
    const yOf = (val: number) => padT + (1 - (val - minV) / span) * plotH;

    const fiatPath = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(p.fiatRealIndex).toFixed(1)}`)
      .join(' ');
    const goldPath = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(p.goldRealIndex).toFixed(1)}`)
      .join(' ');
    const hasPairCurve = pts.every((p) => p.pairRealIndex !== null);
    const pairPath = hasPairCurve
      ? pts
          .map(
            (p, i) =>
              `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(p.pairRealIndex ?? 100).toFixed(1)}`,
          )
          .join(' ')
      : null;

    const baselineY = yOf(100);
    const lastIdx = pts.length - 1;
    const midIdx = Math.floor(lastIdx / 2);
    const labelOf = (pt: (typeof pts)[number]) => pt.label ?? String(pt.year);
    const ticks =
      pts.length <= 2
        ? [
            { x: xOf(0), label: labelOf(pts[0]) },
            { x: xOf(lastIdx), label: labelOf(pts[lastIdx]) },
          ]
        : [
            { x: xOf(0), label: labelOf(pts[0]) },
            { x: xOf(midIdx), label: labelOf(pts[midIdx]) },
            { x: xOf(lastIdx), label: labelOf(pts[lastIdx]) },
          ];

    return {
      width,
      height,
      padL,
      baselineY,
      fiatPath,
      goldPath,
      pairPath,
      lastX: xOf(lastIdx),
      lastFiatY: yOf(pts[lastIdx].fiatRealIndex),
      lastGoldY: yOf(pts[lastIdx].goldRealIndex),
      lastPairY:
        pts[lastIdx].pairRealIndex !== null ? yOf(pts[lastIdx].pairRealIndex!) : null,
      ticks,
    };
  }, [snapshot.curve]);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      {/* Header + 3-Way Holding Switcher ("En EUR" vs "En [Paire]" vs "En Or") */}
      <div className="border-b border-white/10 px-4 pb-3 pt-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <Eye className="h-4 w-4 text-[#D4AF5F]" />
              <h2 className="font-display text-xl font-semibold leading-tight text-[#F3EFE6]">
                Réalité · Vraie valeur
              </h2>
              <button
                type="button"
                onClick={() => setIpcHelpOpen((prev) => !prev)}
                aria-expanded={ipcHelpOpen}
                aria-label="Comprendre IPC officiel, inflation générale et paires FX"
                data-tooltip="Comment est calculée la vraie valeur par pays et par paire de devises ?"
                className={`flex h-4 w-4 cursor-pointer items-center justify-center rounded-full transition-colors ${
                  ipcHelpOpen
                    ? 'bg-[#D4AF5F]/25 text-[#D4AF5F]'
                    : 'text-[#9AA5B4] hover:bg-white/10 hover:text-[#F3EFE6]'
                }`}
              >
                <HelpCircle className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="mt-0.5 text-[11px] text-[#9AA5B4]">
              Inflation générale ({refRecord.countryNameFr}) :{' '}
              <span className="font-mono font-semibold text-[#F27972]">
                +{snapshot.generalInflationRisePct.toFixed(0)}%
              </span>{' '}
              vs IPC officiel{' '}
              <span className="font-mono text-[#F3EFE6]">
                +{snapshot.officialCpiRisePct.toFixed(1).replace('.', ',')}%
              </span>
            </p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <span className="rounded-md border border-[#D4AF5F]/35 bg-[#D4AF5F]/12 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#D4AF5F]">
              {snapshot.period}→{snapshot.latestYear}
            </span>
            <span
              data-tooltip={
                fxHistoryLive
                  ? 'Taux de change historiques 1999→2026 synchronisés via Banque Mondiale (PA.NUS.FCRF) + cours live.'
                  : 'Taux de change historiques 1999→2026 intégrés (Banque Mondiale / BCE) + cours live.'
              }
              data-tooltip-tone="green"
              className="cursor-help font-mono text-[10px] text-[#2EC486]/90"
            >
              {snapshot.hasExactFxHistory ? 'FX histo exact' : 'FX relais'}
            </span>
          </div>
        </div>

        <AnimatePresence initial={false}>
          {ipcHelpOpen && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
              className="overflow-hidden"
            >
              <div className="mt-2 space-y-1.5 rounded-xl border border-[#D4AF5F]/30 bg-[#0A0D12]/85 p-2.5 text-[11px] leading-relaxed text-[#F3EFE6]/85">
                <p>
                  <strong className="font-mono text-[#F3EFE6]">IPC officiel</strong>{' '}
                  <span className="text-[#9AA5B4]">(Indice des Prix à la Consommation)</span> :
                  l&apos;inflation officielle mesurée par l&apos;État (INSEE / Banque Mondiale) pour{' '}
                  <strong>{refRecord.countryNameFr}</strong>.
                </p>
                <p>
                  <strong className="font-mono text-[#F27972]">Inflation générale</strong> : indice
                  élargi combinant <strong>40 % IPC officiel</strong> +{' '}
                  <strong>60 % matières premières réelles</strong> (alimentation, énergie, métaux —
                  FMI) converties au <strong>vrai taux de change historique annuel</strong> de votre
                  devise (`1999 → {snapshot.latestYear}`).
                </p>
                <p>
                  <strong className="font-mono text-[#8AB8FF]">Paire de devises</strong> : simule ce
                  que vaut aujourd&apos;hui votre épargne si vous l&apos;aviez convertie en{' '}
                  <strong>{effectivePair ? `${effectivePair.currencyCode} (${effectivePair.countryNameFr})` : 'une autre devise'}</strong>{' '}
                  en {snapshot.period}, puis reconvertie et corrigée de l&apos;inflation réelle.
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Clear 3-Way Holding Toggle: Ref Fiat vs Pair Currency vs Gold */}
        <div
          className="mt-2.5 grid grid-cols-3 gap-1.5"
          role="group"
          aria-label="Choisir la réserve de valeur : monnaie de référence, autre devise ou Or"
        >
          <button
            type="button"
            aria-pressed={activeHolding === 'fiat'}
            onClick={() => onChangeHolding('fiat')}
            className={`pressable flex cursor-pointer items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-semibold transition-colors ${
              activeHolding === 'fiat'
                ? 'border-[#E5534B]/70 bg-[#E5534B]/18 text-[#F3EFE6] shadow-sm'
                : 'border-white/10 bg-[#0A0D12]/65 text-[#9AA5B4] hover:border-white/25 hover:text-[#F3EFE6]'
            }`}
          >
            <Wallet
              className={`h-3.5 w-3.5 shrink-0 ${
                activeHolding === 'fiat' ? 'text-[#F27972]' : 'text-[#9AA5B4]'
              }`}
            />
            <span className="truncate">En {refRecord.currencyCode}</span>
          </button>

          <button
            type="button"
            aria-pressed={isPair}
            onClick={() => onChangeHolding('pair')}
            disabled={!effectivePair}
            className={`pressable flex cursor-pointer items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-semibold transition-colors disabled:opacity-40 ${
              isPair
                ? 'border-[#4F8FF7]/75 bg-[#4F8FF7]/20 text-[#F3EFE6] shadow-sm'
                : 'border-white/10 bg-[#0A0D12]/65 text-[#9AA5B4] hover:border-[#4F8FF7]/45 hover:text-[#F3EFE6]'
            }`}
          >
            <ArrowLeftRight
              className={`h-3.5 w-3.5 shrink-0 ${isPair ? 'text-[#8AB8FF]' : 'text-[#9AA5B4]'}`}
            />
            <span className="truncate">
              En {effectivePair ? effectivePair.currencyCode : 'Paire'}
            </span>
          </button>

          <button
            type="button"
            aria-pressed={isGold}
            onClick={() => onChangeHolding('gold')}
            className={`pressable flex cursor-pointer items-center justify-center gap-1 rounded-xl border px-2 py-2 text-[11px] font-semibold transition-colors ${
              isGold
                ? 'border-[#D4AF5F]/80 bg-[#D4AF5F]/20 text-[#F3EFE6] shadow-sm'
                : 'border-white/10 bg-[#0A0D12]/65 text-[#9AA5B4] hover:border-[#D4AF5F]/45 hover:text-[#F3EFE6]'
            }`}
          >
            <Coins
              className={`h-3.5 w-3.5 shrink-0 ${isGold ? 'text-[#D4AF5F]' : 'text-[#9AA5B4]'}`}
            />
            <span className="truncate">En Or</span>
          </button>
        </div>

        {/* Currency Pair Picker Row with Fast Search Dropdown */}
        <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-xl border border-white/10 bg-[#0A0D12]/60 px-2.5 py-1.5">
          <span className="flex items-center gap-1 text-[11px] font-medium text-[#9AA5B4]">
            <ArrowLeftRight className="h-3 w-3 text-[#4F8FF7]" />
            <span>Paire {refRecord.currencyCode} ↔</span>
          </span>

          <div ref={pairDropdownRef} className="relative min-w-[140px] flex-1">
            <button
              type="button"
              aria-haspopup="listbox"
              aria-expanded={pairMenuOpen}
              aria-label="Choisir la devise de comparaison pour la paire"
              onClick={() => setPairMenuOpen((prev) => !prev)}
              className={`flex w-full cursor-pointer items-center justify-between gap-1.5 rounded-md border bg-[#11161F] px-2 py-0.5 text-left text-[11px] font-medium text-[#F3EFE6] transition-colors ${
                pairMenuOpen
                  ? 'border-[#4F8FF7]/70 ring-1 ring-[#4F8FF7]/30'
                  : 'border-white/10 hover:border-[#4F8FF7]/50'
              }`}
            >
              <span className="truncate">
                {effectivePair
                  ? `${effectivePair.currencyCode} · ${effectivePair.countryNameFr}`
                  : 'Choisir une devise…'}
              </span>
              <ChevronDown
                className={`h-3 w-3 shrink-0 text-[#9AA5B4] transition-transform ${
                  pairMenuOpen ? 'rotate-180 text-[#8AB8FF]' : ''
                }`}
              />
            </button>

            <AnimatePresence>
              {pairMenuOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -4, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.98 }}
                  transition={{ duration: 0.14 }}
                  className="absolute left-0 right-0 top-full z-40 mt-1.5 min-w-[230px] overflow-hidden rounded-xl border border-[#4F8FF7]/35 bg-[#0A0D12] shadow-2xl"
                >
                  <div className="flex items-center gap-1.5 border-b border-white/10 bg-[#11161F] px-2.5 py-1.5">
                    <Search className="h-3.5 w-3.5 shrink-0 text-[#8AB8FF]" />
                    <input
                      ref={pairSearchInputRef}
                      type="text"
                      value={pairQuery}
                      onChange={(e) => setPairQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && filteredPairs.length > 0) {
                          e.preventDefault();
                          onChangePairCountry(filteredPairs[0].countryCode);
                          setPairMenuOpen(false);
                        }
                      }}
                      placeholder="Rechercher pays ou devise…"
                      aria-label="Rechercher un pays ou une devise pour la paire"
                      className="w-full bg-transparent text-xs text-[#F3EFE6] placeholder-[#9AA5B4]/70 outline-none"
                    />
                    {pairQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setPairQuery('');
                          pairSearchInputRef.current?.focus();
                        }}
                        aria-label="Effacer la recherche"
                        className="cursor-pointer rounded p-0.5 text-[#9AA5B4] hover:text-[#F3EFE6]"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>

                  <ul
                    role="listbox"
                    className="max-h-56 overflow-y-auto py-1"
                  >
                    {filteredPairs.length === 0 ? (
                      <li className="px-3 py-3 text-center text-[11px] text-[#9AA5B4]">
                        Aucun pays ou devise trouvé
                      </li>
                    ) : (
                      filteredPairs.map((r) => {
                        const isSelected = effectivePair?.countryCode === r.countryCode;
                        return (
                          <li key={r.countryCode} role="option" aria-selected={isSelected}>
                            <button
                              type="button"
                              onClick={() => {
                                onChangePairCountry(r.countryCode);
                                setPairMenuOpen(false);
                              }}
                              className={`flex w-full cursor-pointer items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[11px] transition-colors ${
                                isSelected
                                  ? 'bg-[#4F8FF7]/18 text-[#F3EFE6]'
                                  : 'text-[#F3EFE6]/90 hover:bg-white/[0.06]'
                              }`}
                            >
                              <div className="flex min-w-0 items-center gap-1.5">
                                <span className="shrink-0 rounded bg-white/[0.07] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#8AB8FF]">
                                  {r.currencyCode}
                                </span>
                                <span className="truncate font-medium">{r.countryNameFr}</span>
                                <span className="hidden truncate text-[10px] text-[#9AA5B4] sm:inline">
                                  · {r.symbol}
                                </span>
                              </div>
                              {isSelected && (
                                <Check className="h-3.5 w-3.5 shrink-0 text-[#4F8FF7]" />
                              )}
                            </button>
                          </li>
                        );
                      })
                    )}
                  </ul>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <div className="flex items-center gap-1">
            {quickPairRecords.map((qr) => {
              const selected = effectivePair?.countryCode === qr.countryCode;
              return (
                <button
                  key={qr.countryCode}
                  type="button"
                  onClick={() => onChangePairCountry(qr.countryCode)}
                  data-tooltip={`Comparer ${refRecord.currencyCode} face à ${qr.currencyCode} (${qr.countryNameFr})`}
                  data-tooltip-tone="blue"
                  className={`cursor-pointer rounded px-1.5 py-0.5 font-mono text-[10px] font-medium transition-colors ${
                    selected
                      ? 'bg-[#4F8FF7]/25 text-[#8AB8FF] ring-1 ring-[#4F8FF7]/50'
                      : 'bg-white/[0.05] text-[#9AA5B4] hover:bg-white/10 hover:text-[#F3EFE6]'
                  }`}
                >
                  {qr.currencyCode}
                </button>
              );
            })}
          </div>
        </div>

        {/* Period Pills (1999 -> 2026) + Exact Year Picker */}
        <div
          className="mt-2 flex flex-wrap items-center gap-1"
          role="group"
          aria-label="Année de départ"
        >
          {PERIOD_PRESETS.map((opt) => {
            const active = period === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangePeriod(opt.id)}
                data-tooltip={opt.tooltip}
                className={`pressable flex-1 min-w-[44px] cursor-pointer rounded-lg px-1.5 py-1 font-mono text-[11px] font-medium tabular-nums transition-colors ${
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
            value={period}
            onChange={(e) => onChangePeriod(Number(e.target.value))}
            data-tooltip="Toutes les années disponibles (1999 → 2026)"
            className={`w-[70px] shrink-0 cursor-pointer rounded-lg border px-1.5 py-1 font-mono text-[11px] font-medium tabular-nums transition-colors focus:outline-none ${
              !PRESET_YEAR_SET.has(period)
                ? 'border-[#D4AF5F] bg-[#D4AF5F] text-[#0A0D12] shadow-sm'
                : 'border-white/10 bg-[#0A0D12]/70 text-[#9AA5B4] hover:border-[#D4AF5F]/45 hover:text-[#F3EFE6]'
            }`}
          >
            {ALL_START_YEARS.map((yr) => (
              <option key={yr} value={yr} className="bg-[#11161F] text-[#F3EFE6]">
                {yr}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Main Content */}
      <div className="space-y-3 px-4 py-3">
        {/* Hero Verdict Card */}
        <div
          className={`rounded-2xl border p-3.5 ${
            isGold
              ? 'border-[#D4AF5F]/45 bg-gradient-to-br from-[#D4AF5F]/15 via-[#11161F] to-[#0A0D12]'
              : isPair
                ? 'border-[#4F8FF7]/45 bg-gradient-to-br from-[#4F8FF7]/15 via-[#11161F] to-[#0A0D12]'
                : 'border-[#E5534B]/45 bg-gradient-to-br from-[#E5534B]/14 via-[#11161F] to-[#0A0D12]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-[11px] text-[#9AA5B4]">
            <span>
              {isGold
                ? `Vraie valeur de votre Or (${snapshot.goldGramsBought >= 10 ? Math.round(snapshot.goldGramsBought).toLocaleString('fr-FR') : snapshot.goldGramsBought.toFixed(1).replace('.', ',')} g · ${snapshot.goldOuncesBought.toFixed(2).replace('.', ',')} oz)`
                : isPair && effectivePair
                  ? `Paire ${refRecord.currencyCode} → ${effectivePair.currencyCode} (${effectivePair.countryNameFr}) ${snapshot.period >= snapshot.latestYear ? `en ${snapshot.period} (YTD)` : `depuis ${snapshot.period}`}`
                  : `Vraie valeur de ${formatMoney(refAmount, refRecord.symbol)} ${snapshot.period >= snapshot.latestYear ? `en ${snapshot.period} (YTD)` : `depuis ${snapshot.period}`}`}
            </span>
          </div>

          <div className="mt-1.5 flex items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-bold tabular-nums text-[#F3EFE6]">
              {formatMoney(primaryTrueValue, refRecord.symbol)}
            </span>
            <span
              className={`rounded-lg border px-2 py-0.5 font-mono text-sm font-bold tabular-nums ${
                primaryChangePct >= 0
                  ? 'border-[#2EC486]/50 bg-[#2EC486]/15 text-[#2EC486]'
                  : 'border-[#E5534B]/55 bg-[#E5534B]/18 text-[#F27972]'
              }`}
            >
              {formatSignedPct(primaryChangePct)}
            </span>
          </div>

          <p className="mt-2 text-xs leading-relaxed text-[#F3EFE6]/85">
            {isGold ? (
              <>
                <strong className="text-[#D4AF5F]">
                  {formatMoney(refAmount, refRecord.symbol)}
                </strong>{' '}
                placés en Or en {snapshot.period} valent{' '}
                <strong className="font-mono text-[#F3EFE6]">
                  {formatMoney(snapshot.goldNominalValueToday, refRecord.symbol)}
                </strong>{' '}
                aujourd&apos;hui — soit{' '}
                <strong className="font-mono text-[#2EC486]">
                  {formatMoney(snapshot.goldTrueValueGeneral, refRecord.symbol)}
                </strong>{' '}
                de vraie valeur après inflation générale (et{' '}
                <span className="font-mono text-[#D4AF5F]">
                  {formatMoney(snapshot.goldTrueValueCpi, refRecord.symbol)}
                </span>{' '}
                après IPC officiel).
              </>
            ) : isPair && effectivePair ? (
              <>
                <strong className="text-[#8AB8FF]">
                  {formatMoney(refAmount, refRecord.symbol)}
                </strong>{' '}
                convertis en{' '}
                <strong className="font-mono text-[#F3EFE6]">
                  {formatMoney(snapshot.pairUnitsBought, effectivePair.symbol)}
                </strong>{' '}
                en {snapshot.period} valent{' '}
                <strong className="font-mono text-[#F3EFE6]">
                  {formatMoney(snapshot.pairNominalValueToday, refRecord.symbol)}
                </strong>{' '}
                aujourd&apos;hui (change{' '}
                <span
                  className={`font-mono font-semibold ${
                    snapshot.pairNominalChangePct >= 0 ? 'text-[#2EC486]' : 'text-[#F27972]'
                  }`}
                >
                  {formatSignedPct(snapshot.pairNominalChangePct)}
                </span>
                ) — soit{' '}
                <strong
                  className={`font-mono ${
                    snapshot.pairPowerChangeGeneralPct >= 0 ? 'text-[#2EC486]' : 'text-[#F27972]'
                  }`}
                >
                  {formatMoney(snapshot.pairTrueValueGeneral, refRecord.symbol)}
                </strong>{' '}
                de vraie valeur après inflation générale ({refRecord.countryNameFr}).
              </>
            ) : (
              <>
                Face à l&apos;inflation générale réelle (
                <strong className="font-mono text-[#F27972]">
                  +{snapshot.generalInflationRisePct.toFixed(0)}%
                </strong>
                ), vos{' '}
                <strong className="text-[#F3EFE6]">
                  {formatMoney(refAmount, refRecord.symbol)}
                </strong>{' '}
                de {snapshot.period} n&apos;ont plus que{' '}
                <strong className="font-mono text-[#F27972]">
                  {formatMoney(snapshot.fiatTrueValueGeneral, refRecord.symbol)}
                </strong>{' '}
                de vraie valeur réelle (contre{' '}
                <span className="font-mono text-[#F3EFE6]">
                  {formatMoney(snapshot.fiatTrueValueCpi, refRecord.symbol)}
                </span>{' '}
                selon l&apos;IPC officiel seul).
              </>
            )}
          </p>

          {/* Pair FX & Local Country Inflation Detail Strip (visible in Pair mode) */}
          {isPair && effectivePair && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#4F8FF7]/25 bg-[#0A0D12]/65 px-2.5 py-1.5 text-[11px] text-[#9AA5B4]">
              <span className="font-mono">
                1 {refRecord.currencyCode} : {formatCrossRate(snapshot.pairCrossRateStart)} →{' '}
                <strong className="text-[#F3EFE6]">{formatCrossRate(snapshot.pairCrossRateNow)}</strong>{' '}
                {effectivePair.currencyCode}
              </span>
              {snapshot.pairLocalOfficialCpiRisePct !== null && (
                <span>
                  IPC {effectivePair.countryNameFr} :{' '}
                  <strong className="font-mono text-[#F3EFE6]">
                    +{snapshot.pairLocalOfficialCpiRisePct.toFixed(1).replace('.', ',')}%
                  </strong>
                  {snapshot.pairLocalGeneralInflationRisePct !== null && (
                    <>
                      {' '}· Gén.{' '}
                      <strong className="font-mono text-[#8AB8FF]">
                        +{snapshot.pairLocalGeneralInflationRisePct.toFixed(0)}%
                      </strong>
                    </>
                  )}
                </span>
              )}
            </div>
          )}

          {/* Official CPI vs General Inflation Mini Row */}
          <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-white/10 pt-2.5">
            <div
              className="cursor-help rounded-lg bg-[#0A0D12]/70 px-2.5 py-1.5"
              data-tooltip="IPC = Indice des Prix à la Consommation (inflation officielle mesurée par l'INSEE / Banque Mondiale)."
            >
              <div className="flex items-center gap-1 text-[10px] text-[#9AA5B4]">
                <span>Après IPC officiel</span>
                <button
                  type="button"
                  onClick={() => setIpcHelpOpen((prev) => !prev)}
                  aria-label="Définition de l'IPC officiel"
                  className="cursor-pointer text-[#9AA5B4] hover:text-[#D4AF5F]"
                >
                  <HelpCircle className="h-2.5 w-2.5" />
                </button>
              </div>
              <div className="mt-0.5 flex items-baseline justify-between gap-1">
                <span className="font-mono text-xs font-semibold tabular-nums text-[#F3EFE6]">
                  {formatMoney(officialTrueValue, refRecord.symbol)}
                </span>
                <span
                  className={`font-mono text-[11px] font-semibold tabular-nums ${
                    officialChangePct >= 0 ? 'text-[#2EC486]' : 'text-[#F27972]'
                  }`}
                >
                  {formatSignedPct(officialChangePct)}
                </span>
              </div>
            </div>
            <div className="rounded-lg bg-[#0A0D12]/70 px-2.5 py-1.5">
              <div className="text-[10px] text-[#9AA5B4]">Après inflation générale</div>
              <div className="mt-0.5 flex items-baseline justify-between gap-1">
                <span className="font-mono text-xs font-semibold tabular-nums text-[#F3EFE6]">
                  {formatMoney(primaryTrueValue, refRecord.symbol)}
                </span>
                <span
                  className={`font-mono text-[11px] font-semibold tabular-nums ${
                    primaryChangePct >= 0 ? 'text-[#2EC486]' : 'text-[#F27972]'
                  }`}
                >
                  {formatSignedPct(primaryChangePct)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* 3-Way Direct Duel: Ref Fiat vs Pair Currency vs Gold */}
        <div className="rounded-xl border border-white/10 bg-[#0A0D12]/65 p-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#F3EFE6]">
            <Scale className="h-3.5 w-3.5 text-[#D4AF5F]" />
            <span>
              Duel direct en vraie valeur (
              {snapshot.period >= snapshot.latestYear
                ? `${snapshot.period} → Live`
                : `${snapshot.period} → ${snapshot.latestYear}`}
              )
            </span>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => onChangeHolding('fiat')}
              className={`pressable cursor-pointer rounded-lg border p-2 text-left transition-colors ${
                activeHolding === 'fiat'
                  ? 'border-[#E5534B]/65 bg-[#E5534B]/12'
                  : 'border-white/[0.07] bg-[#11161F]/70 hover:border-white/20'
              }`}
            >
              <div className="truncate text-[10px] text-[#9AA5B4]">En {refRecord.currencyCode}</div>
              <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-[#F27972]">
                {formatMoney(snapshot.fiatTrueValueGeneral, refRecord.symbol)}
              </div>
              <div className="font-mono text-[10px] tabular-nums text-[#F27972]/85">
                {formatSignedPct(snapshot.fiatPowerChangeGeneralPct)}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onChangeHolding('pair')}
              disabled={!effectivePair}
              className={`pressable cursor-pointer rounded-lg border p-2 text-left transition-colors disabled:opacity-40 ${
                isPair
                  ? 'border-[#4F8FF7]/75 bg-[#4F8FF7]/14'
                  : 'border-white/[0.07] bg-[#11161F]/70 hover:border-[#4F8FF7]/40'
              }`}
            >
              <div className="truncate text-[10px] text-[#9AA5B4]">
                En {effectivePair ? effectivePair.currencyCode : 'Paire'}
              </div>
              <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-[#8AB8FF]">
                {formatMoney(snapshot.pairTrueValueGeneral, refRecord.symbol)}
              </div>
              <div
                className={`font-mono text-[10px] tabular-nums ${
                  snapshot.pairPowerChangeGeneralPct >= 0 ? 'text-[#2EC486]' : 'text-[#8AB8FF]/90'
                }`}
              >
                {formatSignedPct(snapshot.pairPowerChangeGeneralPct)}
              </div>
            </button>

            <button
              type="button"
              onClick={() => onChangeHolding('gold')}
              className={`pressable cursor-pointer rounded-lg border p-2 text-left transition-colors ${
                isGold
                  ? 'border-[#D4AF5F]/75 bg-[#D4AF5F]/14'
                  : 'border-white/[0.07] bg-[#11161F]/70 hover:border-[#D4AF5F]/40'
              }`}
            >
              <div className="truncate text-[10px] text-[#9AA5B4]">En Or (XAU)</div>
              <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-[#D4AF5F]">
                {formatMoney(snapshot.goldTrueValueGeneral, refRecord.symbol)}
              </div>
              <div className="font-mono text-[10px] tabular-nums text-[#2EC486]">
                {formatSignedPct(snapshot.goldPowerChangeGeneralPct)}
              </div>
            </button>
          </div>
        </div>

        {/* Triple SVG Curve: Fiat vs Pair Currency vs Gold True Value (Base 100) */}
        {chart && (
          <div className="rounded-xl border border-white/10 bg-[#0A0D12]/70 p-2.5">
            <div className="flex items-center justify-between gap-2 text-[11px] text-[#9AA5B4]">
              <span className="truncate">Pouvoir d&apos;achat réel (base 100 en {snapshot.period})</span>
              <div className="flex shrink-0 items-center gap-2 font-mono text-[10px]">
                <span className="flex items-center gap-1 text-[#D4AF5F]">
                  <span className="h-1.5 w-2 rounded-full bg-[#D4AF5F]" />
                  Or
                </span>
                {effectivePair && (
                  <span className="flex items-center gap-1 text-[#8AB8FF]">
                    <span className="h-1.5 w-2 rounded-full bg-[#4F8FF7]" />
                    {effectivePair.currencyCode}
                  </span>
                )}
                <span className="flex items-center gap-1 text-[#F27972]">
                  <span className="h-1.5 w-2 rounded-full bg-[#E5534B]" />
                  {refRecord.currencyCode}
                </span>
              </div>
            </div>
            <svg
              viewBox={`0 0 ${chart.width} ${chart.height}`}
              className="mt-1 h-[92px] w-full overflow-visible"
              role="img"
              aria-label={`Comparaison vraie valeur ${refRecord.currencyCode}, ${effectivePair?.currencyCode ?? ''} et Or de ${snapshot.period} à ${snapshot.latestYear}`}
            >
              {/* Base 100 */}
              <line
                x1={chart.padL}
                x2={chart.width - 12}
                y1={chart.baselineY}
                y2={chart.baselineY}
                stroke="#9AA5B4"
                strokeDasharray="3 3"
                strokeOpacity="0.4"
                strokeWidth="1"
              />
              <text
                x={chart.padL - 4}
                y={chart.baselineY + 3}
                textAnchor="end"
                fill="#9AA5B4"
                fontSize="8"
                fontFamily="JetBrains Mono, monospace"
              >
                100
              </text>

              {/* Gold real line */}
              <path
                d={chart.goldPath}
                fill="none"
                stroke="#D4AF5F"
                strokeWidth={isGold ? 2.4 : 1.4}
                strokeOpacity={isGold ? 1 : 0.55}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* Pair currency real line */}
              {chart.pairPath && (
                <path
                  d={chart.pairPath}
                  fill="none"
                  stroke="#4F8FF7"
                  strokeWidth={isPair ? 2.4 : 1.5}
                  strokeOpacity={isPair ? 1 : 0.7}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              )}
              {/* Reference Fiat real line */}
              <path
                d={chart.fiatPath}
                fill="none"
                stroke="#E5534B"
                strokeWidth={activeHolding === 'fiat' ? 2.4 : 1.4}
                strokeOpacity={activeHolding === 'fiat' ? 1 : 0.6}
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              <circle cx={chart.lastX} cy={chart.lastGoldY} r={isGold ? 3.8 : 2.5} fill="#D4AF5F" />
              {chart.lastPairY !== null && (
                <circle cx={chart.lastX} cy={chart.lastPairY} r={isPair ? 3.8 : 2.5} fill="#4F8FF7" />
              )}
              <circle
                cx={chart.lastX}
                cy={chart.lastFiatY}
                r={activeHolding === 'fiat' ? 3.8 : 2.5}
                fill="#E5534B"
              />

              {chart.ticks.map((t) => (
                <text
                  key={t.label}
                  x={t.x}
                  y={chart.height - 2}
                  textAnchor="middle"
                  fill="#9AA5B4"
                  fontSize="8.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {t.label}
                </text>
              ))}
            </svg>
          </div>
        )}

        {/* Transparent Basket-by-Basket Breakdown */}
        <div className="rounded-xl border border-white/10 bg-[#0A0D12]/65 p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-[#F3EFE6]">
              Détail du panier réel (
              {isGold
                ? 'en Or'
                : isPair && effectivePair
                  ? `en ${effectivePair.currencyCode}`
                  : `en ${refRecord.currencyCode}`}
              )
            </span>
            <span className="font-mono text-[10px] text-[#9AA5B4]">
              40% IPC · 25% Alim · 20% Énerg · 15% Mét
            </span>
          </div>

          <ul className="mt-2 space-y-1.5" role="list">
            {snapshot.baskets.map((b) => {
              const isPos = b.holdingPowerChangePct >= 0;
              return (
                <li
                  key={b.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.06] bg-[#11161F]/70 px-2.5 py-1.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-medium text-[#F3EFE6]">
                        {b.labelFr}
                      </span>
                      {b.weightLabel && (
                        <span className="rounded bg-white/[0.06] px-1 font-mono text-[10px] text-[#9AA5B4]">
                          {b.weightLabel}
                        </span>
                      )}
                    </div>
                    <div className="font-mono text-[10px] text-[#9AA5B4]">
                      Prix {formatSignedPct(b.priceRisePct)} · Équiv.{' '}
                      <span className="text-[#F3EFE6]">
                        {formatMoney(b.holdingRealValue, refRecord.symbol)}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                      isPos
                        ? 'border-[#2EC486]/45 bg-[#2EC486]/12 text-[#2EC486]'
                        : 'border-[#E5534B]/45 bg-[#E5534B]/12 text-[#F27972]'
                    }`}
                  >
                    {formatSignedPct(b.holdingPowerChangePct)}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}
