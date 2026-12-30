import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Activity, ArrowRight, Coins, ExternalLink, HelpCircle, Landmark, Maximize2, Minimize2, Network, Plane, Scale, Shield, TrendingDown, TrendingUp, X } from 'lucide-react';
import type {
  CatalogScope,
  CountryCbdcInfo,
  CountryMacroData,
  CountryTaxInfo,
  CurrencyPpaRecord,
  MoodDescriptor,
  RankedCurrency,
} from '../types/ppa';
import { formatInCountryFr, formatTaxPctFr, getDisplayCode } from '../utils/ppaCalculations';
import {
  getCountryTaxTransparency,
  getCrsShortBadge,
  getFatcaShortBadge,
} from '../data/taxTransparency';
import { getCountryBankingNetworks } from '../data/bankingNetworks';
import { CBDC_STATUS_META, getCountryCbdcInfo } from '../data/cbdcData';
import {
  FOREIGN_INCOME_BADGE_CLASS,
  TAX_SYSTEM_META,
  getCountryTaxInfo,
} from '../data/globalTaxData';
import { SHORT_STAY_META, getShortStayVisaRule } from '../data/passportMatrix';
import { VISA_CATEGORY_META, getCountryVisaProfile } from '../data/visaData';
import {
  classifyEconomicRegime,
  formatSdrAmount,
  getSdrStatusMeta,
} from '../services/macroRegimeService';

interface CurrencyDetailDrawerProps {
  refRecord: CurrencyPpaRecord;
  target: RankedCurrency;
  targetMacro?: CountryMacroData;
  targetTaxInfo?: CountryTaxInfo;
  targetCbdcInfo?: CountryCbdcInfo;
  catalogScope: CatalogScope;
  mood: MoodDescriptor;
  budget: number;
  onChangeBudget: (val: number) => void;
  expanded?: boolean;
  sideBySide?: boolean;
  dockedToSelection?: boolean;
  onToggleExpand?: () => void;
  onOpenVisasTab?: (countryCode: string) => void;
  onClose: () => void;
}

const BUDGET_PRESETS = [1000, 2500, 5000];

