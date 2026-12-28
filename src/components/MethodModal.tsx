import { useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Activity, Database, ExternalLink, Gauge, Shield, Sparkles, X } from 'lucide-react';
import type { DataSourceMetadata } from '../types/ppa';
import { ALL_ECONOMIC_REGIMES } from '../services/macroRegimeService';
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap';

interface MethodModalProps {
  open: boolean;
  onClose: () => void;
  meta: DataSourceMetadata;
}

export function MethodModal({ open, onClose, meta }: MethodModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocusTrap(open, dialogRef, onClose);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="method-modal-title"
          onClick={onClose}
        >
          <motion.div
            ref={dialogRef}
            tabIndex={-1}
            initial={{ opacity: 0, scale: 0.95, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 8 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#D4AF5F]/30 bg-[#11161F] p-6 shadow-2xl shadow-black/80"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  id="method-modal-title"
                  className="font-[family-name:var(--font-display)] text-3xl font-semibold text-[#F3EFE6]"
                >
                  Méthode PPA &amp; Données OCDE
                </h2>
                <p className="mt-1 text-sm text-[#9AA5B4]">
                  Comment Vitruve calcule le pouvoir de vie réel entre devises en temps réel.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fermer la fenêtre méthode"
                className="pressable flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-[#0A0D12] text-[#9AA5B4] hover:border-[#D4AF5F]/40 hover:text-[#F3EFE6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-4 text-sm leading-relaxed text-[#F3EFE6]/90">
              <div className="rounded-xl border border-[#D4AF5F]/25 bg-[#0A0D12]/70 p-4">
                <div className="font-medium text-[#D4AF5F]">
                  Glossaire rapide (PPA · CPL · IPC)
                </div>
                <div className="mt-1.5 space-y-1 text-xs leading-relaxed text-[#9AA5B4]">
                  <p>
                    <strong className="text-[#F3EFE6]">PPA</strong> (Parité de Pouvoir d&apos;Achat)
                    : compare ce qu&apos;une somme achète réellement dans deux pays différents.
                  </p>
                  <p>
                    <strong className="text-[#F3EFE6]">CPL</strong> (Niveau de Prix Comparé) :
                    coût de la vie sur base 100 (ex. CPL 80 = 20 % moins cher).
                  </p>
                  <p>
                    <strong className="text-[#F3EFE6]">IPC</strong> (Indice des Prix à la
                    Consommation) : taux officiel d&apos;inflation publié par l&apos;INSEE / Banque
                    Mondiale sur un panier de consommation moyen.
                  </p>
                  <p>
                    <strong className="text-[#F3EFE6]">DTS</strong> (Droits de Tirage Spéciaux,
                    code <code className="font-mono text-[#D4AF5F]">XDR</code>) : actif de réserve
                    international du FMI basé sur 5 devises (USD, EUR, CNY, JPY, GBP). Le ratio{' '}
                    <em>Avoirs / Allocation</em> mesure si un État accumule (&gt; 100 %) ou consomme
                    (&lt; 100 %) ses réserves FMI.
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0A0D12]/70 p-4">
                <div className="flex items-center gap-2 font-medium text-[#D4AF5F]">
                  <Database className="h-4 w-4" />
                  <span>Sources officielles en direct</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#9AA5B4]">
                  L&apos;application combine en direct deux sources officielles : l&apos;API publique
                  SDMX de l&apos;<strong className="text-[#F3EFE6]">OCDE</strong> pour les 65 pays
                  membres et partenaires (
                  <code className="font-mono text-[#D4AF5F]">DSD_PPP_M@DF_PP_CPL_M</code> mensuel{' '}
                  {meta.oecdMonthlyPeriod} et{' '}
                  <code className="font-mono text-[#D4AF5F]">DSD_NAMAIN10@DF_TABLE4</code> annuel
                  2021–{meta.oecdAnnualYear}), complétée par l&apos;API{' '}
                  <strong className="text-[#F3EFE6]">Banque Mondiale (programme ICP)</strong> (
                  <code className="font-mono text-[#8AB8FF]">PA.NUS.PRVT.PP</code>, série 2021–
                  {meta.worldBankYear}) pour couvrir 135 pays supplémentaires (Vietnam, Thaïlande,
                  Émirats, Afrique, Amérique latine…) soit{' '}
                  <strong className="text-[#F3EFE6]">{meta.totalCurrencies} pays</strong> croisés avec
                  les taux de change spot du jour (
                  <code className="font-mono text-[#D4AF5F]">open.er-api.com</code>), les{' '}
                  <strong className="text-[#F3EFE6]">matières premières mensuelles du FMI</strong> (
                  <code className="font-mono text-[#2EC486]">PCPS</code>), les{' '}
                  <strong className="text-[#F3EFE6]">régimes macro, DTS &amp; dette publique</strong> (
                  <code className="font-mono text-[#D4AF5F]">OCDE QNA</code>,{' '}
                  <code className="font-mono text-[#8AB8FF]">Eurostat</code>,{' '}
                  <code className="font-mono text-[#2EC486]">FMI WEO / QNEA / FA</code>) ainsi que les
                  cours spot temps réel du Bitcoin et de l&apos;Or (
                  <code className="font-mono text-[#F7931A]">Binance</code>).
                </p>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0A0D12]/70 p-4">
                <div className="flex items-center gap-2 font-medium text-[#2EC486]">
                  <Gauge className="h-4 w-4" />
                  <span>Formule du Pouvoir de Vie (%)</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#9AA5B4]">
                  Pour une devise de référence <code className="font-mono text-[#F3EFE6]">REF</code> et
                  une devise cible <code className="font-mono text-[#F3EFE6]">CIBLE</code>, le gain ou
                  la perte de niveau de vie est calculé par :
                </p>
                <div className="mt-2 rounded-lg bg-[#11161F] px-3 py-2 font-mono text-xs text-[#F3EFE6]">
                  Pouvoir de vie (%) = ((CPL_REF / CPL_CIBLE) − 1) × 100
                </div>
                <p className="mt-2 text-xs text-[#9AA5B4]">
                  Un score de <span className="font-mono text-[#2EC486]">+50%</span> signifie que votre
                  monnaie de référence permet d&apos;acheter 50% de biens et services supplémentaires dans
                  la zone cible à budget identique.
                </p>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0A0D12]/70 p-4">
                <div className="flex items-center gap-2 font-medium text-[#F7B955]">
                  <Activity className="h-4 w-4" />
                  <span>Comprendre les 6 régimes économiques &amp; leur calcul</span>
                </div>
                <div className="mt-2 space-y-2 text-xs leading-relaxed text-[#9AA5B4]">
                  <p>
                    <strong className="text-[#F3EFE6]">Comment l&apos;inflation est calculée</strong>{' '}
                    : les instituts officiels (INSEE, OCDE, FMI, Banque Mondiale) relèvent chaque
                    mois le prix d&apos;un panier moyen de consommation (logement, alimentation,
                    énergie, transports, santé, services) pour construire l&apos;
                    <strong className="text-[#F3EFE6]">IPC</strong>. Le taux affiché compare ce
                    panier au même mois un an plus tôt :
                  </p>
                  <div className="rounded-lg bg-[#11161F] px-3 py-2 font-mono text-[11px] text-[#F3EFE6]">
                    Inflation annuelle (%) = ((IPC_mois / IPC_mois_an_précédent) − 1) × 100
                  </div>
                  <p>
                    <strong className="text-[#F3EFE6]">
                      Comment la croissance et la récession sont calculées
                    </strong>{' '}
                    : on suit le <strong className="text-[#F3EFE6]">PIB réel</strong> (richesse
                    produite en volume, corrigée de l&apos;inflation et des effets saisonniers) sur
                    l&apos;année et <strong className="text-[#F3EFE6]">trimestre par trimestre (T/T)</strong>{' '}
                    via OCDE QNA, Eurostat et FMI QNEA. Une récession est détectée si le PIB annuel
                    est <span className="font-mono text-[#F27972]">&lt; 0 %</span>, si le pays
                    enchaîne <strong className="text-[#F3EFE6]">2 trimestres négatifs de suite</strong>{' '}
                    ou subit un recul cumulé{' '}
                    <span className="font-mono text-[#F27972]">≤ −0,2 %</span> sur 3 trimestres avec
                    un dernier trimestre négatif.
                  </p>
                  <div className="mt-2 space-y-1.5 border-t border-white/10 pt-2">
                    {ALL_ECONOMIC_REGIMES.map((r) => (
                      <div key={r.id} className="rounded-lg bg-[#11161F]/70 px-2.5 py-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="flex items-center gap-1.5 font-medium text-[#F3EFE6]">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: r.dotHex }}
                            />
                            <span>{r.labelFr}</span>
                          </span>
                          <span className="font-mono text-[10px] text-[#D4AF5F]">
                            {r.shortRuleFr}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#9AA5B4]">{r.explanationFr}</p>
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] text-[#9AA5B4]/90">
                    Pour aller plus loin que l&apos;IPC officiel, l&apos;onglet{' '}
                    <strong className="text-[#F3EFE6]">Réalité</strong> calcule aussi une{' '}
                    <strong className="text-[#F3EFE6]">inflation générale</strong> pondérée avec les
                    matières premières du FMI (40 % IPC + 25 % alimentation + 20 % énergie + 15 %
                    métaux).
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0A0D12]/70 p-4">
                <div className="flex items-center gap-2 font-medium text-[#8AB8FF]">
                  <Shield className="h-4 w-4" />
                  <span>Comprendre CRS, FATCA et IGA</span>
                </div>
                <div className="mt-1.5 space-y-1.5 text-xs leading-relaxed text-[#9AA5B4]">
                  <p>
                    <strong className="text-[#F3EFE6]">CRS (OCDE)</strong> : échange automatique
                    d&apos;informations bancaires entre pays participants — les banques transmettent
                    les soldes au fisc du pays de résidence fiscale.
                  </p>
                  <p>
                    <strong className="text-[#F3EFE6]">FATCA &amp; IGA (États-Unis)</strong> : loi
                    américaine ciblant les comptes de citoyens/résidents US. Un{' '}
                    <strong className="text-[#F3EFE6]">IGA</strong> est un accord signé d&apos;État à
                    État avec les USA (<em>Modèle 1</em> via le fisc local, <em>Modèle 2</em> en
                    direct vers l&apos;IRS).
                  </p>
                  <p>
                    <strong className="text-[#F3EFE6]">Ni CRS ni IGA</strong> : pays qui ne participe
                    pas au CRS et n&apos;a pas signé d&apos;accord d&apos;État FATCA (même si des
                    banques privées locales peuvent s&apos;enregistrer individuellement à l&apos;IRS).
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0A0D12]/70 p-4">
                <div className="flex items-center gap-2 font-medium text-[#4F8FF7]">
                  <Sparkles className="h-4 w-4" />
                  <span>Globe Armillaire &amp; Astrolabe 3D</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-[#9AA5B4]">
                  Le globe s&apos;oriente automatiquement sur le pays sélectionné tandis que les
                  anneaux gradués de l&apos;astrolabe, les orbes de devises et l&apos;atmosphère
                  réagissent en direct à la hausse (éclat émeraude-or) ou à la baisse (tension
                  ambre-vermillon jusqu&apos;à l&apos;éclipse braise en crise extrême) du pouvoir
                  d&apos;achat sélectionné ou simulé.
                </p>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <a
                  href="https://github.com/Mach-shaman/Vitruve-PPA-mondiale"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#F3EFE6] hover:text-[#D4AF5F] hover:underline"
                >
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <path d="M12 .5C5.65.5.5 5.65.5 12a11.5 11.5 0 0 0 7.86 10.92c.58.1.79-.25.79-.56v-2.16c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.47.11-3.06 0 0 .97-.31 3.17 1.18a11.05 11.05 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.77.11 3.06.74.81 1.19 1.83 1.19 3.09 0 4.41-2.7 5.39-5.27 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
                  </svg>
                  <span>Projet GitHub (Vitruve PPA)</span>
                  <ExternalLink className="h-3 w-3 text-[#D4AF5F]" />
                </a>
                <a
                  href="https://www.oecd.org/fr/data.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#D4AF5F] hover:underline"
                >
                  Données OCDE
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="pressable cursor-pointer rounded-lg bg-[#D4AF5F] px-4 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-[#DFBE73]"
              >
                Fermer
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
