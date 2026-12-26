import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Coins, Eye, HelpCircle, Scale, Wallet } from 'lucide-react';
import type {
  CurrencyPpaRecord,
  RealityHolding,
  RealityPeriod,
} from '../types/ppa';
import type { RealitySnapshot } from '../utils/realityCalculator';
import { formatSignedPct } from '../utils/ppaCalculations';

interface RealityPanelProps {
  refRecord: CurrencyPpaRecord;
  refAmount: number;
  holding: RealityHolding;
  onChangeHolding: (h: RealityHolding) => void;
  period: RealityPeriod;
  onChangePeriod: (p: RealityPeriod) => void;
  snapshot: RealitySnapshot;
}

const PERIOD_OPTIONS: Array<{ id: RealityPeriod; label: string }> = [
  { id: 1999, label: '1999 (Euro)' },
  { id: 2002, label: '2002' },
  { id: 2010, label: '2010' },
  { id: 2020, label: '2020' },
];

function formatMoney(val: number, symbol: string): string {
  if (!Number.isFinite(val)) return `— ${symbol}`;
  if (Math.abs(val) >= 1_000_000) {
    return `${(val / 1_000_000).toFixed(2).replace('.', ',')} M ${symbol}`;
  }
  return `${Math.round(val).toLocaleString('fr-FR')} ${symbol}`;
}

