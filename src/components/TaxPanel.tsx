import { useMemo, useState } from 'react';
import { Globe, HelpCircle, Landmark, Scale, Search, Shield, X } from 'lucide-react';
import type {
  CatalogScope,
  CurrencyPpaRecord,
  TaxSystemType,
} from '../types/ppa';
import type { LiveTaxCbdcDataset } from '../services/taxRatesService';
import {
  FOREIGN_INCOME_BADGE_CLASS,
  TAX_SYSTEM_META,
  getCountryTaxInfo,
} from '../data/globalTaxData';
import { getCountryTaxTransparency, getCrsShortBadge } from '../data/taxTransparency';
import { getDisplayCode, matchesCountryQuery } from '../utils/ppaCalculations';

type TaxFilter = 'all' | 'zero' | 'foreign_free' | 'territorial' | 'remittance' | 'worldwide' | 'non_crs';

interface TaxPanelProps {
  records: CurrencyPpaRecord[];
  catalogScope: CatalogScope;
  liveTaxDataset?: LiveTaxCbdcDataset;
  selectedCountryCode: string | null;
  onSelectCountry: (countryCode: string) => void;
}

const FILTER_CHIPS: Array<{ id: TaxFilter; label: string }> = [
  { id: 'all', label: 'Tous' },
  { id: 'foreign_free', label: 'Revenus étrangers 0 %' },
  { id: 'zero', label: '0 % IR total' },
  { id: 'territorial', label: 'Territorial' },
  { id: 'remittance', label: 'Remittance / Expat' },
  { id: 'worldwide', label: 'Mondial' },
  { id: 'non_crs', label: 'Hors CRS' },
];