export function CurrencyDetailDrawer({
  refRecord,
  target,
  targetMacro,
  targetTaxInfo,
  targetCbdcInfo,
  catalogScope,
  mood,
  budget,
  onChangeBudget,
  expanded = false,
  sideBySide = false,
  dockedToSelection = false,
  onToggleExpand,
  onOpenVisasTab,
  onClose,
}: CurrencyDetailDrawerProps) {
  const [sdrHelpOpen, setSdrHelpOpen] = useState(false);
  const [networkHelpOpen, setNetworkHelpOpen] = useState(false);

  const equivalentBudget = useMemo(() => {
    return budget * (refRecord.liveCplUsd / target.liveCplUsd);
  }, [budget, refRecord.liveCplUsd, target.liveCplUsd]);

  const localCurrencyConverted = useMemo(() => {
    return budget * target.marketCrossRate;
  }, [budget, target.marketCrossRate]);

  // Build historical relative living standard curve (2021 -> 2025 -> Live)
  const chartPoints = useMemo(() => {
    const refMap = new Map(refRecord.history.map((h) => [h.year, h.cplUsd]));
    const pts: Array<{ label: string; powerPct: number }> = [];

    for (const h of target.history) {
      const refCpl = refMap.get(h.year);
      if (refCpl && h.cplUsd > 0) {
        pts.push({
          label: h.year,
          powerPct: ((refCpl / h.cplUsd) - 1) * 100,
        });
      }
    }
    pts.push({
      label: 'Live',
      powerPct: target.pouvoirDeViePct,
    });
    return pts;
  }, [refRecord.history, target.history, target.pouvoirDeViePct]);

  const svgChart = useMemo(() => {
    const width = 320;
    const height = 88;
    const padX = 14;
    const padY = 14;
    const values = chartPoints.map((p) => p.powerPct);
    const minVal = Math.min(...values, -5);
    const maxVal = Math.max(...values, 5);
    const span = Math.max(maxVal - minVal, 10);

    const coords = chartPoints.map((pt, idx) => {
      const x =
        chartPoints.length === 1
          ? width / 2
          : padX + (idx / (chartPoints.length - 1)) * (width - padX * 2);
      const y = height - padY - ((pt.powerPct - minVal) / span) * (height - padY * 2);
      return { ...pt, x, y };
    });

    const zeroY = height - padY - ((0 - minVal) / span) * (height - padY * 2);
    const pathD = coords
      .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
      .join(' ');
    const areaD =
      coords.length > 1
        ? `${pathD} L ${coords[coords.length - 1].x.toFixed(1)} ${height - padY} L ${coords[0].x.toFixed(1)} ${height - padY} Z`
        : '';

    return { width, height, coords, zeroY, pathD, areaD };
  }, [chartPoints]);

  const isPositive = target.pouvoirDeViePct >= 0;
  const formattedGain = `${isPositive ? '+' : ''}${target.pouvoirDeViePct.toFixed(1).replace('.', ',')}\u202F%`;
  const formattedValuation = `${target.valuationGapPct >= 0 ? '+' : ''}${target.valuationGapPct.toFixed(1).replace('.', ',')}\u202F%`;

  return (
    <motion.section
      initial={{ opacity: 0, y: 12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 10, scale: 0.98 }}
      transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
      aria-label={`Détail comparatif ${refRecord.currencyCode} vers ${target.currencyCode}`}
      className={`bg-[#11161F] px-4 py-3 ${
        sideBySide
          ? 'border-0'
          : dockedToSelection
            ? 'border-t-2 border-[#D4AF5F]'
            : 'border-b border-[#D4AF5F]/25 lg:border-b-0 lg:border-t'
      }`}
    >
      {/* Header row */}
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs text-[#9AA5B4]">
            <span className="font-mono font-semibold text-[#D4AF5F]">
              {getDisplayCode(refRecord, catalogScope)}
            </span>
            <ArrowRight className="h-3.5 w-3.5 text-[#9AA5B4]" />
            <span className="font-mono font-semibold text-[#F3EFE6]">
              {getDisplayCode(target, catalogScope)}
            </span>
            <span className="text-[#9AA5B4]/60">·</span>
            <span>{target.countryNameFr}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-baseline gap-2.5">
            <span
              className="font-mono text-2xl font-semibold tabular-nums"
              style={{ color: mood.accentHex }}
            >
              {formattedGain}
            </span>
            <span className="text-xs text-[#9AA5B4]">de pouvoir de vie comparé</span>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {onToggleExpand && (
            <button
              type="button"
              onClick={onToggleExpand}
              aria-label={expanded ? 'Réduire la fiche pays' : 'Agrandir la fiche pays'}
              aria-pressed={expanded}
              data-tooltip={expanded ? 'Réduire et réafficher la liste' : 'Agrandir la fiche en plein panneau'}
              className="pressable hidden h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-[#0A0D12] text-[#9AA5B4] hover:border-[#D4AF5F]/40 hover:text-[#F3EFE6] lg:flex"
            >
              {expanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la fiche comparative"
            data-tooltip="Fermer la fiche"
            className="pressable flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-[#0A0D12] text-[#9AA5B4] hover:border-[#D4AF5F]/40 hover:text-[#F3EFE6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Concrete living standard simulator */}
      <div className="mt-2.5 rounded-xl border border-white/10 bg-[#0A0D12]/80 p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-[#9AA5B4]">Équivalent niveau de vie</span>
          <div className="flex items-center gap-1">
            {BUDGET_PRESETS.map((amount) => (
              <button
                key={amount}
                type="button"
                onClick={() => onChangeBudget(amount)}
                className={`pressable cursor-pointer rounded-md px-2 py-0.5 font-mono text-[11px] tabular-nums ${
                  Math.abs(budget - amount) < 0.5
                    ? 'bg-[#D4AF5F]/20 text-[#D4AF5F] ring-1 ring-[#D4AF5F]/40'
                    : 'bg-white/[0.04] text-[#9AA5B4] hover:text-[#F3EFE6]'
                }`}
              >
                {amount.toLocaleString('fr-FR')} {refRecord.symbol}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-[#F3EFE6]/90">
          <span className="font-mono font-semibold tabular-nums text-[#F3EFE6]">
            {budget.toLocaleString('fr-FR')} {refRecord.symbol}
          </span>{' '}
          (soit{' '}
          <span className="font-mono tabular-nums text-[#9AA5B4]">
            {Math.round(localCurrencyConverted).toLocaleString('fr-FR')} {target.symbol}
          </span>
          ) dépensés{' '}
          <strong className="font-semibold text-[#F3EFE6]">
            {formatInCountryFr(target.countryCode, target.countryNameFr)}
          </strong>{' '}
          équivalent à{' '}
          <span
            className="font-mono font-semibold tabular-nums"
            style={{ color: mood.accentHex }}
          >
            {Math.round(equivalentBudget).toLocaleString('fr-FR')} {refRecord.symbol}
          </span>{' '}
          de panier domestique ({refRecord.countryNameFr}).
        </p>
      </div>

      {/* 3 Telemetry metrics */}
      <div className="mt-2.5 grid grid-cols-3 gap-2">
        <div className="rounded-lg border border-white/10 bg-[#0A0D12]/60 p-2">
          <div className="text-[11px] text-[#9AA5B4]">Prix locaux</div>
          <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-[#F3EFE6]">
            {target.relativePriceIndex.toFixed(1).replace('.', ',')}
          </div>
          <div className="text-[10px] text-[#9AA5B4]">
            Base 100 = {getDisplayCode(refRecord, catalogScope)}
          </div>
        </div>

        <div className="rounded-lg border border-white/10 bg-[#0A0D12]/60 p-2.5">
          <div className="text-[11px] text-[#9AA5B4]">Écart PPA / Spot</div>
          <div
            className={`mt-0.5 font-mono text-sm font-semibold tabular-nums ${
              target.valuationGapPct >= 0 ? 'text-[#2EC486]' : 'text-[#E5534B]'
            }`}
          >
            {formattedValuation}
          </div>
          <div className="text-[10px] text-[#9AA5B4]">
            {target.valuationGapPct >= 0 ? 'Devise décotée' : 'Devise chère'}
          </div>
        </div>

        <div className="rounded-lg border border-white/10 bg-[#0A0D12]/60 p-2.5">
          <div className="text-[11px] text-[#9AA5B4]">
            Dynamique {target.dataSource === 'oecd' ? 'OCDE' : 'BM ICP'}
          </div>
          <div className="mt-0.5 flex items-center gap-1 font-mono text-sm font-semibold tabular-nums text-[#F3EFE6]">
            {target.deltaTrendPct >= 0 ? (
              <TrendingUp className="h-3.5 w-3.5 text-[#2EC486]" />
            ) : (
              <TrendingDown className="h-3.5 w-3.5 text-[#E5534B]" />
            )}
            <span>
              {target.deltaTrendPct >= 0 ? '+' : ''}
              {target.deltaTrendPct.toFixed(1).replace('.', ',')}{'\u202F%'}
            </span>
          </div>
          <div className="text-[10px] text-[#9AA5B4]">vs période préc.</div>
        </div>
      </div>

      {/* Target Country Live Economic Regime Strip */}
      {targetMacro && (() => {
        const regime = classifyEconomicRegime(targetMacro);
        const fmtP = (v: number | null) =>
          v === null || !Number.isFinite(v)
            ? '—'
            : `${v > 0 ? '+' : ''}${v.toFixed(1).replace('.', ',')}\u202F%`;
        return (
          <div className="mt-2 rounded-xl border border-white/10 bg-[#0A0D12]/65 px-2.5 py-2">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="flex items-center gap-1 text-[11px] font-medium text-[#9AA5B4]">
                <Activity className="h-3 w-3 text-[#D4AF5F]" />
                <span>Régime économique · {target.countryNameFr}</span>
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${regime.pillClass}`}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: regime.dotHex }}
                />
                {regime.labelFr}
              </span>
            </div>
            <p className="mt-1 font-mono text-[11px] text-[#9AA5B4]">
              IPC {fmtP(targetMacro.inflationYoYPct)} ({targetMacro.inflationSource} {targetMacro.inflationPeriod}) · PIB {fmtP(targetMacro.gdpGrowthPct)} ({targetMacro.gdpSource} {targetMacro.gdpPeriod})
              {targetMacro.quarterlyGdp && targetMacro.quarterlyGdp.length > 0 && (() => {
                const lastQ = targetMacro.quarterlyGdp[targetMacro.quarterlyGdp.length - 1];
                const qLabel = lastQ.period.replace(/^20(\d\d)-Q(\d)$/, 'T$2 $1');
                const qSrc = targetMacro.quarterlyGdpSource ?? 'OCDE';
                return ` · ${qLabel} ${fmtP(lastQ.value)} (${qSrc})`;
              })()}
            </p>
          </div>
        );
      })()}

      {/* Target Country Live IMF SDR (DTS) & Public Debt Strip */}
      {targetMacro &&
        ((targetMacro.sdrHoldingsBn !== undefined && targetMacro.sdrHoldingsBn !== null) ||
          (targetMacro.publicDebtPctGdp !== undefined && targetMacro.publicDebtPctGdp !== null)) &&
        (() => {
          const sdrStatus = getSdrStatusMeta(targetMacro.sdrRatioPct);
          return (
            <div className="mt-2 rounded-xl border border-white/10 bg-[#0A0D12]/65 px-2.5 py-2">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="flex items-center gap-1 text-[11px] font-medium text-[#9AA5B4]">
                  <Landmark className="h-3 w-3 text-[#D4AF5F]" />
                  <span>Réserves DTS (FMI) &amp; Dette</span>
                  <button
                    type="button"
                    onClick={() => setSdrHelpOpen((prev) => !prev)}
                    data-tooltip="C'est quoi les DTS ?"
                    aria-label="Explication des DTS (Droits de Tirage Spéciaux)"
                    className="ml-0.5 inline-flex cursor-pointer items-center text-[#9AA5B4] hover:text-[#D4AF5F]"
                  >
                    <HelpCircle className="h-3 w-3" />
                  </button>
                </span>
                {targetMacro.sdrRatioPct !== undefined && targetMacro.sdrRatioPct !== null && (
                  <span
                    className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${sdrStatus.pillClass}`}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: sdrStatus.dotHex }}
                    />
                    {targetMacro.sdrRatioPct.toFixed(1).replace('.', ',')}{'\u202F%'} · {sdrStatus.labelFr}
                  </span>
                )}
              </div>
              <p className="mt-1 font-mono text-[11px] text-[#9AA5B4]">
                {targetMacro.sdrHoldingsBn !== undefined && targetMacro.sdrHoldingsBn !== null && (
                  <>
                    DTS {formatSdrAmount(targetMacro.sdrHoldingsBn)} / Alloc.{' '}
                    {formatSdrAmount(targetMacro.sdrAllocationBn)} ({targetMacro.sdrPeriod || 'FMI'})
                  </>
                )}
                {targetMacro.sdrHoldingsBn !== undefined &&
                  targetMacro.sdrHoldingsBn !== null &&
                  targetMacro.publicDebtPctGdp !== undefined &&
                  targetMacro.publicDebtPctGdp !== null &&
                  ' · '}
                {targetMacro.publicDebtPctGdp !== undefined &&
                  targetMacro.publicDebtPctGdp !== null && (
                    <>
                      Dette {targetMacro.publicDebtPctGdp.toFixed(1).replace('.', ',')}{'\u202F%'} PIB (FMI{' '}
                      {targetMacro.publicDebtPeriod || '2026'})
                    </>
                  )}
              </p>
              {sdrHelpOpen && (
                <p className="mt-1.5 rounded-lg border border-[#D4AF5F]/20 bg-[#11161F]/80 p-2 text-[10px] leading-snug text-[#9AA5B4]">
                  <strong className="text-[#F3EFE6]">DTS (Droits de Tirage Spéciaux · XDR)</strong>{' '}
                  : actif de réserve international du FMI (panier USD, EUR, CNY, JPY, GBP). Ratio{' '}
                  <span className="font-mono text-[#2EC486]">&gt; 100 %</span> = pays excédentaire ;
                  ratio <span className="font-mono text-[#F27972]">&lt; 30 %</span> = réserves FMI
                  quasiment épuisées.
                </p>
              )}
            </div>
          );
        })()}

      {/* Target Country Expat & Foreign-Income Taxation Strip */}
      {(() => {
        const taxInfo = targetTaxInfo ?? getCountryTaxInfo(target.countryCode);
        if (!taxInfo) return null;
        const sysMeta = TAX_SYSTEM_META[taxInfo.system];
        return (
          <div className="mt-2 rounded-xl border border-white/10 bg-[#0A0D12]/65 px-2.5 py-2">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="flex items-center gap-1 text-[11px] font-medium text-[#9AA5B4]">
                <Scale className="h-3 w-3 text-[#14B8A6]" />
                <span>Fiscalité Expat · {target.countryNameFr}</span>
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${sysMeta.pillClass}`}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: sysMeta.dotHex }}
                />
                {sysMeta.shortLabelFr}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[10px] text-[#9AA5B4]">
              <span
                className={`rounded border px-1.5 py-px font-semibold ${FOREIGN_INCOME_BADGE_CLASS[taxInfo.foreignIncome]}`}
              >
                Étranger : {taxInfo.foreignIncomeLabelFr}
              </span>
              <span>
                IR {formatTaxPctFr(taxInfo.pitTopPct)} · IS {formatTaxPctFr(taxInfo.citPct)} · TVA {formatTaxPctFr(taxInfo.vatPct)}
              </span>
            </div>
            <p className="mt-1 text-[11px] leading-snug text-[#9AA5B4]">
              {taxInfo.expatNoteFr}
            </p>
          </div>
        );
      })()}

      {/* Target Country Visas & Residency Strip */}
      {(() => {
        const shortStay = getShortStayVisaRule(refRecord.countryCode, target.countryCode);
        const ssMeta = SHORT_STAY_META[shortStay.access];
        const visaProfile = getCountryVisaProfile(target.countryCode, target.countryNameFr);
        const uniqueCats = Array.from(new Set(visaProfile.programs.map((p) => p.category)));
        return (
          <div className="mt-2 rounded-xl border border-white/10 bg-[#0A0D12]/65 px-2.5 py-2">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="flex items-center gap-1 text-[11px] font-medium text-[#9AA5B4]">
                <Plane className="h-3 w-3 text-[#D4AF5F]" />
                <span>Visas &amp; Résidence · {target.countryNameFr}</span>
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${ssMeta.pillClass}`}
              >
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: ssMeta.dotHex }}
                />
                {shortStay.shortLabelFr}
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              {uniqueCats.map((cat) => {
                const cm = VISA_CATEGORY_META[cat];
                return (
                  <span
                    key={cat}
                    className={`rounded border px-1.5 py-px font-mono text-[10px] font-semibold ${cm.pillClass}`}
                  >
                    {cm.shortLabelFr}
                  </span>
                );
              })}
              {onOpenVisasTab && (
                <button
                  type="button"
                  onClick={() => onOpenVisasTab(target.countryCode)}
                  className="ml-auto inline-flex cursor-pointer items-center gap-0.5 rounded border border-[#D4AF5F]/40 bg-[#D4AF5F]/12 px-1.5 py-px font-mono text-[10px] font-semibold text-[#D4AF5F] hover:bg-[#D4AF5F]/22"
                >
                  <span>Détails ({visaProfile.programs.length})</span>
                  <ArrowRight className="h-2.5 w-2.5" />
                </button>
              )}
            </div>
            <p className="mt-1 text-[11px] leading-snug text-[#9AA5B4]">
              {visaProfile.summaryFr}
            </p>
          </div>
        );
      })()}

      {/* Target Country MNBC (CBDC) Status Strip */}
      {(() => {
        const cbdc = targetCbdcInfo ?? getCountryCbdcInfo(target.countryCode);
        const cbdcMeta = CBDC_STATUS_META[cbdc.status];
        return (
          <div className="mt-2 rounded-xl border border-white/10 bg-[#0A0D12]/65 px-2.5 py-2">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="flex items-center gap-1 text-[11px] font-medium text-[#9AA5B4]">
                <Coins className="h-3 w-3 text-[#4F8FF7]" />
                <span>MNBC (Monnaie numérique)</span>
              </span>
              <div className="flex items-center gap-1">
                <span
                  className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${cbdcMeta.pillClass}`}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: cbdcMeta.dotHex }}
                  />
                  {cbdcMeta.shortLabelFr}
                </span>
                <span className="rounded border border-white/10 bg-[#11161F] px-1.5 py-0.5 font-mono text-[10px] text-[#9AA5B4]">
                  {cbdc.targetBadge}
                </span>
              </div>
            </div>
            <p className="mt-1 text-[11px] leading-snug text-[#9AA5B4]">
              <strong className="font-medium text-[#F3EFE6]/90">{cbdc.projectNameFr}</strong> ·{' '}
              {cbdc.timelineFr}.
            </p>
          </div>
        );
      })()}

      {/* International Banking & Payment Networks Strip (SWIFT / SEPA / BRICS+ / CIPS / SPFS / mBridge) */}
      {(() => {
        const net = getCountryBankingNetworks(target.countryCode);
        const swiftClass =
          net.swift === 'active'
            ? 'border-[#2EC486]/40 bg-[#2EC486]/12 text-[#7CE5B5]'
            : net.swift === 'restricted'
              ? 'border-[#F59E0B]/45 bg-[#F59E0B]/14 text-[#F7B955]'
              : 'border-[#E5534B]/50 bg-[#E5534B]/16 text-[#F27972]';
        return (
          <div className="mt-2 rounded-xl border border-white/10 bg-[#0A0D12]/65 px-2.5 py-2">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="flex items-center gap-1 text-[11px] font-medium text-[#9AA5B4]">
                <Network className="h-3 w-3 text-[#D4AF5F]" />
                <span>Réseaux bancaires · {target.countryNameFr}</span>
                <button
                  type="button"
                  onClick={() => setNetworkHelpOpen((prev) => !prev)}
                  data-tooltip="Comprendre SWIFT, BRICS+, CIPS, SPFS, SEPA et mBridge"
                  aria-label="Explication des réseaux bancaires internationaux"
                  className="ml-0.5 inline-flex cursor-pointer items-center text-[#9AA5B4] hover:text-[#D4AF5F]"
                >
                  <HelpCircle className="h-3 w-3" />
                </button>
              </span>
              <span
                className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${swiftClass}`}
              >
                {net.swiftLabelFr}
              </span>
            </div>

            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              {net.sepa && (
                <span className="rounded border border-[#4F8FF7]/40 bg-[#4F8FF7]/14 px-1.5 py-px font-mono text-[10px] font-semibold text-[#8AB8FF]">
                  SEPA
                </span>
              )}
              {net.brics !== 'none' && (
                <span className="rounded border border-[#D4AF5F]/50 bg-[#D4AF5F]/16 px-1.5 py-px font-mono text-[10px] font-semibold text-[#D4AF5F]">
                  {net.bricsLabelFr}
                </span>
              )}
              {net.cips !== 'none' && (
                <span
                  className={`rounded border px-1.5 py-px font-mono text-[10px] font-semibold ${
                    net.cips === 'direct'
                      ? 'border-[#38BDF8]/45 bg-[#38BDF8]/14 text-[#38BDF8]'
                      : 'border-white/15 bg-white/[0.05] text-[#9AA5B4]'
                  }`}
                >
                  {net.cipsLabelFr}
                </span>
              )}
              {net.spfs && (
                <span className="rounded border border-[#E5534B]/40 bg-[#E5534B]/12 px-1.5 py-px font-mono text-[10px] font-semibold text-[#F27972]">
                  SPFS
                </span>
              )}
              {net.mbridge && (
                <span className="rounded border border-[#A855F7]/45 bg-[#A855F7]/14 px-1.5 py-px font-mono text-[10px] font-semibold text-[#D8B4FE]">
                  mBridge
                </span>
              )}
              {net.regionalRail && (
                <span className="rounded border border-white/15 bg-[#11161F] px-1.5 py-px font-mono text-[10px] text-[#9AA5B4]">
                  {net.regionalRail}
                </span>
              )}
            </div>

            <p className="mt-1 text-[11px] leading-snug text-[#9AA5B4]">{net.summaryFr}</p>

            {networkHelpOpen && (
              <p className="mt-1.5 rounded-lg border border-[#D4AF5F]/20 bg-[#11161F]/80 p-2 text-[10px] leading-snug text-[#9AA5B4]">
                <strong className="text-[#F3EFE6]">SWIFT</strong> : virements internationaux
                mondiaux · <strong className="text-[#F3EFE6]">SEPA</strong> : zone euro/Europe (41
                pays) · <strong className="text-[#F3EFE6]">BRICS+</strong> : membres &amp;
                partenaires BRICS Pay · <strong className="text-[#F3EFE6]">CIPS</strong> : réseau
                chinois en yuan (RMB) · <strong className="text-[#F3EFE6]">SPFS</strong> : réseau
                bancaire russe · <strong className="text-[#F3EFE6]">mBridge</strong> : pont
                multi-MNBC.
              </p>
            )}
          </div>
        );
      })()}

      {/* CRS & FATCA Tax Transparency Strip */}
      {(() => {
        const tax = getCountryTaxTransparency(target.countryCode);
        const crsBadgeClass =
          tax.crs === 'active'
            ? 'border-[#4F8FF7]/40 bg-[#4F8FF7]/14 text-[#8AB8FF]'
            : tax.crs === 'committed'
              ? 'border-[#F59E0B]/40 bg-[#F59E0B]/14 text-[#F7B955]'
              : 'border-[#2EC486]/40 bg-[#2EC486]/12 text-[#7CE5B5]';
        const fatcaBadgeClass =
          tax.fatca === 'none'
            ? 'border-white/15 bg-white/[0.05] text-[#9AA5B4]'
            : 'border-[#D4AF5F]/40 bg-[#D4AF5F]/14 text-[#E8C97A]';
        return (
          <div className="mt-2 rounded-xl border border-white/10 bg-[#0A0D12]/65 px-2.5 py-2">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="flex items-center gap-1 text-[11px] font-medium text-[#9AA5B4]">
                <Shield className="h-3 w-3 text-[#4F8FF7]" />
                <span>Échange bancaire · {target.countryNameFr}</span>
              </span>
              <div className="flex items-center gap-1">
                <span
                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${crsBadgeClass}`}
                >
                  {getCrsShortBadge(tax.crs, target.countryCode)}
                </span>
                <span
                  className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${fatcaBadgeClass}`}
                >
                  {getFatcaShortBadge(tax.fatca)}
                </span>
              </div>
            </div>
            <p className="mt-1 text-[11px] leading-snug text-[#9AA5B4]">
              {tax.crsNoteFr} · {tax.fatcaNoteFr}.
            </p>
          </div>
        );
      })()}

      {/* Historical OECD PPA Trajectory */}
      <div className="mt-2.5 rounded-xl border border-white/10 bg-[#0A0D12]/60 p-2.5">
        <div className="flex items-center justify-between text-[11px] text-[#9AA5B4]">
          <span>
            Trajectoire du pouvoir de vie ({target.dataSource === 'oecd' ? 'OCDE' : 'Banque Mondiale'}{' '}
            2021 → Live)
          </span>
          <a
            href={
              target.dataSource === 'oecd'
                ? 'https://www.oecd.org/fr/data.html'
                : 'https://data.worldbank.org/indicator/PA.NUS.PRVT.PP'
            }
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-[#D4AF5F] hover:underline"
          >
            {target.dataSource === 'oecd' ? 'Source OCDE' : 'Source Banque Mondiale'}
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
        <svg
          viewBox={`0 0 ${svgChart.width} ${svgChart.height}`}
          className="mt-1 h-14 w-full overflow-visible"
          role="img"
          aria-label={`Évolution du pouvoir de vie ${refRecord.currencyCode} vers ${target.currencyCode}`}
        >
          <defs>
            <linearGradient id="vitruveChartGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={mood.accentHex} stopOpacity="0.28" />
              <stop offset="100%" stopColor={mood.accentHex} stopOpacity="0.01" />
            </linearGradient>
          </defs>
          {/* Parity zero line */}
          <line
            x1="10"
            x2={svgChart.width - 10}
            y1={svgChart.zeroY}
            y2={svgChart.zeroY}
            stroke="#9AA5B4"
            strokeDasharray="3 3"
            strokeOpacity="0.35"
            strokeWidth="1"
          />
          {svgChart.areaD && <path d={svgChart.areaD} fill="url(#vitruveChartGrad)" />}
          <path
            d={svgChart.pathD}
            fill="none"
            stroke={mood.accentHex}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {svgChart.coords.map((pt) => (
            <g key={pt.label}>
              <circle
                cx={pt.x}
                cy={pt.y}
                r={pt.label === 'Live' ? 3.8 : 2.6}
                fill={pt.label === 'Live' ? '#F3EFE6' : mood.accentHex}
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
