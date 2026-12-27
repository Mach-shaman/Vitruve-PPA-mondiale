import { useMemo, useState } from 'react';
import { CalendarClock, Coins, HelpCircle, Search, ShieldAlert, X } from 'lucide-react';
import type {
  CatalogScope,
  CbdcStatus,
  CountryCbdcInfo,
  CurrencyPpaRecord,
} from '../types/ppa';
import {
  CBDC_SCOPE_LABEL,
  CBDC_STATUS_META,
  getCountryCbdcInfo,
} from '../data/cbdcData';
import { getDisplayCode, matchesCountryQuery } from '../utils/ppaCalculations';

type CbdcFilter = 'all' | 'launched' | 'pilot' | 'development' | 'cancelled' | 'research' | 'retail' | 'wholesale';

interface CbdcPanelProps {
  records: CurrencyPpaRecord[];
  catalogScope: CatalogScope;
  cbdcByCountry?: Record<string, CountryCbdcInfo>;
  selectedCountryCode: string | null;
  onSelectCountry: (countryCode: string) => void;
}

const FILTER_CHIPS: Array<{ id: CbdcFilter; label: string }> = [
  { id: 'all', label: 'Tous actifs' },
  { id: 'launched', label: 'Lancées' },
  { id: 'pilot', label: 'Pilotes' },
  { id: 'development', label: 'En projet' },
  { id: 'cancelled', label: 'Interdites / Pause' },
  { id: 'research', label: 'Recherche' },
  { id: 'retail', label: 'Grand public' },
  { id: 'wholesale', label: 'Banques (gros)' },
];

