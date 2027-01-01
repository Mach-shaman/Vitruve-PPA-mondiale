import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  Flame,
  HelpCircle,
  Pause,
  Play,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import type {
  BtcMarketData,
  CatalogScope,
  CommoditiesDataset,
  CountryMacroData,
  CurrencyPpaRecord,
  InflationStrategy,
} from '../types/ppa';
import { FRF_PER_EUR } from '../data/inflationHistory';
import { computeCommodityChange } from '../services/commoditiesService';
import {
  computeGlobalInflationRanking,
  type CpiDatasetByCountry,
  type InflationAnalysisResult,
} from '../services/inflationService';
import {
  formatSignedPct,
  getDisplayCode,
  matchesCountryQuery,
} from '../utils/ppaCalculations';

interface InflationErosionPanelProps {
  records: CurrencyPpaRecord[];
  activeRecord: CurrencyPpaRecord;
  catalogScope: CatalogScope;
  cpiByCountry: CpiDatasetByCountry;
  cpiIsLive: boolean;
  macroByCountry?: Record<string, CountryMacroData>;
  commodities: CommoditiesDataset;
  btc: BtcMarketData;
  amount: number;
  onChangeAmount: (val: number) => void;
  startYear: number;
  onChangeStartYear: (yr: number) => void;
  playbackYear: number | null;
  onChangePlaybackYear: (yr: number | null) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  strategy: InflationStrategy;
  onChangeStrategy: (s: InflationStrategy) => void;
  analysis: InflationAnalysisResult | null;
  onSelectCountry: (countryCode: string) => void;
  onOpenCommodities: () => void;
}

const START_YEAR_PRESETS = [
  { year: 1999, label: '1999', sub: 'Taux fixe F/€' },
  { year: 2002, label: '2002', sub: 'Billets €' },
  { year: 2010, label: '2010', sub: 'Post-crise financière' },
  { year: 2020, label: '2020', sub: 'Pré-COVID' },
  { year: 2025, label: '2025', sub: '2025 → 2026 (sur 1 an)' },
  { year: 2026, label: '2026', sub: '2026 (YTD → Live)' },
];

const START_YEAR_PRESET_SET = new Set(START_YEAR_PRESETS.map((p) => p.year));
const ALL_EROSION_START_YEARS = Array.from({ length: 2026 - 1999 + 1 }, (_, i) => 1999 + i);

const EUR_AMOUNT_PRESETS = [1000, 10_000, 50_000];
const FRF_AMOUNT_PRESETS = [10_000, 65_596, 100_000];

function formatMoney(val: number, symbol: string): string {
  if (!Number.isFinite(val)) return `— ${symbol}`;
  if (Math.abs(val) >= 1_000_000) {
    return `${(val / 1_000_000).toFixed(2).replace('.', ',')} M ${symbol}`;
  }
  return `${Math.round(val).toLocaleString('fr-FR')} ${symbol}`;
}