export function TaxPanel({
  records,
  catalogScope,
  liveTaxDataset,
  selectedCountryCode,
  onSelectCountry,
}: TaxPanelProps) {
  const [filter, setFilter] = useState<TaxFilter>('all');
  const [search, setSearch] = useState('');
  const [helpOpen, setHelpOpen] = useState(false);

  const enriched = useMemo(() => {
    return records
      .map((rec) => {
        const tax =
          liveTaxDataset?.taxByCountry[rec.countryCode] ?? getCountryTaxInfo(rec.countryCode);
        if (!tax) return null;
        return {
          record: rec,
          tax,
          crs: getCountryTaxTransparency(rec.countryCode),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [records, liveTaxDataset?.taxByCountry]);

  const counts = useMemo(() => {
    const c: Record<TaxSystemType, number> = {
      zero: 0,
      territorial: 0,
      remittance: 0,
      worldwide: 0,
      citizenship: 0,
    };
    for (const item of enriched) {
      c[item.tax.system] += 1;
    }
    return c;
  }, [enriched]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
    return enriched
      .filter(({ record, tax, crs }) => {
        if (filter === 'zero' && tax.system !== 'zero') return false;
        if (filter === 'territorial' && tax.system !== 'territorial') return false;
        if (filter === 'remittance' && tax.system !== 'remittance') return false;
        if (filter === 'worldwide' && tax.system !== 'worldwide' && tax.system !== 'citizenship') {
          return false;
        }
        if (filter === 'foreign_free' && tax.foreignIncome !== 'exempt') return false;
        if (filter === 'non_crs' && crs.crs === 'active') return false;

        if (!q) return true;
        if (matchesCountryQuery(record, search)) return true;
        const hay = `${tax.foreignIncomeLabelFr} ${tax.expatNoteFr} ${tax.capitalGainsFr} ${tax.residencyRuleFr} ${TAX_SYSTEM_META[tax.system].labelFr}`
          .toLowerCase()
          .normalize('NFD')
          .replace(/\p{Diacritic}/gu, '');
        return hay.includes(q);
      })
      .sort((a, b) => {
        const ord =
          TAX_SYSTEM_META[a.tax.system].sortOrder - TAX_SYSTEM_META[b.tax.system].sortOrder;
        if (ord !== 0) return ord;
        if (a.tax.pitTopPct !== b.tax.pitTopPct) return a.tax.pitTopPct - b.tax.pitTopPct;
        return a.record.countryNameFr.localeCompare(b.record.countryNameFr, 'fr');
      });
  }, [enriched, filter, search]);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Header */}
      <div className="border-b border-white/10 px-4 py-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Scale className="h-4 w-4 text-[#D4AF5F]" />
            <h2 className="font-[family-name:var(--font-display)] text-xl font-semibold text-[#F3EFE6]">
              Fiscalité mondiale &amp; Expat
            </h2>
            <button
              type="button"
              onClick={() => setHelpOpen((prev) => !prev)}
              aria-expanded={helpOpen}
              data-tooltip="Comprendre les régimes fiscaux pour expatriés"
              className="inline-flex h-5 w-5 cursor-pointer items-center justify-center rounded-full text-[#9AA5B4] hover:text-[#D4AF5F]"
            >
              <HelpCircle className="h-3.5 w-3.5" />
            </button>
          </div>
          <span className="font-mono text-[11px] tabular-nums text-[#9AA5B4]">
            {filtered.length} pays
          </span>
        </div>

        <div className="mt-0.5 flex flex-wrap items-center justify-between gap-1.5">
          <p className="text-xs text-[#9AA5B4]">
            Impôt local (IR, IS, TVA) &amp; <strong className="text-[#F3EFE6]">revenus internationaux</strong>.
          </p>
          {(liveTaxDataset?.taxFoundationLive || liveTaxDataset?.oecdPitLive) && (
            <span className="inline-flex items-center gap-1 rounded border border-[#2EC486]/35 bg-[#2EC486]/10 px-1.5 py-px font-mono text-[9.5px] font-medium text-[#2EC486]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#2EC486]" />
              {liveTaxDataset.oecdPitLive && liveTaxDataset.taxFoundationLive
                ? `OCDE + TF Live · ${liveTaxDataset.taxFoundationYear}`
                : liveTaxDataset.taxFoundationLive
                  ? `Tax Foundation Live · ${liveTaxDataset.taxFoundationYear}`
                  : `OCDE PIT Live · ${liveTaxDataset.oecdPitYear}`}
            </span>
          )}
        </div>

        {helpOpen && (
          <div className="mt-2 space-y-1.5 rounded-xl border border-[#D4AF5F]/30 bg-[#0A0D12]/80 p-2.5 text-[11px] leading-relaxed text-[#9AA5B4]">
            <p>
              <strong className="text-[#2EC486]">0 % IR</strong> : aucun impôt sur le revenu des
              particuliers (local ou étranger — ex. Dubaï/EAU, Bahamas, Qatar).
            </p>
            <p>
              <strong className="text-[#5EEAD4]">Territorial</strong> : vous ne payez d&apos;impôt que
              sur ce qui est gagné dans le pays ; vos{' '}
              <strong className="text-[#F3EFE6]">revenus étrangers sont à 0 %</strong> (ex. Panama,
              Paraguay, Singapour, Hong Kong, Costa Rica, Géorgie).
            </p>
            <p>
              <strong className="text-[#E8C97A]">Remittance / Expat</strong> : revenus étrangers
              exonérés s&apos;ils ne sont pas rapatriés (Thaïlande, Malte, Irlande, Japon 5 ans) ou
              régime spécial (Chypre Non-Dom, UK FIG 4 ans, Grèce 7 %).
            </p>
            <p>
              <strong className="text-[#F27972]">Mondial</strong> : dès que vous êtes résident fiscal
              (souvent ≥183 j/an), vos revenus locaux ET internationaux sont taxés.
            </p>
            <p className="text-[10px] opacity-80">
              Repères PwC / OCDE / Tax Foundation (2026) à titre informatif — toujours vérifier les
              conventions fiscales bilatérales avec un fiscaliste.
            </p>
          </div>
        )}

        {/* 4 Summary KPI cards */}
        <div className="mt-2.5 grid grid-cols-4 gap-1.5">
          {(
            [
              { id: 'zero' as TaxFilter, label: '0 % IR', count: counts.zero, colorClass: 'text-[#2EC486]' },
              { id: 'territorial' as TaxFilter, label: 'Territorial', count: counts.territorial, colorClass: 'text-[#5EEAD4]' },
              { id: 'remittance' as TaxFilter, label: 'Remit./Expat', count: counts.remittance, colorClass: 'text-[#E8C97A]' },
              {
                id: 'worldwide' as TaxFilter,
                label: 'Mondial',
                count: counts.worldwide + counts.citizenship,
                colorClass: 'text-[#F27972]',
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
                <div className={`mt-0.5 font-mono text-base font-bold tabular-nums ${tile.colorClass}`}>
                  {tile.count}
                </div>
              </button>
            );
          })}
        </div>

        {/* Filter chips */}
        <div className="mt-2.5 flex flex-wrap gap-1" role="group" aria-label="Filtrer par régime fiscal">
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
            placeholder="Rechercher Panama, Dubaï, Thaïlande, Chypre, Non-Dom…"
            aria-label="Rechercher un pays ou régime fiscal"
            className="w-full rounded-lg border border-white/10 bg-[#0A0D12]/80 py-1.5 pl-8 pr-7 text-xs text-[#F3EFE6] placeholder:text-[#9AA5B4]/80 focus:border-[#D4AF5F]/55 focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Effacer la recherche fiscale"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer rounded p-1 text-[#9AA5B4] hover:text-[#F3EFE6]"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Country Tax Cards */}
      <div className="max-h-[62vh] min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-2.5 lg:max-h-none">
        {filtered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/15 bg-[#0A0D12]/60 p-6 text-center text-xs text-[#9AA5B4]">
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
          filtered.map(({ record, tax, crs }) => {
            const meta = TAX_SYSTEM_META[tax.system];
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
                {/* Row 1: Country + System Badge */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="rounded bg-[#11161F] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#D4AF5F]">
                      {getDisplayCode(record, catalogScope)}
                    </span>
                    <span className="truncate text-sm font-semibold text-[#F3EFE6]">
                      {record.countryNameFr}
                    </span>
                  </div>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${meta.pillClass}`}
                  >
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: meta.dotHex }}
                    />
                    {meta.shortLabelFr}
                  </span>
                </div>

                {/* Row 2: Direct answers to the 2 expat questions */}
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  <div className="rounded-lg border border-white/10 bg-[#11161F]/70 px-2 py-1.5">
                    <div className="flex items-center gap-1 text-[9.5px] text-[#9AA5B4]">
                      <Landmark className="h-2.5 w-2.5 text-[#D4AF5F]" />
                      <span>Impôt local (IR max)</span>
                    </div>
                    <div className="mt-0.5 font-mono text-xs font-bold tabular-nums text-[#F3EFE6]">
                      {tax.pitTopPct === 0 ? '0 % (aucun IR)' : `Jusqu’à ${String(tax.pitTopPct).replace('.', ',')} %`}
                    </div>
                  </div>
                  <div className="rounded-lg border border-white/10 bg-[#11161F]/70 px-2 py-1.5">
                    <div className="flex items-center gap-1 text-[9.5px] text-[#9AA5B4]">
                      <Globe className="h-2.5 w-2.5 text-[#D4AF5F]" />
                      <span>Revenus internationaux</span>
                    </div>
                    <div className="mt-0.5">
                      <span
                        className={`inline-block rounded border px-1.5 py-px font-mono text-[10px] font-semibold ${FOREIGN_INCOME_BADGE_CLASS[tax.foreignIncome]}`}
                      >
                        {tax.foreignIncomeLabelFr}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Row 3: IS / TVA / Plus-values / Seuil résidence */}
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] text-[#9AA5B4]">
                  <span>
                    IS <strong className="text-[#F3EFE6]">{String(tax.citPct).replace('.', ',')}%</strong>
                  </span>
                  <span>
                    TVA <strong className="text-[#F3EFE6]">{String(tax.vatPct).replace('.', ',')}%</strong>
                  </span>
                  <span>
                    PV <strong className="text-[#F3EFE6]">{tax.capitalGainsFr}</strong>
                  </span>
                </div>

                {/* Row 4: Expat Note */}
                <p className="mt-1.5 text-[11px] leading-snug text-[#9AA5B4]">
                  {tax.expatNoteFr}
                </p>

                {/* Footer: Residency threshold + CRS badge */}
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-1.5 text-[10px] text-[#9AA5B4]/85">
                  <span>Résidence fiscale : {tax.residencyRuleFr}</span>
                  <span className="inline-flex items-center gap-1 font-mono text-[#F3EFE6]/80">
                    <Shield className="h-2.5 w-2.5 text-[#4F8FF7]" />
                    {getCrsShortBadge(crs.crs, record.countryCode)}
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Permanent Legal Disclaimer Footer */}
      <div className="border-t border-white/10 bg-[#0A0D12]/60 px-3 py-1.5 text-[10px] leading-snug text-[#9AA5B4]">
        Repères fiscaux PwC / OCDE / Tax Foundation (2026) à titre informatif — vérifiez toujours
        les conventions bilatérales avec un fiscaliste.
      </div>
    </div>
  );
}