export function RealityPanel({
  refRecord,
  refAmount,
  holding,
  onChangeHolding,
  period,
  onChangePeriod,
  snapshot,
}: RealityPanelProps) {
  const [ipcHelpOpen, setIpcHelpOpen] = useState(false);
  const isGold = holding === 'gold';

  const primaryTrueValue = isGold
    ? snapshot.goldTrueValueGeneral
    : snapshot.fiatTrueValueGeneral;
  const primaryChangePct = isGold
    ? snapshot.goldPowerChangeGeneralPct
    : snapshot.fiatPowerChangeGeneralPct;
  const officialTrueValue = isGold
    ? snapshot.goldTrueValueCpi
    : snapshot.fiatTrueValueCpi;
  const officialChangePct = isGold
    ? snapshot.goldPowerChangeCpiPct
    : snapshot.fiatPowerChangeCpiPct;

  // Dual curve: Fiat vs Gold true purchasing power (base 100)
  const chart = useMemo(() => {
    const pts = snapshot.curve;
    if (pts.length < 2) return null;

    const width = 336;
    const height = 96;
    const padL = 28;
    const padR = 12;
    const padT = 12;
    const padB = 18;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;

    const allVals = pts.flatMap((p) => [p.fiatRealIndex, p.goldRealIndex, 100]);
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

    const baselineY = yOf(100);
    const lastIdx = pts.length - 1;
    const midIdx = Math.floor(lastIdx / 2);

    return {
      width,
      height,
      padL,
      baselineY,
      fiatPath,
      goldPath,
      lastX: xOf(lastIdx),
      lastFiatY: yOf(pts[lastIdx].fiatRealIndex),
      lastGoldY: yOf(pts[lastIdx].goldRealIndex),
      ticks: [
        { x: xOf(0), label: String(pts[0].year) },
        { x: xOf(midIdx), label: String(pts[midIdx].year) },
        { x: xOf(lastIdx), label: String(pts[lastIdx].year) },
      ],
    };
  }, [snapshot.curve]);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      {/* Header + Holding Switcher ("Je suis en EUR" vs "Je suis en Or") */}
      <div className="border-b border-white/10 px-4 pb-3 pt-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5">
              <Eye className="h-4 w-4 text-[#D4AF5F]" />
              <h2 className="font-[family-name:var(--font-display)] text-xl font-semibold leading-tight text-[#F3EFE6]">
                Réalité · Vraie valeur
              </h2>
              <button
                type="button"
                onClick={() => setIpcHelpOpen((prev) => !prev)}
                aria-expanded={ipcHelpOpen}
                aria-label="Comprendre IPC officiel et inflation générale"
                title="Qu'est-ce que l'IPC officiel et l'inflation générale ?"
                className={`flex h-4 w-4 cursor-pointer items-center justify-center rounded-full transition-colors ${
                  ipcHelpOpen
                    ? 'bg-[#D4AF5F]/25 text-[#D4AF5F]'
                    : 'text-[#9AA5B4]/80 hover:bg-white/10 hover:text-[#F3EFE6]'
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
          <span className="rounded-md border border-[#D4AF5F]/35 bg-[#D4AF5F]/12 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[#D4AF5F]">
            {snapshot.period}→{snapshot.latestYear}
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
              <div className="mt-2 space-y-1.5 rounded-xl border border-[#D4AF5F]/30 bg-[#0A0D12]/85 p-2.5 text-[11px] leading-relaxed text-[#F3EFE6]/85">
                <p>
                  <strong className="font-mono text-[#F3EFE6]">IPC officiel</strong>{' '}
                  <span className="text-[#9AA5B4]">(Indice des Prix à la Consommation)</span> :
                  l&apos;inflation officielle mesurée par l&apos;État (INSEE / Banque Mondiale) sur un
                  panier moyen de consommation.
                </p>
                <p>
                  <strong className="font-mono text-[#F27972]">Inflation générale</strong> : indice
                  élargi combinant <strong>40 % IPC officiel</strong> +{' '}
                  <strong>60 % matières premières réelles</strong> (alimentation, énergie, métaux —
                  FMI) pour refléter la perte réelle face aux ressources essentielles.
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Big Clear 2-Way Holding Toggle: Fiat vs Gold */}
        <div
          className="mt-2.5 grid grid-cols-2 gap-1.5"
          role="group"
          aria-label="Choisir si votre épargne est en monnaie ou en Or"
        >
          <button
            type="button"
            aria-pressed={!isGold}
            onClick={() => onChangeHolding('fiat')}
            className={`pressable flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
              !isGold
                ? 'border-[#E5534B]/70 bg-[#E5534B]/18 text-[#F3EFE6] shadow-sm'
                : 'border-white/10 bg-[#0A0D12]/65 text-[#9AA5B4] hover:border-white/25 hover:text-[#F3EFE6]'
            }`}
          >
            <Wallet className={`h-3.5 w-3.5 ${!isGold ? 'text-[#F27972]' : 'text-[#9AA5B4]'}`} />
            <span>Je suis en {refRecord.currencyCode}</span>
          </button>

          <button
            type="button"
            aria-pressed={isGold}
            onClick={() => onChangeHolding('gold')}
            className={`pressable flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
              isGold
                ? 'border-[#D4AF5F]/80 bg-[#D4AF5F]/20 text-[#F3EFE6] shadow-sm'
                : 'border-white/10 bg-[#0A0D12]/65 text-[#9AA5B4] hover:border-[#D4AF5F]/45 hover:text-[#F3EFE6]'
            }`}
          >
            <Coins className={`h-3.5 w-3.5 ${isGold ? 'text-[#D4AF5F]' : 'text-[#9AA5B4]'}`} />
            <span>Je suis en Or (XAU)</span>
          </button>
        </div>

        {/* Period Pills */}
        <div className="mt-2 flex flex-wrap items-center gap-1" role="group" aria-label="Année de départ">
          {PERIOD_OPTIONS.map((opt) => {
            const active = period === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangePeriod(opt.id)}
                className={`pressable flex-1 cursor-pointer rounded-lg px-2 py-1 font-mono text-[11px] font-medium transition-colors ${
                  active
                    ? 'bg-[#D4AF5F] text-[#0A0D12] shadow-sm'
                    : 'border border-white/10 bg-[#0A0D12]/70 text-[#9AA5B4] hover:border-[#D4AF5F]/45 hover:text-[#F3EFE6]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content */}
      <div className="space-y-3 px-4 py-3">
        {/* Hero Verdict Card */}
        <div
          className={`rounded-2xl border p-3.5 ${
            isGold
              ? 'border-[#D4AF5F]/45 bg-gradient-to-br from-[#D4AF5F]/15 via-[#11161F] to-[#0A0D12]'
              : 'border-[#E5534B]/45 bg-gradient-to-br from-[#E5534B]/14 via-[#11161F] to-[#0A0D12]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 text-[11px] text-[#9AA5B4]">
            <span>
              {isGold
                ? `Vraie valeur de votre Or (${snapshot.goldGramsBought >= 10 ? Math.round(snapshot.goldGramsBought).toLocaleString('fr-FR') : snapshot.goldGramsBought.toFixed(1).replace('.', ',')} g · ${snapshot.goldOuncesBought.toFixed(2).replace('.', ',')} oz)`
                : `Vraie valeur de ${formatMoney(refAmount, refRecord.symbol)} depuis ${snapshot.period}`}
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

          {/* Official CPI vs General Inflation Mini Row */}
          <div className="mt-2.5 grid grid-cols-2 gap-2 border-t border-white/10 pt-2.5">
            <div
              className="rounded-lg bg-[#0A0D12]/70 px-2.5 py-1.5"
              title="IPC = Indice des Prix à la Consommation (inflation officielle mesurée par l'INSEE / Banque Mondiale)"
            >
              <div className="flex items-center gap-1 text-[10px] text-[#9AA5B4]">
                <span>Après IPC officiel</span>
                <button
                  type="button"
                  onClick={() => setIpcHelpOpen((prev) => !prev)}
                  aria-label="Définition de l'IPC officiel"
                  className="cursor-pointer text-[#9AA5B4]/75 hover:text-[#D4AF5F]"
                >
                  <HelpCircle className="h-2.5 w-2.5" />
                </button>
              </div>
              <div className="mt-0.5 flex items-baseline justify-between gap-1">
                <span className="font-mono text-xs font-semibold tabular-nums text-[#F3EFE6]">
                  {formatMoney(officialTrueValue, refRecord.symbol)}
                </span>
                <span
                  className={`font-mono text-[10.5px] font-semibold tabular-nums ${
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
                  className={`font-mono text-[10.5px] font-semibold tabular-nums ${
                    primaryChangePct >= 0 ? 'text-[#2EC486]' : 'text-[#F27972]'
                  }`}
                >
                  {formatSignedPct(primaryChangePct)}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Direct Duel: Monnaie vs Or (1-click compare!) */}
        <div className="rounded-xl border border-white/10 bg-[#0A0D12]/65 p-2.5">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#F3EFE6]">
            <Scale className="h-3.5 w-3.5 text-[#D4AF5F]" />
            <span>Duel direct en vraie valeur ({snapshot.period} → {snapshot.latestYear})</span>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onChangeHolding('fiat')}
              className={`pressable cursor-pointer rounded-lg border p-2 text-left transition-colors ${
                !isGold
                  ? 'border-[#E5534B]/65 bg-[#E5534B]/12'
                  : 'border-white/[0.07] bg-[#11161F]/70 hover:border-white/20'
              }`}
            >
              <div className="text-[10px] text-[#9AA5B4]">Gardé en {refRecord.currencyCode}</div>
              <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#F27972]">
                {formatMoney(snapshot.fiatTrueValueGeneral, refRecord.symbol)}
              </div>
              <div className="font-mono text-[10px] tabular-nums text-[#F27972]/85">
                {formatSignedPct(snapshot.fiatPowerChangeGeneralPct)} réel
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
              <div className="text-[10px] text-[#9AA5B4]">Gardé en Or (XAU)</div>
              <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#D4AF5F]">
                {formatMoney(snapshot.goldTrueValueGeneral, refRecord.symbol)}
              </div>
              <div className="font-mono text-[10px] tabular-nums text-[#2EC486]">
                {formatSignedPct(snapshot.goldPowerChangeGeneralPct)} réel
              </div>
            </button>
          </div>
        </div>

        {/* Dual SVG Curve: Fiat vs Gold True Value (Base 100) */}
        {chart && (
          <div className="rounded-xl border border-white/10 bg-[#0A0D12]/70 p-2.5">
            <div className="flex items-center justify-between text-[10.5px] text-[#9AA5B4]">
              <span>Pouvoir d&apos;achat réel (base 100 en {snapshot.period})</span>
              <div className="flex items-center gap-2 font-mono text-[9.5px]">
                <span className="flex items-center gap-1 text-[#D4AF5F]">
                  <span className="h-1.5 w-2.5 rounded-full bg-[#D4AF5F]" />
                  Or
                </span>
                <span className="flex items-center gap-1 text-[#F27972]">
                  <span className="h-1.5 w-2.5 rounded-full bg-[#E5534B]" />
                  {refRecord.currencyCode}
                </span>
              </div>
            </div>
            <svg
              viewBox={`0 0 ${chart.width} ${chart.height}`}
              className="mt-1 h-[90px] w-full overflow-visible"
              role="img"
              aria-label={`Comparaison vraie valeur ${refRecord.currencyCode} face à l'Or de ${snapshot.period} à ${snapshot.latestYear}`}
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
                strokeWidth={isGold ? 2.4 : 1.5}
                strokeOpacity={isGold ? 1 : 0.55}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* Fiat real line */}
              <path
                d={chart.fiatPath}
                fill="none"
                stroke="#E5534B"
                strokeWidth={!isGold ? 2.4 : 1.5}
                strokeOpacity={!isGold ? 1 : 0.6}
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              <circle cx={chart.lastX} cy={chart.lastGoldY} r={isGold ? 3.8 : 2.6} fill="#D4AF5F" />
              <circle cx={chart.lastX} cy={chart.lastFiatY} r={!isGold ? 3.8 : 2.6} fill="#E5534B" />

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
              Détail du panier réel ({isGold ? 'en Or' : `en ${refRecord.currencyCode}`})
            </span>
            <span className="font-mono text-[9.5px] text-[#9AA5B4]">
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
                        <span className="rounded bg-white/[0.06] px-1 font-mono text-[9px] text-[#9AA5B4]">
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
