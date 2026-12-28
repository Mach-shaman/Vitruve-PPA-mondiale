import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  Briefcase,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Globe,
  HelpCircle,
  Plane,
  Scale,
  Search,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import type {
  CatalogScope,
  CurrencyPpaRecord,
  LongStayVisaCategory,
} from '../types/ppa';
import type { LiveTaxCbdcDataset } from '../services/taxRatesService';
import {
  SHORT_STAY_META,
  getShortStayVisaRule,
} from '../data/passportMatrix';
import {
  VISA_CATEGORY_META,
  getCountryVisaProfile,
  isCountryVisaCurated,
} from '../data/visaData';
import { TAX_SYSTEM_META, getCountryTaxInfo } from '../data/globalTaxData';
import { getDisplayCode, matchesCountryQuery } from '../utils/ppaCalculations';

type VisaFilter =
  | 'all'
  | 'digital_nomad'
  | 'retiree_passive'
  | 'golden_investor'
  | 'work_biz'
  | 'whv'
  | 'visa_free'
  | 'evisa_voa';

type VisaSort = 'programs_desc' | 'ppa_desc' | 'threshold_asc' | 'alpha';

interface VisasPanelProps {
  records: CurrencyPpaRecord[];
  allRecords: CurrencyPpaRecord[];
  refRecord: CurrencyPpaRecord;
  catalogScope: CatalogScope;
  liveTaxDataset?: LiveTaxCbdcDataset;
  selectedCountryCode: string | null;
  onSelectCountry: (countryCode: string) => void;
}

const FILTER_CHIPS: Array<{ id: VisaFilter; label: string }> = [
  { id: 'all', label: 'Tous' },
  { id: 'digital_nomad', label: 'Digital Nomad' },
  { id: 'retiree_passive', label: 'Rentier / Retraite' },
  { id: 'golden_investor', label: 'Golden / CBI' },
  { id: 'work_biz', label: 'Travail / Entreprise' },
  { id: 'whv', label: 'PVT (WHV)' },
  { id: 'visa_free', label: 'Sans visa' },
  { id: 'evisa_voa', label: 'e-Visa / Arrivée' },
];

const SORT_LABELS: Record<VisaSort, string> = {
  programs_desc: 'Programmes',
  ppa_desc: 'Gain PPA max',
  threshold_asc: 'Seuil min',
  alpha: 'A → Z',
};

const SORT_CYCLE: VisaSort[] = ['programs_desc', 'ppa_desc', 'threshold_asc', 'alpha'];