export function CbdcPanel({
  records,
  catalogScope,
  cbdcByCountry,
  selectedCountryCode,
  onSelectCountry,
}: CbdcPanelProps) {
  const [filter, setFilter] = useState<CbdcFilter>('all');
  const [search, setSearch] = useState('');
  const [helpOpen, setHelpOpen] = useState(false);

  const enriched = useMemo(() => {
    return records.map((rec) => ({
      record: rec,
      cbdc: cbdcByCountry?.[rec.countryCode] ?? getCountryCbdcInfo(rec.countryCode),
    }));
  }, [records, cbdcByCountry]);

  const counts = useMemo(() => {
    const c: Record<CbdcStatus, number> = {
      launched: 0,
      pilot: 0,
      development: 0,
      research: 0,
      cancelled: 0,
      none: 0,
    };
    for (const item of enriched) {
      c[item.cbdc.status] += 1;
    }
    return c;
  }, [enriched]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
    return enriched
      .filter(({ record, cbdc }) => {
        if (filter === 'all' && !q) {
          // By default show every country with an active/cancelled/researched CBDC status (hide empty 'none' unless searching)
          if (cbdc.status === 'none') return false;
        } else if (filter === 'launched' || filter === 'pilot' || filter === 'development' || filter === 'cancelled' || filter === 'research') {
          if (cbdc.status !== filter) return false;
        } else if (filter === 'retail') {
          if (cbdc.scope !== 'retail' && cbdc.scope !== 'both') return false;
        } else if (filter === 'wholesale') {
          if (cbdc.scope !== 'wholesale' && cbdc.scope !== 'both') return false;
        }

        if (!q) return true;
        if (matchesCountryQuery(record, search)) return true;
        const haystack = `${cbdc.projectNameFr} ${cbdc.centralBankFr} ${cbdc.timelineFr} ${cbdc.targetBadge} ${cbdc.summaryFr}`
          .toLowerCase()
          .normalize('NFD')
          .replace(/\p{Diacritic}/gu, '');
        return haystack.includes(q);
      })
      .sort((a, b) => {
        const orderDiff =
          CBDC_STATUS_META[a.cbdc.status].sortOrder - CBDC_STATUS_META[b.cbdc.status].sortOrder;
        if (orderDiff !== 0) return orderDiff;
        return a.record.countryNameFr.localeCompare(b.record.countryNameFr, 'fr');
      });
  }, [enriched, filter, search]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Header */}
      <div className="border-b border-white/10 px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Coins className="h-4 w-4 text-[#D4AF5F]" />
            <h2 className="font-[family-name:var(--font-display)] text-xl font-semibold text-[#F3EFE6]">
              MNBC · Monnaies numériques
            </h2>
            <button
              type="button"
              onClick={() => setHelpOpen((prev) => !prev)}
              aria-expanded={helpOpen}
              data-tooltip="C'est quoi une MNBC (CBDC) ?"
              className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-[#9AA5B4] hover:text-[#D4AF5F]"
            >
              <HelpCircle className="h-3.5 w-3.5" />
            </button>
          </div>
          <span className="font-mono text-[11px] tabular-nums text-[#9AA5B4]">
            {filtered.length} pays
          </span>
        </div>

        <p className="mt-0.5 text-xs text-[#9AA5B4]">
          Suivi mondial des MNBC (CBDC) : pays lancés, pilotes, dates de sortie prévues et projets
          abandonnés.
        </p>

        {helpOpen && (
          <div className="mt-2 space-y-1.5 rounded-xl border border-[#D4AF5F]/30 bg-[#0A0D12]/80 p-2.5 text-[11px] leading-relaxed text-[#9AA5B4]">
            <p>
              <strong className="text-[#F3EFE6]">MNBC</strong> (Monnaie Numérique de Banque
              Centrale, <em>CBDC</em> en anglais) : version 100 % numérique d&apos;une monnaie
              nationale émise directement par la banque centrale (ex. Euro numérique, e-CNY, Rouble
              numérique).
            </p>
            <p>
              <strong className="text-[#F3EFE6]">Détail vs Gros</strong> : une MNBC{' '}
              <em>de détail</em> cible le grand public (portefeuille citoyen, plafonds, paiements
              programmables possibles) ; une MNBC <em>de gros</em> sert uniquement aux règlements
              entre banques.
            </p>
            <p className="text-[10.5px] opacity-85">
              Sources suivies : Atlantic Council CBDC Tracker, BCE, BRI (mBridge) et banques
              centrales nationales (état fin 2026).
            </p>
          </div>
        )}

        {/* 4 Summary KPI tiles (clickable filters) */}
        <div className="mt-2.5 grid grid-cols-4 gap-1.5">
          {(
            [
              { id: 'launched' as CbdcFilter, label: 'Lancées', count: counts.launched, colorClass: 'text-[#F27972]' },
              { id: 'pilot' as CbdcFilter, label: 'Pilotes', count: counts.pilot, colorClass: 'text-[#F7B955]' },
              { id: 'development' as CbdcFilter, label: 'En projet', count: counts.development, colorClass: 'text-[#8AB8FF]' },
              { id: 'cancelled' as CbdcFilter, label: 'Interdites', count: counts.cancelled, colorClass: 'text-[#2EC486]' },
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
                <div className="text-[10px] text-[#9AA5B4]">{tile.label}</div>
                <div className={`mt-0.5 font-mono text-base font-bold tabular-nums ${tile.colorClass}`}>
                  {tile.count}
                </div>
              </button>
            );
          })}
        </div>

        {/* Filter pills */}
        <div className="mt-2.5 flex flex-wrap gap-1" role="group" aria-label="Filtrer par statut MNBC">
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

        {/* Search input */}
        <div className="relative mt-2.5">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9AA5B4]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher France, Euro, 2029, e-CNY, USA, Drex…"
            aria-label="Rechercher un pays ou projet MNBC"
            className="w-full rounded-lg border border-white/10 bg-[#0A0D12]/80 py-1.5 pl-8 pr-7 text-xs text-[#F3EFE6] placeholder:text-[#9AA5B4]/80 focus:border-[#D4AF5F]/55 focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Effacer la recherche MNBC"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer rounded p-1 text-[#9AA5B4] hover:text-[#F3EFE6]"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Country MNBC Cards */}
      <div className="max-h-[62vh] min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-2.5 lg:max-h-none">
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/15 bg-[#0A0D12]/60 p-6 text-center text-xs text-[#9AA5B4]">
            <ShieldAlert className="mx-auto mb-2 h-5 w-5 text-[#D4AF5F]" />
            <p>Aucun pays trouvé pour ce filtre ou cette recherche.</p>
            <button
              type="button"
              onClick={() => {
                setFilter('all');
                setSearch('');
              }}
              className="pressable mt-3 cursor-pointer rounded-lg border border-[#D4AF5F]/45 bg-[#D4AF5F]/15 px-3 py-1.5 text-xs font-medium text-[#D4AF5F] hover:bg-[#D4AF5F]/25"
            >
              Réinitialiser les filtres
            </button>
          </div>
        ) : (
          filtered.map(({ record, cbdc }) => {
            const meta = CBDC_STATUS_META[cbdc.status];
            const isSelected = record.countryCode === selectedCountryCode;
            return (
              <button
                key={record.countryCode}
                type="button"
                onClick={() => onSelectCountry(record.countryCode)}
                className={`pressable w-full cursor-pointer rounded-xl border p-3 text-left transition-colors ${
                  isSelected
                    ? 'border-[#D4AF5F]/60 bg-[#D4AF5F]/12'
                    : 'border-white/10 bg-[#0A0D12]/65 hover:border-[#D4AF5F]/35 hover:bg-[#11161F]/90'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-[#11161F] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#D4AF5F]">
                        {getDisplayCode(record, catalogScope)}
                      </span>
                      <span className="truncate text-sm font-semibold text-[#F3EFE6]">
                        {record.countryNameFr}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs font-medium text-[#D4AF5F]">
                      {cbdc.projectNameFr}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span
                      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${meta.pillClass}`}
                    >
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{ backgroundColor: meta.dotHex }}
                      />
                      {meta.shortLabelFr}
                    </span>
                    <span className="rounded border border-white/10 bg-[#11161F] px-1.5 py-px font-mono text-[9.5px] text-[#9AA5B4]">
                      {cbdc.targetBadge}
                    </span>
                  </div>
                </div>

                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] text-[#9AA5B4]">
                  <span className="inline-flex items-center gap-1 font-medium text-[#F3EFE6]/90">
                    <CalendarClock className="h-3 w-3 text-[#D4AF5F]" />
                    <span>{cbdc.timelineFr}</span>
                  </span>
                </div>

                <p className="mt-1.5 text-[11px] leading-snug text-[#9AA5B4]">
                  {cbdc.summaryFr}
                </p>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-1.5 text-[10px] text-[#9AA5B4]/85">
                  <span>{cbdc.centralBankFr}</span>
                  {cbdc.scope !== 'none' && (
                    <span className="font-mono text-[#F3EFE6]/80">
                      Type : {CBDC_SCOPE_LABEL[cbdc.scope]}
                    </span>
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