export function InflationErosionPanel({
  records,
  activeRecord,
  catalogScope,
  cpiByCountry,
  cpiIsLive,
  macroByCountry,
  commodities,
  amount,
  onChangeAmount,
  startYear,
  onChangeStartYear,
  playbackYear,
  onChangePlaybackYear,
  isPlaying,
  onTogglePlay,
  strategy,
  onChangeStrategy,
  analysis,
  onSelectCountry,
  onOpenCommodities,
}: InflationErosionPanelProps) {
  const isEuro = activeRecord.currencyCode === 'EUR';
  const [inputInFrancs, setInputInFrancs] = useState<boolean>(false);
  const [francText, setFrancText] = useState<string>(() =>
    String(Math.round(amount * FRF_PER_EUR)),
  );
  const [search, setSearch] = useState<string>('');
  const [ipcHelpOpen, setIpcHelpOpen] = useState<boolean>(false);

  // Keep franc text synchronized when amount changes externally
  useEffect(() => {
    if (isEuro && !inputInFrancs) {
      setFrancText(String(Math.round(amount * FRF_PER_EUR)));
    }
  }, [amount, isEuro, inputInFrancs]);

  // Reset Franc mode if user selects a non-Euro country
  useEffect(() => {
    if (!isEuro && inputInFrancs) {
      setInputInFrancs(false);
    }
  }, [isEuro, inputInFrancs]);

  const handleFrancTextChange = (raw: string) => {
    setFrancText(raw);
    const cleaned = raw.replace(/\s+/g, '').replace(',', '.');
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed) && parsed > 0) {
      const cappedEur = Math.min(100_000_000, parsed / FRF_PER_EUR);
      onChangeAmount(cappedEur);
    }
  };

  const handleFrancBlur = () => {
    setFrancText(String(Math.round(amount * FRF_PER_EUR)));
  };

  const handleFrancPreset = (frf: number) => {
    setFrancText(String(frf));
    onChangeAmount(frf / FRF_PER_EUR);
  };

  const globalRanking = useMemo(
    () => computeGlobalInflationRanking(records, cpiByCountry, startYear, amount, macroByCountry),
    [records, cpiByCountry, startYear, amount, macroByCountry],
  );

  const filteredRanking = useMemo(() => {
    if (!search.trim()) return globalRanking;
    return globalRanking.filter((item) => matchesCountryQuery(item.record, search));
  }, [globalRanking, search]);

  // Build animated SVG erosion chart (Cash real % vs Livret A real % vs 100% baseline)
  const chart = useMemo(() => {
    if (!analysis || analysis.points.length < 2) return null;
    const pts = analysis.points;
    const width = 340;
    const height = 104;
    const padL = 26;
    const padR = 12;
    const padT = 12;
    const padB = 18;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;

    // Normalize relative to initialAmount = 100%
    const cashPcts = pts.map((p) => 100 + p.cashRealChangePct); // e.g. 100 -> 65
    const livretPcts = pts.map((p) => 100 + p.livretARealChangePct);
    const maxY = Math.max(108, isEuro ? Math.max(...livretPcts) + 4 : 108);
    const minY = Math.min(0, Math.min(...cashPcts) - 4);
    const spanY = Math.max(maxY - minY, 20);

    const xOf = (idx: number) => padL + (idx / (pts.length - 1)) * plotW;
    const yOf = (pctVal: number) =>
      padT + (1 - (pctVal - minY) / spanY) * plotH;

    const activeIdx = Math.max(
      0,
      analysis.startYear >= analysis.endYear
        ? pts.length - 1
        : pts.findIndex((p) => p.year === analysis.activeYear),
    );

    const visiblePts = pts.slice(0, activeIdx + 1);
    const cashPathFull = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(100 + p.cashRealChangePct).toFixed(1)}`)
      .join(' ');

    const cashPathActive = visiblePts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(100 + p.cashRealChangePct).toFixed(1)}`)
      .join(' ');

    const baselineY = yOf(100);
    const cashAreaActive =
      visiblePts.length > 1
        ? `${cashPathActive} L ${xOf(activeIdx).toFixed(1)} ${baselineY.toFixed(1)} L ${xOf(0).toFixed(1)} ${baselineY.toFixed(1)} Z`
        : '';

    const livretPathActive = isEuro
      ? visiblePts
          .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(100 + p.livretARealChangePct).toFixed(1)}`)
          .join(' ')
      : '';

    // 2021-2023 inflation shock highlight band
    const idx2021 = pts.findIndex((p) => p.year >= 2021);
    const idx2023 = pts.findIndex((p) => p.year >= 2023);
    const shockBand =
      idx2021 !== -1 && idx2023 !== -1 && idx2023 > idx2021
        ? { x: xOf(idx2021), w: Math.max(8, xOf(idx2023) - xOf(idx2021)) }
        : null;

    const activeX = xOf(activeIdx);
    const activeCashY = yOf(100 + pts[activeIdx].cashRealChangePct);

    // Axis labels: start, middle, end (2 ticks cleanly when only 2 points)
    const midIdx = Math.floor((pts.length - 1) / 2);
    const labelOf = (pt: (typeof pts)[number]) => pt.label ?? String(pt.year);
    const xTicks =
      pts.length <= 2
        ? [
            { x: xOf(0), label: labelOf(pts[0]) },
            { x: xOf(pts.length - 1), label: labelOf(pts[pts.length - 1]) },
          ]
        : [
            { x: xOf(0), label: labelOf(pts[0]) },
            { x: xOf(midIdx), label: labelOf(pts[midIdx]) },
            { x: xOf(pts.length - 1), label: labelOf(pts[pts.length - 1]) },
          ];

    return {
      width,
      height,
      padL,
      padT,
      padB,
      plotH,
      baselineY,
      y50: yOf(50),
      cashPathFull,
      cashPathActive,
      cashAreaActive,
      livretPathActive,
      shockBand,
      activeX,
      activeCashY,
      xTicks,
    };
  }, [analysis, isEuro]);

  const activePt = analysis?.activePoint ?? null;
  const activeFrfInitial = Math.round(amount * FRF_PER_EUR);
  const activeFrfRemaining = activePt ? Math.round(activePt.cashRealValue * FRF_PER_EUR) : 0;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      {/* Top Franc -> Euro & Inflation Hero Block */}
      <div className="border-b border-white/10 px-4 pb-3.5 pt-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <Flame className="h-4 w-4 text-[#E5534B]" />
              <h2 className="font-display text-xl font-semibold leading-tight text-[#F3EFE6]">
                Érosion de l&apos;épargne
              </h2>
              <button
                type="button"
                onClick={() => setIpcHelpOpen((prev) => !prev)}
                aria-expanded={ipcHelpOpen}
                aria-label="Comprendre l'IPC et le pouvoir d'achat réel"
                data-tooltip="Qu'est-ce que l'IPC ?"
                className={`flex h-4 w-4 cursor-pointer items-center justify-center rounded-full transition-colors ${
                  ipcHelpOpen
                    ? 'bg-[#E5534B]/25 text-[#F27972]'
                    : 'text-[#9AA5B4] hover:bg-white/10 hover:text-[#F3EFE6]'
                }`}
              >
                <HelpCircle className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="mt-0.5 text-[11px] text-[#9AA5B4]">
              {activeRecord.countryNameFr} ({activeRecord.currencyCode}) · IPC Banque Mondiale{' '}
              {cpiIsLive ? 'Live' : 'Instantané'}
            </p>
          </div>
          <span className="rounded-md border border-[#E5534B]/35 bg-[#E5534B]/12 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[#F27972]">
            {analysis
              ? analysis.startYear >= analysis.endYear
                ? `${analysis.startYear} → Live`
                : `${analysis.startYear} → ${analysis.activeYear}`
              : `${startYear} → 2026`}
          </span>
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
              <div className="mt-2 space-y-1 rounded-xl border border-[#E5534B]/30 bg-[#0A0D12]/85 p-2.5 text-[11px] leading-relaxed text-[#F3EFE6]/85">
                <p>
                  <strong className="font-mono text-[#F27972]">IPC</strong>{' '}
                  <span className="text-[#9AA5B4]">(Indice des Prix à la Consommation)</span> :
                  mesure officielle de l&apos;inflation (INSEE / Banque Mondiale). Quand l&apos;IPC
                  monte de +54 %, un billet qui dort perd 35 % de son pouvoir d&apos;achat.
                </p>
                <p>
                  <strong className="font-mono text-[#2EC486]">Pouvoir d&apos;achat réel</strong> :
                  valeur de votre épargne une fois l&apos;inflation déduite (ce que vous pouvez
                  vraiment acheter en biens aujourd&apos;hui).
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Franc <-> Euro Legal Converter Bar (for EUR countries) */}
        {isEuro && (
          <div className="mt-2.5 rounded-xl border border-[#D4AF5F]/25 bg-[#0A0D12]/80 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[#D4AF5F]">
                Passage Franc → Euro · 1 € = 6,55957 F
              </span>
              <div className="flex items-center gap-0.5 rounded-lg bg-[#11161F] p-0.5 ring-1 ring-white/10">
                <button
                  type="button"
                  onClick={() => setInputInFrancs(false)}
                  className={`cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    !inputInFrancs
                      ? 'bg-[#D4AF5F] text-[#0A0D12]'
                      : 'text-[#9AA5B4] hover:text-[#F3EFE6]'
                  }`}
                >
                  Euros (€)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFrancText(String(Math.round(amount * FRF_PER_EUR)));
                    setInputInFrancs(true);
                  }}
                  className={`cursor-pointer rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    inputInFrancs
                      ? 'bg-[#D4AF5F] text-[#0A0D12]'
                      : 'text-[#9AA5B4] hover:text-[#F3EFE6]'
                  }`}
                >
                  Francs (FRF)
                </button>
              </div>
            </div>

            {inputInFrancs ? (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-1.5 rounded-lg border border-[#D4AF5F]/40 bg-[#11161F] px-2.5 py-1">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={francText}
                    onChange={(e) => handleFrancTextChange(e.target.value)}
                    onBlur={handleFrancBlur}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        handleFrancBlur();
                        e.currentTarget.blur();
                      }
                    }}
                    aria-label="Montant d'épargne en anciens Francs (FRF)"
                    className="w-24 bg-transparent text-right font-mono text-xs font-semibold tabular-nums text-[#F3EFE6] focus:outline-none"
                  />
                  <span className="font-mono text-[11px] font-semibold text-[#D4AF5F]">FRF</span>
                </label>
                <div className="flex items-center gap-1">
                  {FRF_AMOUNT_PRESETS.map((frf) => (
                    <button
                      key={frf}
                      type="button"
                      onClick={() => handleFrancPreset(frf)}
                      className="pressable cursor-pointer rounded-md bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] text-[#9AA5B4] hover:text-[#F3EFE6]"
                    >
                      {(frf / 1000).toFixed(frf === 65_596 ? 1 : 0).replace('.', ',')}k F
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-mono tabular-nums text-[#9AA5B4]">
                  {Math.round(amount).toLocaleString('fr-FR')} € ={' '}
                  <strong className="text-[#F3EFE6]">
                    {activeFrfInitial.toLocaleString('fr-FR')} FRF
                  </strong>
                </span>
                <div className="flex items-center gap-1">
                  {EUR_AMOUNT_PRESETS.map((eur) => (
                    <button
                      key={eur}
                      type="button"
                      onClick={() => onChangeAmount(eur)}
                      className={`pressable cursor-pointer rounded-md px-1.5 py-0.5 font-mono text-[10px] ${
                        Math.abs(amount - eur) < 1
                          ? 'bg-[#D4AF5F]/20 text-[#D4AF5F] ring-1 ring-[#D4AF5F]/40'
                          : 'bg-white/[0.05] text-[#9AA5B4] hover:text-[#F3EFE6]'
                      }`}
                    >
                      {eur >= 1000 ? `${eur / 1000}k €` : `${eur} €`}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Start Year Presets (1999 -> 2026) + Exact Year Picker */}
        <div
          className="mt-2.5 flex flex-wrap items-center gap-1"
          role="group"
          aria-label="Année de départ"
        >
          {START_YEAR_PRESETS.map((preset) => {
            const active = startYear === preset.year;
            return (
              <button
                key={preset.year}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  onChangeStartYear(preset.year);
                  onChangePlaybackYear(null);
                }}
                className={`pressable flex-1 min-w-[44px] cursor-pointer rounded-lg px-1.5 py-1 font-mono text-[11px] font-medium tabular-nums transition-colors ${
                  active
                    ? 'bg-[#E5534B] text-white shadow-sm'
                    : 'border border-white/10 bg-[#0A0D12]/70 text-[#9AA5B4] hover:border-[#E5534B]/45 hover:text-[#F3EFE6]'
                }`}
                data-tooltip={preset.sub || `Année ${preset.year}`}
              >
                {preset.label}
              </button>
            );
          })}
          <select
            aria-label="Choisir une année de départ de 1999 à 2026"
            value={startYear}
            onChange={(e) => {
              onChangeStartYear(Number(e.target.value));
              onChangePlaybackYear(null);
            }}
            data-tooltip="Toutes les années disponibles (1999 → 2026)"
            className={`w-[70px] shrink-0 cursor-pointer rounded-lg border px-1.5 py-1 font-mono text-[11px] font-medium tabular-nums transition-colors focus:outline-none ${
              !START_YEAR_PRESET_SET.has(startYear)
                ? 'border-[#E5534B] bg-[#E5534B] text-white shadow-sm'
                : 'border-white/10 bg-[#0A0D12]/70 text-[#9AA5B4] hover:border-[#E5534B]/45 hover:text-[#F3EFE6]'
            }`}
          >
            {ALL_EROSION_START_YEARS.map((yr) => (
              <option key={yr} value={yr} className="bg-[#11161F] text-[#F3EFE6]">
                {yr}
              </option>
            ))}
          </select>
        </div>

        {/* Temporal Motion Playback + Scrubber Slider */}
        {analysis && (
          <div className="mt-2 flex items-center gap-2">
            {analysis.startYear < analysis.endYear && (
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={onTogglePlay}
                  disabled={!analysis}
                  className={`pressable flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors ${
                    isPlaying
                      ? 'bg-[#D4AF5F] text-[#0A0D12]'
                      : 'border border-[#D4AF5F]/45 bg-[#D4AF5F]/14 text-[#D4AF5F] hover:bg-[#D4AF5F]/24'
                  }`}
                  data-tooltip="Animer l'érosion année par année sur Vitruve 3D"
                >
                  {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                  <span>
                    {isPlaying
                      ? 'Pause'
                      : `Animer ${analysis.startYear}→${String(analysis.endYear).slice(-2)}`}
                  </span>
                </button>
                {playbackYear !== null && !isPlaying && (
                  <button
                    type="button"
                    onClick={() => onChangePlaybackYear(null)}
                    aria-label="Revenir à la dernière année"
                    className="pressable flex h-6 w-6 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-[#0A0D12] text-[#9AA5B4] hover:text-[#F3EFE6]"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                )}
              </div>
            )}
            <span className="font-mono text-[10px] tabular-nums text-[#9AA5B4]">
              {analysis.startYear}
            </span>
            <input
              type="range"
              min={analysis.startYear}
              max={analysis.endYear}
              step={1}
              disabled={analysis.startYear >= analysis.endYear}
              value={analysis.activeYear}
              onChange={(e) => onChangePlaybackYear(Number(e.target.value))}
              aria-label="Parcourir l'érosion année par année"
              className="vitruve-slider flex-1 disabled:opacity-45"
            />
            <span className="font-mono text-[11px] font-semibold tabular-nums text-[#F3EFE6]">
              {analysis.startYear >= analysis.endYear ? 'Live' : analysis.activeYear}
            </span>
          </div>
        )}
      </div>

      {/* Main Analysis Content */}
      {!analysis || !activePt ? (
        <div className="m-4 rounded-xl border border-dashed border-white/15 bg-[#0A0D12]/50 p-5 text-center">
          <p className="text-sm font-medium text-[#F3EFE6]">
            Série IPC indisponible pour {activeRecord.countryNameFr}
          </p>
          <p className="mt-1 text-xs text-[#9AA5B4]">
            Sélectionnez un pays dans le classement ci-dessous (ex. France, Allemagne, Suisse, USA, Vietnam).
          </p>
        </div>
      ) : (
        <div className="space-y-3 px-4 py-3">
          {/* 3 Double-Reading Metrics */}
          <div className="grid grid-cols-3 gap-2">
            <div
              data-tooltip={`Part grignotée par l'IPC sur ${formatMoney(amount, activeRecord.symbol)} laissés à 0 % (${analysis.startYear}→${analysis.activeYear}) : ${formatSignedPct(activePt.cashRealChangePct)}.`}
              data-tooltip-tone="red"
              className="cursor-help rounded-xl border border-[#E5534B]/35 bg-[#E5534B]/10 p-2.5"
            >
              <div className="text-[10px] text-[#F27972]">Mangé (Cash)</div>
              <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-[#F27972]">
                {formatSignedPct(activePt.cashRealChangePct)}
              </div>
              <div className="font-mono text-[10px] tabular-nums text-[#F3EFE6]/75">
                -{formatMoney(activePt.cashEatenAmount, activeRecord.symbol)}
              </div>
            </div>

            <div
              data-tooltip={`Pouvoir d'achat réel qu'il reste en ${analysis.activeYear} de vos ${formatMoney(amount, activeRecord.symbol)} de ${analysis.startYear}.`}
              className="cursor-help rounded-xl border border-white/10 bg-[#0A0D12]/70 p-2.5"
            >
              <div className="text-[10px] text-[#9AA5B4]">Pouvoir restant</div>
              <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-[#F3EFE6]">
                {formatMoney(activePt.cashRealValue, activeRecord.symbol)}
              </div>
              <div className="font-mono text-[10px] tabular-nums text-[#9AA5B4]">
                {isEuro
                  ? `${activeFrfRemaining.toLocaleString('fr-FR')} F`
                  : `sur ${formatMoney(amount, activeRecord.symbol)}`}
              </div>
            </div>

            <div
              data-tooltip={`Somme nécessaire en ${analysis.activeYear} pour acheter le même panier qui coûtait ${formatMoney(amount, activeRecord.symbol)} en ${analysis.startYear} (+${activePt.cumulativeInflationPct.toFixed(1).replace('.', ',')}% prix IPC).`}
              className="cursor-help rounded-xl border border-white/10 bg-[#0A0D12]/70 p-2.5"
            >
              <div className="text-[10px] text-[#9AA5B4]">Même panier</div>
              <div className="mt-0.5 font-mono text-base font-bold tabular-nums text-[#D4AF5F]">
                {formatMoney(activePt.neededEquivalentAmount, activeRecord.symbol)}
              </div>
              <div className="font-mono text-[10px] tabular-nums text-[#9AA5B4]">
                +{activePt.cumulativeInflationPct.toFixed(1).replace('.', ',')}% prix
              </div>
            </div>
          </div>

          {/* Animated SVG Erosion Chart */}
          {chart && (
            <div className="rounded-xl border border-white/10 bg-[#0A0D12]/70 p-2.5">
              <div className="flex items-center justify-between text-[11px] text-[#9AA5B4]">
                <span>Pouvoir d&apos;achat réel (base 100 en {analysis.startYear})</span>
                <div className="flex items-center gap-2 font-mono text-[10px]">
                  <span className="flex items-center gap-1 text-[#F27972]">
                    <span className="h-1.5 w-2.5 rounded-full bg-[#E5534B]" />
                    Cash
                  </span>
                  {isEuro && (
                    <span className="flex items-center gap-1 text-[#2EC486]">
                      <span className="h-1.5 w-2.5 rounded-full bg-[#2EC486]" />
                      Livret A
                    </span>
                  )}
                </div>
              </div>

              <svg
                viewBox={`0 0 ${chart.width} ${chart.height}`}
                className="mt-1 h-[96px] w-full overflow-visible"
                role="img"
                aria-label={`Courbe d'érosion du pouvoir d'achat en ${activeRecord.countryNameFr} de ${analysis.startYear} à ${analysis.activeYear}`}
              >
                <defs>
                  <linearGradient id="erosionFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#E5534B" stopOpacity="0.30" />
                    <stop offset="100%" stopColor="#E5534B" stopOpacity="0.04" />
                  </linearGradient>
                </defs>

                {/* 2021-2023 Inflation Shock Shaded Band */}
                {chart.shockBand && (
                  <rect
                    x={chart.shockBand.x}
                    y={chart.padT}
                    width={chart.shockBand.w}
                    height={chart.plotH}
                    fill="#F59E0B"
                    fillOpacity="0.09"
                  />
                )}

                {/* 100% Baseline */}
                <line
                  x1={chart.padL}
                  x2={chart.width - 12}
                  y1={chart.baselineY}
                  y2={chart.baselineY}
                  stroke="#D4AF5F"
                  strokeDasharray="3 3"
                  strokeOpacity="0.45"
                  strokeWidth="1"
                />
                <text
                  x={chart.padL - 4}
                  y={chart.baselineY + 3}
                  textAnchor="end"
                  fill="#D4AF5F"
                  fontSize="8"
                  fontFamily="JetBrains Mono, monospace"
                >
                  100
                </text>

                {/* 50% Guide */}
                {chart.y50 < chart.height - chart.padB && (
                  <>
                    <line
                      x1={chart.padL}
                      x2={chart.width - 12}
                      y1={chart.y50}
                      y2={chart.y50}
                      stroke="#9AA5B4"
                      strokeDasharray="2 3"
                      strokeOpacity="0.2"
                      strokeWidth="1"
                    />
                    <text
                      x={chart.padL - 4}
                      y={chart.y50 + 3}
                      textAnchor="end"
                      fill="#9AA5B4"
                      fontSize="8"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      50
                    </text>
                  </>
                )}

                {/* Full ghost trajectory */}
                <path
                  d={chart.cashPathFull}
                  fill="none"
                  stroke="#E5534B"
                  strokeOpacity="0.2"
                  strokeWidth="1.5"
                />

                {/* Active eroded area + line */}
                {chart.cashAreaActive && (
                  <path d={chart.cashAreaActive} fill="url(#erosionFill)" />
                )}
                <path
                  d={chart.cashPathActive}
                  fill="none"
                  stroke="#E5534B"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {/* Livret A real trajectory (for Euro) */}
                {isEuro && chart.livretPathActive && (
                  <path
                    d={chart.livretPathActive}
                    fill="none"
                    stroke="#2EC486"
                    strokeWidth="1.8"
                    strokeDasharray="4 2.5"
                    strokeLinecap="round"
                  />
                )}

                {/* Active Year Cursor */}
                <circle
                  cx={chart.activeX}
                  cy={chart.activeCashY}
                  r="4"
                  fill="#F3EFE6"
                  stroke="#E5534B"
                  strokeWidth="2"
                />

                {/* X-axis ticks */}
                {chart.xTicks.map((t) => (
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

          {/* 4-Strategy Real Purchasing Power Comparator (drives Vitruve 3D mood!) */}
          <div>
            <div className="mb-1.5 flex items-center justify-between text-[11px]">
              <span className="font-medium text-[#F3EFE6]">
                Comparateur en pouvoir d&apos;achat réel
              </span>
              <span className="text-[10px] text-[#9AA5B4]">Cliquez pour tester sur Vitruve 3D</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {/* 1. Cash 0% */}
              <button
                type="button"
                onClick={() => onChangeStrategy('cash')}
                aria-pressed={strategy === 'cash'}
                className={`pressable cursor-pointer rounded-xl border p-2.5 text-left transition-colors ${
                  strategy === 'cash'
                    ? 'border-[#E5534B]/70 bg-[#E5534B]/14'
                    : 'border-white/10 bg-[#0A0D12]/65 hover:border-[#E5534B]/40'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1 text-[11px] font-medium text-[#F3EFE6]">
                    <Wallet className="h-3.5 w-3.5 text-[#E5534B]" />
                    Cash (0%)
                  </span>
                  <span className="font-mono text-[11px] font-semibold tabular-nums text-[#F27972]">
                    {formatSignedPct(activePt.cashRealChangePct)}
                  </span>
                </div>
                <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#F3EFE6]">
                  {formatMoney(activePt.cashRealValue, activeRecord.symbol)}
                </div>
                <div className="text-[10px] text-[#9AA5B4]">Compte courant dormant</div>
              </button>

              {/* 2. Livret A */}
              <button
                type="button"
                onClick={() => onChangeStrategy('livretA')}
                aria-pressed={strategy === 'livretA'}
                className={`pressable cursor-pointer rounded-xl border p-2.5 text-left transition-colors ${
                  strategy === 'livretA'
                    ? 'border-[#2EC486]/70 bg-[#2EC486]/14'
                    : 'border-white/10 bg-[#0A0D12]/65 hover:border-[#2EC486]/40'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1 text-[11px] font-medium text-[#F3EFE6]">
                    <ShieldCheck className="h-3.5 w-3.5 text-[#2EC486]" />
                    Livret A
                  </span>
                  <span
                    className={`font-mono text-[11px] font-semibold tabular-nums ${
                      activePt.livretARealChangePct >= 0 ? 'text-[#2EC486]' : 'text-[#F27972]'
                    }`}
                  >
                    {formatSignedPct(activePt.livretARealChangePct)}
                  </span>
                </div>
                <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#F3EFE6]">
                  {formatMoney(activePt.livretARealValue, activeRecord.symbol)}
                </div>
                <div className="text-[10px] text-[#9AA5B4]">Taux Banque de France</div>
              </button>

              {/* 3. Physical Gold */}
              <button
                type="button"
                onClick={() => onChangeStrategy('gold')}
                aria-pressed={strategy === 'gold'}
                className={`pressable cursor-pointer rounded-xl border p-2.5 text-left transition-colors ${
                  strategy === 'gold'
                    ? 'border-[#D4AF5F]/75 bg-[#D4AF5F]/16'
                    : 'border-white/10 bg-[#0A0D12]/65 hover:border-[#D4AF5F]/45'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1 text-[11px] font-medium text-[#F3EFE6]">
                    <Sparkles className="h-3.5 w-3.5 text-[#D4AF5F]" />
                    Or (XAU)
                  </span>
                  <span
                    className={`font-mono text-[11px] font-semibold tabular-nums ${
                      activePt.goldRealChangePct >= 0 ? 'text-[#D4AF5F]' : 'text-[#F27972]'
                    }`}
                  >
                    {formatSignedPct(activePt.goldRealChangePct)}
                  </span>
                </div>
                <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#D4AF5F]">
                  {formatMoney(activePt.goldRealValue, activeRecord.symbol)}
                </div>
                <div className="text-[10px] text-[#9AA5B4]">Net d&apos;inflation ({analysis.startYear}→{analysis.activeYear})</div>
              </button>

              {/* 4. Bitcoin */}
              <button
                type="button"
                onClick={() => onChangeStrategy('btc')}
                aria-pressed={strategy === 'btc'}
                className={`pressable cursor-pointer rounded-xl border p-2.5 text-left transition-colors ${
                  strategy === 'btc'
                    ? 'border-[#F7931A]/75 bg-[#F7931A]/16'
                    : 'border-white/10 bg-[#0A0D12]/65 hover:border-[#F7931A]/45'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1 text-[11px] font-medium text-[#F3EFE6]">
                    <span className="font-mono text-xs font-bold text-[#F7931A]">₿</span>
                    Bitcoin
                  </span>
                  <span className="font-mono text-[11px] font-semibold tabular-nums text-[#F7931A]">
                    ×{analysis.btcNominalMultiple >= 10 ? Math.round(analysis.btcNominalMultiple) : analysis.btcNominalMultiple.toFixed(1).replace('.', ',')}
                  </span>
                </div>
                <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-[#F7931A]">
                  {formatMoney(analysis.btcRealValue, activeRecord.symbol)}
                </div>
                <div className="text-[10px] text-[#9AA5B4]">
                  {analysis.startYear < 2013
                    ? 'Depuis 2013 (marché BTC)'
                    : `Réel (${analysis.btcStartYear}→${analysis.activeYear})`}
                </div>
              </button>
            </div>
          </div>

          {/* Simple Commodity Drivers Summary inside Erosion tab */}
          <div className="rounded-xl border border-white/10 bg-[#0A0D12]/65 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[#F3EFE6]">
                Hausse des matières 1ères (FMI · depuis {analysis.startYear})
              </span>
              <button
                type="button"
                onClick={onOpenCommodities}
                className="pressable inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-[#D4AF5F] hover:underline"
              >
                <span>Détail</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>

            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {(['PNRG', 'PFOOD', 'PMETA'] as const).map((id) => {
                const rec = commodities.records.find((r) => r.id === id);
                if (!rec) return null;
                const { priceChangePct } = computeCommodityChange(rec, analysis.startYear);
                const color =
                  id === 'PNRG' ? '#F59E0B' : id === 'PFOOD' ? '#2EC486' : '#D4AF5F';
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={onOpenCommodities}
                    className="pressable cursor-pointer rounded-lg border border-white/[0.07] bg-[#11161F]/80 px-2 py-1.5 text-left hover:border-[#D4AF5F]/40"
                  >
                    <div className="text-[10px] text-[#9AA5B4]">{rec.shortFr}</div>
                    <div
                      className="mt-0.5 font-mono text-xs font-bold tabular-nums"
                      style={{ color }}
                    >
                      {formatSignedPct(priceChangePct)}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* World Inflation Erosion Ranking (click any country to inspect!) */}
      <div className="border-t border-white/10 px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-[#F3EFE6]">
            Comparer l&apos;érosion par pays (depuis {startYear})
          </h3>
          <span className="font-mono text-[11px] tabular-nums text-[#9AA5B4]">
            {filteredRanking.length} pays
          </span>
        </div>

        <div className="relative mt-2">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9AA5B4]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="France, Suisse, Japon, Turquie, Vietnam…"
            aria-label="Filtrer les pays par érosion d'inflation"
            className="w-full rounded-lg border border-white/10 bg-[#0A0D12]/80 py-1.5 pl-8 pr-7 text-xs text-[#F3EFE6] placeholder:text-[#9AA5B4]/80 focus:border-[#E5534B]/55 focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Effacer la recherche d'érosion"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer rounded p-1 text-[#9AA5B4] hover:text-[#F3EFE6]"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        <ul className="mt-2 space-y-1" role="list">
          {filteredRanking.slice(0, 60).map((item, idx) => {
            const isSelected = item.record.countryCode === activeRecord.countryCode;
            const lostPct = item.purchasingPowerLostPct;
            const badgeTone =
              lostPct > -20
                ? 'border-[#2EC486]/45 bg-[#2EC486]/12 text-[#2EC486]'
                : lostPct > -45
                  ? 'border-[#F08A4B]/45 bg-[#F08A4B]/12 text-[#F5A86E]'
                  : 'border-[#E5534B]/50 bg-[#E5534B]/15 text-[#F27972]';

            return (
              <motion.li key={item.record.countryCode} layout>
                <button
                  type="button"
                  onClick={() => onSelectCountry(item.record.countryCode)}
                  aria-pressed={isSelected}
                  className={`pressable flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                    isSelected
                      ? 'border-[#D4AF5F]/65 bg-[#171E2A]'
                      : 'border-white/[0.06] bg-[#0A0D12]/55 hover:border-white/20 hover:bg-[#141B26]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="w-5 shrink-0 font-mono text-[10px] tabular-nums text-[#9AA5B4]">
                      #{idx + 1}
                    </span>
                    <span className="flex h-6 min-w-[2.6rem] shrink-0 items-center justify-center rounded border border-white/10 bg-[#11161F] px-1 font-mono text-[11px] font-semibold text-[#F3EFE6]">
                      {getDisplayCode(item.record, catalogScope)}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-[#F3EFE6]">
                        {item.record.countryNameFr}
                      </div>
                      <div className="truncate font-mono text-[10px] text-[#9AA5B4]">
                        Prix +{Math.round(item.cumulativeInflationPct).toLocaleString('fr-FR')}% ({item.startYear}→{item.endYear})
                      </div>
                    </div>
                  </div>
                  <span
                    className={`shrink-0 rounded-md border px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${badgeTone}`}
                  >
                    {formatSignedPct(lostPct)}
                  </span>
                </button>
              </motion.li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