function formatSignedPct(val: number): string {
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(1).replace('.', ',')}%`;
}

function isSafeHttpsUrl(url?: string): url is string {
  return typeof url === 'string' && url.startsWith('https://');
}

export function VisasPanel({
  records,
  allRecords,
  refRecord,
  catalogScope,
  liveTaxDataset,
  selectedCountryCode,
  onSelectCountry,
}: VisasPanelProps) {
  const [filter, setFilter] = useState<VisaFilter>('all');
  const [foreignTaxFreeOnly, setForeignTaxFreeOnly] = useState(false);
  const [sort, setSort] = useState<VisaSort>('programs_desc');
  const [search, setSearch] = useState('');
  const [helpOpen, setHelpOpen] = useState(false);
  const [customPassportCode, setCustomPassportCode] = useState<string | null>(null);
  const [expandedCode, setExpandedCode] = useState<string | null>(selectedCountryCode);

  const passportCode = customPassportCode ?? refRecord.countryCode;

  // Keep expanded card synchronized when user clicks a country from globe or detail drawer
  useEffect(() => {
    if (selectedCountryCode) {
      setExpandedCode(selectedCountryCode);
    }
  }, [selectedCountryCode]);

  const passportOptions = useMemo(() => {
    return [...allRecords].sort((a, b) =>
      a.countryNameFr.localeCompare(b.countryNameFr, 'fr')
    );
  }, [allRecords]);

  const activePassportRecord = useMemo(() => {
    return (
      allRecords.find((r) => r.countryCode === passportCode) ?? refRecord
    );
  }, [allRecords, passportCode, refRecord]);

  const enriched = useMemo(() => {
    return records.map((rec) => {
      const profile = getCountryVisaProfile(rec.countryCode, rec.countryNameFr);
      const shortStay = getShortStayVisaRule(passportCode, rec.countryCode);
      const tax =
        liveTaxDataset?.taxByCountry[rec.countryCode] ?? getCountryTaxInfo(rec.countryCode);
      const pouvoirDeViePct =
        rec.liveCplUsd > 0 ? (refRecord.liveCplUsd / rec.liveCplUsd - 1) * 100 : 0;

      const monthlyThresholds = profile.programs
        .map((p) => p.minMonthlyEur)
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
      const minMonthlyEur =
        monthlyThresholds.length > 0 ? Math.min(...monthlyThresholds) : null;

      const curated = isCountryVisaCurated(rec.countryCode);

      const categoryList: LongStayVisaCategory[] = [];
      for (const p of profile.programs) {
        if (!categoryList.includes(p.category)) categoryList.push(p.category);
      }

      return {
        record: rec,
        profile,
        shortStay,
        tax,
        pouvoirDeViePct,
        minMonthlyEur,
        curated,
        categoryList,
      };
    });
  }, [records, passportCode, liveTaxDataset?.taxByCountry, refRecord.liveCplUsd]);

  const counts = useMemo(() => {
    let visaFree = 0;
    let digitalNomad = 0;
    let retiree = 0;
    let golden = 0;
    for (const item of enriched) {
      if (item.shortStay.access === 'visa_free' || item.shortStay.access === 'eta') {
        visaFree += 1;
      }
      if (item.profile.hasDigitalNomad) digitalNomad += 1;
      if (item.profile.hasRetireePassive) retiree += 1;
      if (item.profile.hasGoldenInvestor) golden += 1;
    }
    return { visaFree, digitalNomad, retiree, golden };
  }, [enriched]);

  const filtered = useMemo(() => {
    const q = search
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '');

    return enriched
      .filter((item) => {
        if (foreignTaxFreeOnly && item.tax?.foreignIncome !== 'exempt') {
          return false;
        }
        if (filter === 'digital_nomad' && !item.profile.hasDigitalNomad) return false;
        if (filter === 'retiree_passive' && !item.profile.hasRetireePassive) return false;
        if (filter === 'golden_investor' && !item.profile.hasGoldenInvestor) return false;
        if (filter === 'whv' && !item.profile.hasWhv) return false;
        if (
          filter === 'work_biz' &&
          !item.profile.programs.some(
            (p) =>
              p.category === 'work_skilled' ||
              p.category === 'entrepreneur_freelance'
          )
        ) {
          return false;
        }
        if (
          filter === 'visa_free' &&
          item.shortStay.access !== 'visa_free' &&
          item.shortStay.access !== 'eta'
        ) {
          return false;
        }
        if (
          filter === 'evisa_voa' &&
          item.shortStay.access !== 'e_visa' &&
          item.shortStay.access !== 'voa'
        ) {
          return false;
        }

        if (!q) return true;
        if (matchesCountryQuery(item.record, search)) return true;

        const progText = item.profile.programs
          .map(
            (p) =>
              `${p.nameFr} ${p.officialCode ?? ''} ${p.thresholdFr} ${p.noteFr} ${VISA_CATEGORY_META[p.category].labelFr}`
          )
          .join(' ');
        const hay = `${item.profile.summaryFr} ${item.shortStay.labelFr} ${progText}`
          .toLowerCase()
          .normalize('NFD')
          .replace(/\p{Diacritic}/gu, '');
        return hay.includes(q);
      })
      .sort((a, b) => {
        if (sort === 'alpha') {
          return a.record.countryNameFr.localeCompare(b.record.countryNameFr, 'fr');
        }
        if (sort === 'ppa_desc') {
          return b.pouvoirDeViePct - a.pouvoirDeViePct;
        }
        if (sort === 'threshold_asc') {
          const av = a.minMonthlyEur ?? 999999;
          const bv = b.minMonthlyEur ?? 999999;
          if (av !== bv) return av - bv;
          return b.pouvoirDeViePct - a.pouvoirDeViePct;
        }
        // programs_desc: curated rich hubs first, then special expat visas count, then PPA gain
        if (a.curated !== b.curated) return a.curated ? -1 : 1;
        const scoreA =
          (a.profile.hasDigitalNomad ? 3 : 0) +
          (a.profile.hasRetireePassive ? 2 : 0) +
          (a.profile.hasGoldenInvestor ? 2 : 0) +
          (a.profile.hasWhv ? 1 : 0) +
          a.profile.programs.length;
        const scoreB =
          (b.profile.hasDigitalNomad ? 3 : 0) +
          (b.profile.hasRetireePassive ? 2 : 0) +
          (b.profile.hasGoldenInvestor ? 2 : 0) +
          (b.profile.hasWhv ? 1 : 0) +
          b.profile.programs.length;
        if (scoreA !== scoreB) return scoreB - scoreA;
        return a.record.countryNameFr.localeCompare(b.record.countryNameFr, 'fr');
      });
  }, [enriched, filter, foreignTaxFreeOnly, search, sort]);

  const cycleSort = () => {
    const idx = SORT_CYCLE.indexOf(sort);
    setSort(SORT_CYCLE[(idx + 1) % SORT_CYCLE.length]);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Header */}
      <div className="border-b border-white/10 px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Plane className="h-4 w-4 text-[#D4AF5F]" />
            <h2 className="font-[family-name:var(--font-display)] text-xl font-semibold text-[#F3EFE6]">
              Visas &amp; Résidence
            </h2>
            <button
              type="button"
              onClick={() => setHelpOpen((prev) => !prev)}
              aria-expanded={helpOpen}
              data-tooltip="Comprendre les catégories de visas (court séjour & expatriation)"
              className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-[#9AA5B4] hover:text-[#D4AF5F]"
            >
              <HelpCircle className="h-3.5 w-3.5" />
            </button>
          </div>
          <span className="font-mono text-[11px] tabular-nums text-[#9AA5B4]">
            {filtered.length} pays
          </span>
        </div>

        {/* Active Passport Selector Row */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-white/10 bg-[#0A0D12]/70 px-2.5 py-1.5">
          <label
            htmlFor="vitruve-passport-select"
            className="flex items-center gap-1 text-[10.5px] font-medium text-[#9AA5B4]"
          >
            <Globe className="h-3 w-3 text-[#D4AF5F]" />
            <span>Passeport :</span>
          </label>
          <div className="flex min-w-0 flex-1 items-center justify-end gap-1.5">
            <select
              id="vitruve-passport-select"
              value={passportCode}
              onChange={(e) =>
                setCustomPassportCode(
                  e.target.value === refRecord.countryCode ? null : e.target.value
                )
              }
              aria-label="Sélectionner le passeport pour le calcul court séjour"
              className="max-w-[195px] cursor-pointer truncate rounded border border-white/10 bg-[#11161F] px-2 py-0.5 text-[11px] font-medium text-[#F3EFE6] focus:border-[#D4AF5F]/60 focus:outline-none"
            >
              {passportOptions.map((opt) => (
                <option key={opt.countryCode} value={opt.countryCode}>
                  {opt.countryNameFr} ({opt.alpha2})
                </option>
              ))}
            </select>
            {customPassportCode && customPassportCode !== refRecord.countryCode && (
              <button
                type="button"
                onClick={() => setCustomPassportCode(null)}
                data-tooltip={`Resynchroniser avec votre pays de référence (${refRecord.countryNameFr})`}
                className="pressable cursor-pointer rounded border border-[#D4AF5F]/40 bg-[#D4AF5F]/12 px-1.5 py-0.5 text-[10px] font-medium text-[#D4AF5F] hover:bg-[#D4AF5F]/20"
              >
                Réf.
              </button>
            )}
          </div>
        </div>

        {helpOpen && (
          <div className="mt-2 space-y-1.5 rounded-xl border border-[#D4AF5F]/30 bg-[#0A0D12]/80 p-2.5 text-[11px] leading-relaxed text-[#9AA5B4]">
            <p>
              <strong className="text-[#2EC486]">Court séjour (matrice 200 × 200)</strong> : indique
              si votre passeport ({activePassportRecord.countryNameFr}) entre sans visa (durée exacte
              en jours), avec <span className="text-[#5EEAD4]">ETA/ESTA</span>,{' '}
              <span className="text-[#8AB8FF]">Visa à l’arrivée</span>,{' '}
              <span className="text-[#E8C97A]">e-Visa</span> ou visa ambassade.
            </p>
            <p>
              <strong className="text-[#F3EFE6]">Long séjour &amp; expatriation</strong> : cliquez
              sur un pays pour afficher tous ses visas disponibles (Digital Nomad, Rentier/Retraite,
              Golden Visa/CBI, Entrepreneur, Travail qualifié, PVT), seuils 2025–2026 et lien officiel.
            </p>
            <p className="text-[10px] opacity-85">
              Astuce : activez <strong className="text-[#2EC486]">0 % étranger</strong> pour croiser
              instantanément visas longue durée + fiscalité expatrié exonérée + gain de pouvoir d’achat.
            </p>
          </div>
        )}

        {/* 4 Summary KPI tiles */}
        <div className="mt-2.5 grid grid-cols-4 gap-1.5">
          {(
            [
              {
                id: 'visa_free' as VisaFilter,
                label: 'Sans visa',
                count: counts.visaFree,
                colorClass: 'text-[#2EC486]',
              },
              {
                id: 'digital_nomad' as VisaFilter,
                label: 'Nomad',
                count: counts.digitalNomad,
                colorClass: 'text-[#5EEAD4]',
              },
              {
                id: 'retiree_passive' as VisaFilter,
                label: 'Rentier',
                count: counts.retiree,
                colorClass: 'text-[#8AB8FF]',
              },
              {
                id: 'golden_investor' as VisaFilter,
                label: 'Golden/CBI',
                count: counts.golden,
                colorClass: 'text-[#E8C97A]',
              },
            ] as const
          ).map((tile) => {
            const active = filter === tile.id;
            return (
              <button
                key={tile.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter((prev) => (prev === tile.id ? 'all' : tile.id))}
                className={`pressable cursor-pointer rounded-xl border px-2 py-1.5 text-left transition-colors ${
                  active
                    ? 'border-[#D4AF5F]/55 bg-[#D4AF5F]/15'
                    : 'border-white/10 bg-[#0A0D12]/70 hover:border-white/20'
                }`}
              >
                <div className="truncate text-[10px] text-[#9AA5B4]">{tile.label}</div>
                <div
                  className={`mt-0.5 font-mono text-base font-bold tabular-nums ${tile.colorClass}`}
                >
                  {tile.count}
                </div>
              </button>
            );
          })}
        </div>

        {/* Filter chips */}
        <div className="mt-2.5 flex flex-wrap gap-1" role="group" aria-label="Filtrer par type de visa">
          {FILTER_CHIPS.map((chip) => {
            const active = filter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(chip.id)}
                className={`pressable cursor-pointer rounded-lg border px-2 py-1 text-[10.5px] font-medium transition-colors ${
                  active
                    ? 'border-[#D4AF5F]/55 bg-[#D4AF5F]/18 text-[#D4AF5F]'
                    : 'border-white/10 bg-[#0A0D12]/60 text-[#9AA5B4] hover:text-[#F3EFE6]'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        {/* Cross-filter (Tax 0% foreign income) + Sort + Search */}
        <div className="mt-2 flex items-center gap-1.5">
          <button
            type="button"
            aria-pressed={foreignTaxFreeOnly}
            onClick={() => setForeignTaxFreeOnly((prev) => !prev)}
            data-tooltip="Ne garder que les pays où les revenus étrangers sont exonérés (0 % IR ou territorial)"
            className={`pressable inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border px-2 py-1 text-[10.5px] font-medium transition-colors ${
              foreignTaxFreeOnly
                ? 'border-[#2EC486]/55 bg-[#2EC486]/15 text-[#2EC486]'
                : 'border-white/10 bg-[#0A0D12]/65 text-[#9AA5B4] hover:text-[#F3EFE6]'
            }`}
          >
            <Scale className="h-3 w-3" />
            <span>0 % étranger</span>
          </button>

          <button
            type="button"
            onClick={cycleSort}
            data-tooltip="Changer l’ordre de tri (Programmes, Gain PPA, Seuil de revenu, A → Z)"
            className="pressable inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-white/10 bg-[#0A0D12]/65 px-2 py-1 text-[10.5px] font-medium text-[#9AA5B4] hover:border-[#D4AF5F]/40 hover:text-[#F3EFE6]"
          >
            <ArrowDownUp className="h-3 w-3 text-[#D4AF5F]" />
            <span>{SORT_LABELS[sort]}</span>
          </button>

          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9AA5B4]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Pays, DTV, D7, Golden, PVT…"
              aria-label="Rechercher un pays ou un programme de visa"
              className="w-full rounded-lg border border-white/10 bg-[#0A0D12]/80 py-1 pl-7 pr-6 text-xs text-[#F3EFE6] placeholder:text-[#9AA5B4]/80 focus:border-[#D4AF5F]/55 focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Effacer la recherche visas"
                className="absolute right-1 top-1/2 -translate-y-1/2 cursor-pointer rounded p-0.5 text-[#9AA5B4] hover:text-[#F3EFE6]"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Scrollable Country Visa Cards */}
      <div className="max-h-[62vh] min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-2.5 lg:max-h-none">
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/15 bg-[#0A0D12]/60 p-6 text-center text-xs text-[#9AA5B4]">
            <p>Aucun pays ne correspond à cette combinaison de filtres.</p>
            <button
              type="button"
              onClick={() => {
                setFilter('all');
                setForeignTaxFreeOnly(false);
                setSearch('');
              }}
              className="pressable mt-3 cursor-pointer rounded-lg border border-[#D4AF5F]/45 bg-[#D4AF5F]/15 px-3 py-1.5 text-xs font-medium text-[#D4AF5F] hover:bg-[#D4AF5F]/25"
            >
              Réinitialiser les filtres
            </button>
          </div>
        ) : (
          filtered.map(
            ({
              record,
              profile,
              shortStay,
              tax,
              pouvoirDeViePct,
              curated,
              categoryList,
            }) => {
              const ssMeta = SHORT_STAY_META[shortStay.access];
              const isSelected = record.countryCode === selectedCountryCode;
              const isExpanded = expandedCode === record.countryCode;

              return (
                <div
                  key={record.countryCode}
                  className={`rounded-xl border transition-colors ${
                    isSelected
                      ? 'border-[#D4AF5F]/60 bg-[#D4AF5F]/10'
                      : 'border-white/10 bg-[#0A0D12]/65 hover:border-[#D4AF5F]/35'
                  }`}
                >
                  {/* Clickable Card Header */}
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() => {
                      onSelectCountry(record.countryCode);
                      setExpandedCode((prev) =>
                        prev === record.countryCode ? null : record.countryCode
                      );
                    }}
                    className="w-full cursor-pointer p-3 text-left"
                  >
                    {/* Row 1: Country + Short-stay badge */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className="rounded bg-[#11161F] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#D4AF5F]">
                          {getDisplayCode(record, catalogScope)}
                        </span>
                        <span className="truncate text-sm font-semibold text-[#F3EFE6]">
                          {record.countryNameFr}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <span
                          className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${ssMeta.pillClass}`}
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full"
                            style={{ backgroundColor: ssMeta.dotHex }}
                          />
                          {shortStay.shortLabelFr}
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5 text-[#9AA5B4]" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 text-[#9AA5B4]" />
                        )}
                      </div>
                    </div>

                    {/* Row 2: Available Long-stay visa category pills + PPA & Tax mini tags */}
                    <div className="mt-2 flex flex-wrap items-center gap-1">
                      {categoryList.map((cat) => {
                        const cm = VISA_CATEGORY_META[cat];
                        return (
                          <span
                            key={cat}
                            className={`rounded border px-1.5 py-px font-mono text-[9.5px] font-semibold ${cm.pillClass}`}
                          >
                            {cm.shortLabelFr}
                          </span>
                        );
                      })}
                      {!curated && (
                        <span className="rounded border border-white/10 bg-[#11161F]/70 px-1.5 py-px font-mono text-[9.5px] text-[#9AA5B4]">
                          Régime standard
                        </span>
                      )}
                    </div>

                    {/* Row 3: Quick summary + PPA / Tax telemetry */}
                    <p className="mt-1.5 line-clamp-2 text-[11px] leading-snug text-[#9AA5B4]">
                      {profile.summaryFr}
                    </p>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-1.5 font-mono text-[10px] text-[#9AA5B4]">
                      <span className="flex items-center gap-2">
                        <span>
                          PPA{' '}
                          <strong
                            className={
                              pouvoirDeViePct >= 0 ? 'text-[#2EC486]' : 'text-[#F27972]'
                            }
                          >
                            {formatSignedPct(pouvoirDeViePct)}
                          </strong>
                        </span>
                        {tax && (
                          <span>
                            · Fiscalité{' '}
                            <strong className="text-[#F3EFE6]">
                              {TAX_SYSTEM_META[tax.system].shortLabelFr}
                            </strong>
                          </span>
                        )}
                      </span>
                      <span className="text-[#D4AF5F]">
                        {profile.programs.length} visa{profile.programs.length > 1 ? 's' : ''}
                      </span>
                    </div>
                  </button>

                  {/* Expanded Full Visa Breakdown */}
                  {isExpanded && (
                    <div className="space-y-2 border-t border-white/10 bg-[#11161F]/65 px-3 py-2.5">
                      {/* Short-stay & PR overview */}
                      <div className="rounded-lg border border-white/10 bg-[#0A0D12]/70 px-2.5 py-2 text-[10.5px] text-[#9AA5B4]">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span>
                            Passeport{' '}
                            <strong className="text-[#F3EFE6]">
                              {activePassportRecord.countryNameFr}
                            </strong>{' '}
                            → {shortStay.labelFr}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-1 text-[10px] text-[#9AA5B4]/90">
                          <Sparkles className="h-3 w-3 shrink-0 text-[#D4AF5F]" />
                          <span>Résidence permanente : {profile.prYearsFr}</span>
                        </div>
                      </div>

                      {/* All Long-Stay Visa Programs */}
                      <div className="space-y-1.5">
                        {profile.programs.map((prog) => {
                          const catMeta = VISA_CATEGORY_META[prog.category];
                          return (
                            <div
                              key={prog.id}
                              className="rounded-lg border border-white/10 bg-[#0A0D12]/80 p-2.5"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-1.5">
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span
                                      className={`inline-flex items-center gap-1 rounded border px-1.5 py-px font-mono text-[9.5px] font-semibold ${catMeta.pillClass}`}
                                    >
                                      <span
                                        className="h-1.5 w-1.5 rounded-full"
                                        style={{ backgroundColor: catMeta.dotHex }}
                                      />
                                      {catMeta.shortLabelFr}
                                    </span>
                                    {prog.officialCode && (
                                      <span className="rounded border border-white/10 bg-[#11161F] px-1.5 py-px font-mono text-[9.5px] font-semibold text-[#D4AF5F]">
                                        {prog.officialCode}
                                      </span>
                                    )}
                                  </div>
                                  <div className="mt-1 text-xs font-semibold text-[#F3EFE6]">
                                    {prog.nameFr}
                                  </div>
                                </div>
                              </div>

                              <div className="mt-2 space-y-1 text-[10.5px] text-[#9AA5B4]">
                                <div className="flex items-start gap-1.5">
                                  <Clock className="mt-0.5 h-3 w-3 shrink-0 text-[#D4AF5F]" />
                                  <span>
                                    <strong className="text-[#F3EFE6]/90">Durée :</strong>{' '}
                                    {prog.durationFr}
                                  </span>
                                </div>
                                <div className="flex items-start gap-1.5">
                                  <Wallet className="mt-0.5 h-3 w-3 shrink-0 text-[#2EC486]" />
                                  <span>
                                    <strong className="text-[#F3EFE6]/90">Seuil :</strong>{' '}
                                    {prog.thresholdFr}
                                  </span>
                                </div>
                                <div className="flex items-start gap-1.5">
                                  <Briefcase className="mt-0.5 h-3 w-3 shrink-0 text-[#4F8FF7]" />
                                  <span>
                                    <strong className="text-[#F3EFE6]/90">Travail :</strong>{' '}
                                    {prog.workRightsFr}
                                  </span>
                                </div>
                              </div>

                              <p className="mt-1.5 border-t border-white/10 pt-1.5 text-[10.5px] leading-snug text-[#9AA5B4]">
                                <strong className="text-[#F3EFE6]/85">RP :</strong>{' '}
                                {prog.prPathFr}. {prog.noteFr}
                              </p>
                            </div>
                          );
                        })}
                      </div>

                      {/* Official Government Immigration Link */}
                      {isSafeHttpsUrl(profile.officialPortalUrl) && (
                        <div className="flex justify-end pt-0.5">
                          <a
                            href={profile.officialPortalUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-[#D4AF5F]/35 bg-[#D4AF5F]/10 px-2.5 py-1 text-[10.5px] font-medium text-[#D4AF5F] hover:bg-[#D4AF5F]/20"
                          >
                            <span>Portail officiel d’immigration</span>
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            }
          )
        )}
      </div>

      {/* Permanent Legal Disclaimer Footer */}
      <div className="border-t border-white/10 bg-[#0A0D12]/60 px-3 py-1.5 text-[10px] leading-snug text-[#9AA5B4]">
        Données indicatives 2025–2026 (Passport Index, portails officiels) — vérifiez toujours les
        seuils, quotas et pièces exigées auprès du consulat avant toute démarche.
      </div>
    </div>
  );
}
