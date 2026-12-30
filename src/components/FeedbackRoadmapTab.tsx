import { useEffect, useMemo, useState } from 'react';
import {
  Bug,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Lightbulb,
  Loader2,
  Mail,
  Map as MapIcon,
  MessageSquarePlus,
  Send,
  Sparkles,
} from 'lucide-react';
import type { CurrencyPpaRecord, RankedCurrency } from '../types/ppa';

type FeedbackKind = 'bug' | 'feature' | 'contact';

interface RoadmapItem {
  title: string;
  tag: string;
  note: string;
}

interface RoadmapManifest {
  updatedAt: string;
  feedbackEndpoint: string;
  githubRepo: string;
  columns: {
    shipped: RoadmapItem[];
    inProgress: RoadmapItem[];
    planned: RoadmapItem[];
  };
}

const DEFAULT_FEEDBACK_ENDPOINT =
  'https://vitruve-feedback.cooper-avalos527.workers.dev/api/feedback';

const DEFAULT_ROADMAP: RoadmapManifest = {
  updatedAt: '2026-12-30',
  feedbackEndpoint: DEFAULT_FEEDBACK_ENDPOINT,
  githubRepo: 'Mach-shaman/Vitruve-PPA-mondiale',
  columns: {
    shipped: [
      {
        title: 'Panneau redimensionnable & globe 3D adaptatif',
        tag: 'v1.8.1',
        note: 'Poignée dorée glisser-déposer, mode 2 colonnes auto dès 760 px et fiche pays collée sous la sélection.',
      },
      {
        title: 'Polices locales 100 % hors-ligne & typographie FR',
        tag: 'v1.8.1',
        note: 'Polices embarquées sans CDN, plancher lisible >= 10 px et formatage français unifié.',
      },
      {
        title: 'Composants Tech (GPU, CPU, RAM 2020–2026)',
        tag: 'v1.9',
        note: 'NVIDIA RTX 30→50, AMD RX 6000→9000, Ryzen/Core et RAM DDR4/DDR5 face à l’inflation.',
      },
      {
        title: 'Réseaux bancaires internationaux (201 pays)',
        tag: 'v1.9',
        note: 'SWIFT, SEPA (41 pays), BRICS+, CIPS, SPFS, mBridge et rails régionaux.',
      },
    ],
    inProgress: [
      {
        title: 'Bêta privée 50 testeurs & retours terrain',
        tag: 'Bêta',
        note: 'Collecte des retours utilisateurs et préparation de la prochaine version.',
      },
    ],
    planned: [],
  },
};

const FEEDBACK_KINDS: Array<{
  id: FeedbackKind;
  label: string;
  githubLabel: string;
  prefix: string;
  placeholderTitle: string;
  placeholderBody: string;
  icon: typeof Bug;
}> = [
  {
    id: 'bug',
    label: 'Signaler un bug',
    githubLabel: 'bug',
    prefix: '[Bug]',
    placeholderTitle: 'Ex. Affichage coupé sur la fiche Japon en mode Jour',
    placeholderBody:
      'Décrivez ce qui s’est passé, sur quel onglet/pays et comment reproduire le problème…',
    icon: Bug,
  },
  {
    id: 'feature',
    label: 'Idée / Amélioration',
    githubLabel: 'enhancement',
    prefix: '[Idée]',
    placeholderTitle: 'Ex. Ajouter un comparateur multi-pays côte à côte',
    placeholderBody:
      'Décrivez la fonctionnalité souhaitée et comment elle vous serait utile…',
    icon: Lightbulb,
  },
  {
    id: 'contact',
    label: 'Autre demande',
    githubLabel: 'question',
    prefix: '[Contact]',
    placeholderTitle: 'Ex. Question partenariat, données ou intégration',
    placeholderBody:
      'Votre message, question ou demande spécifique…',
    icon: Mail,
  },
];

interface FeedbackRoadmapTabProps {
  appVersion: string;
  runtimeMode: string;
  githubRepo: string;
  refRecord: CurrencyPpaRecord;
  selectedTarget: RankedCurrency | null;
}

export function FeedbackRoadmapTab({
  appVersion,
  runtimeMode,
  githubRepo,
  refRecord,
  selectedTarget,
}: FeedbackRoadmapTabProps) {
  const [kind, setKind] = useState<FeedbackKind>('bug');
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [replyTo, setReplyTo] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [includeDiag, setIncludeDiag] = useState(true);
  const [sending, setSending] = useState(false);
  const [sendSuccess, setSendSuccess] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [copiedReport, setCopiedReport] = useState(false);
  const [roadmap, setRoadmap] = useState<RoadmapManifest>(DEFAULT_ROADMAP);

  useEffect(() => {
    let cancelled = false;
    fetch('/roadmap.json')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: RoadmapManifest | null) => {
        if (!cancelled && data?.columns?.shipped) {
          setRoadmap({
            ...DEFAULT_ROADMAP,
            ...data,
            feedbackEndpoint: data.feedbackEndpoint || DEFAULT_FEEDBACK_ENDPOINT,
          });
        }
      })
      .catch(() => {
        // Keep embedded offline fallback roadmap
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const activeKind = FEEDBACK_KINDS.find((k) => k.id === kind) ?? FEEDBACK_KINDS[0];
  const resolvedRepo =
    /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(roadmap.githubRepo || '')
      ? roadmap.githubRepo
      : /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(githubRepo || '')
        ? githubRepo
        : 'Mach-shaman/Vitruve-PPA-mondiale';

  const diagnosticBlock = useMemo(() => {
    const viewport =
      typeof window !== 'undefined' ? `${window.innerWidth}×${window.innerHeight}` : 'inconnu';
    const platform =
      typeof navigator !== 'undefined'
        ? navigator.platform || navigator.userAgent.slice(0, 60)
        : 'inconnu';
    const theme =
      typeof document !== 'undefined' ? document.documentElement.dataset.theme ?? 'dark' : 'dark';
    return [
      '---',
      '**Diagnostic technique (auto — sans donnée personnelle)**',
      `- Version : Vitruve PPA v${appVersion} (${runtimeMode})`,
      `- Thème & écran : ${theme === 'light' ? 'Jour' : 'Nuit'} · ${viewport}`,
      `- Contexte : réf. ${refRecord.currencyCode} (${refRecord.countryNameFr})${
        selectedTarget
          ? ` · cible ${selectedTarget.currencyCode} (${selectedTarget.countryNameFr})`
          : ''
      }`,
      `- Plateforme : ${platform}`,
    ].join('\n');
  }, [appVersion, runtimeMode, refRecord, selectedTarget]);

  const fullSubject = `${activeKind.prefix} ${title.trim() || activeKind.label} — Vitruve PPA v${appVersion}`;

  const fullBody = useMemo(() => {
    const bodyText =
      details.trim() ||
      (kind === 'bug'
        ? '1. Ce que je faisais :\n2. Ce qui s’est passé :\n3. Ce que j’attendais :'
        : 'Description de ma demande :');
    return includeDiag ? `${bodyText}\n\n${diagnosticBlock}` : bodyText;
  }, [details, kind, includeDiag, diagnosticBlock]);

  const githubIssueUrl = useMemo(() => {
    const params = new URLSearchParams({
      title: fullSubject,
      body: fullBody,
      labels: activeKind.githubLabel,
    });
    return `https://github.com/${resolvedRepo}/issues/new?${params.toString()}`;
  }, [resolvedRepo, fullSubject, fullBody, activeKind.githubLabel]);

  const handleDirectSend = async () => {
    setSendError(null);
    setSendSuccess(null);

    if (details.trim().length < 5) {
      setSendError('Veuillez décrire votre message (au moins 5 caractères) avant d’envoyer.');
      return;
    }

    const endpoint = roadmap.feedbackEndpoint || DEFAULT_FEEDBACK_ENDPOINT;
    if (!endpoint.startsWith('https://')) {
      setSendError('Point de relais de contact invalide.');
      return;
    }

    setSending(true);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind,
          title: title.trim(),
          message: details.trim(),
          replyTo: replyTo.trim(),
          diagnostic: includeDiag ? diagnosticBlock : '',
          website: honeypot,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || `Erreur serveur (HTTP ${res.status})`);
      }
      setSendSuccess('Message envoyé avec succès ! Merci pour votre retour.');
      setTitle('');
      setDetails('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setSendError(
        `${msg} — Vous pouvez aussi utiliser « Ouvrir sur GitHub Issues » ou « Copier le rapport ».`,
      );
    } finally {
      setSending(false);
    }
  };

  const handleCopyReport = async () => {
    const text = `# ${fullSubject}\n\n${fullBody}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedReport(true);
      window.setTimeout(() => setCopiedReport(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div className="space-y-4">
      {/* Section 1: Integrated 1-Click Direct Feedback / Bug / Contact Form */}
      <div className="rounded-xl border border-white/10 bg-[#0A0D12]/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-medium text-[#D4AF5F]">
            <MessageSquarePlus className="h-4 w-4" />
            <span>Remonter un bug, proposer une idée ou me contacter</span>
          </div>
          <span className="font-mono text-[10px] text-[#9AA5B4]">
            Envoi direct 1 clic · Confidentiel
          </span>
        </div>

        {/* Category selector */}
        <div
          className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-3"
          role="radiogroup"
          aria-label="Type de demande"
        >
          {FEEDBACK_KINDS.map((item) => {
            const Icon = item.icon;
            const active = kind === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setKind(item.id)}
                className={`pressable flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                  active
                    ? 'border-[#D4AF5F]/60 bg-[#D4AF5F]/16 text-[#D4AF5F]'
                    : 'border-white/10 bg-[#11161F] text-[#9AA5B4] hover:border-[#D4AF5F]/35 hover:text-[#F3EFE6]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Subject, optional reply email, and Message */}
        <div className="mt-3 space-y-2.5">
          {/* Anti-bot honeypot (invisible to humans) */}
          <input
            type="text"
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            value={honeypot}
            onChange={(e) => setHoneypot(e.target.value)}
            className="hidden"
          />

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="block">
              <span className="text-[11px] text-[#9AA5B4]">Sujet</span>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={activeKind.placeholderTitle}
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#11161F] px-3 py-2 text-xs text-[#F3EFE6] focus:border-[#D4AF5F]/60 focus:outline-none"
              />
            </label>

            <label className="block">
              <span className="text-[11px] text-[#9AA5B4]">
                Votre email <span className="opacity-75">(facultatif, pour réponse)</span>
              </span>
              <input
                type="email"
                value={replyTo}
                onChange={(e) => setReplyTo(e.target.value)}
                placeholder="vous@exemple.com"
                className="mt-1 w-full rounded-lg border border-white/10 bg-[#11161F] px-3 py-2 text-xs text-[#F3EFE6] focus:border-[#D4AF5F]/60 focus:outline-none"
              />
            </label>
          </div>

          <label className="block">
            <span className="text-[11px] text-[#9AA5B4]">Message / Détails</span>
            <textarea
              rows={3}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder={activeKind.placeholderBody}
              className="mt-1 w-full resize-y rounded-lg border border-white/10 bg-[#11161F] px-3 py-2 text-xs leading-relaxed text-[#F3EFE6] focus:border-[#D4AF5F]/60 focus:outline-none"
            />
          </label>

          <label className="flex cursor-pointer items-center gap-2 text-[11px] text-[#9AA5B4]">
            <input
              type="checkbox"
              checked={includeDiag}
              onChange={(e) => setIncludeDiag(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#D4AF5F]"
            />
            <span>
              Joindre automatiquement le diagnostic technique (v{appVersion}, écran, devise active —
              aucune donnée personnelle)
            </span>
          </label>
        </div>

        {sendSuccess && (
          <div
            role="status"
            className="mt-3 flex items-center gap-2 rounded-lg border border-[#2EC486]/45 bg-[#2EC486]/12 px-3 py-2 text-xs text-[#2EC486]"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{sendSuccess}</span>
          </div>
        )}

        {sendError && (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-[#E5534B]/45 bg-[#E5534B]/12 px-3 py-2 text-[11px] leading-relaxed text-[#F27972]"
          >
            {sendError}
          </div>
        )}

        {/* Primary 1-Click Direct Send + Fallback Actions */}
        <div className="mt-3.5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={sending}
            onClick={() => void handleDirectSend()}
            className="pressable inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#D4AF5F] px-3.5 py-2 text-xs font-semibold text-[#0A0D12] hover:opacity-90 disabled:cursor-wait disabled:opacity-60"
          >
            {sending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            <span>{sending ? 'Envoi en cours…' : 'Envoyer directement'}</span>
          </button>

          <a
            href={githubIssueUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="pressable inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#11161F] px-3 py-2 text-xs font-medium text-[#F3EFE6] hover:border-[#D4AF5F]/45 hover:text-[#D4AF5F]"
          >
            <ExternalLink className="h-3.5 w-3.5 text-[#D4AF5F]" />
            <span>Ouvrir sur GitHub Issues</span>
          </a>

          <button
            type="button"
            onClick={() => void handleCopyReport()}
            className="pressable inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-[#11161F] px-3 py-2 text-xs font-medium text-[#9AA5B4] hover:border-[#D4AF5F]/45 hover:text-[#F3EFE6]"
          >
            {copiedReport ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#2EC486]" />
                <span className="text-[#2EC486]">Rapport copié !</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copier le rapport</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Section 2: Built-in Living Roadmap (Livré / En cours / Prochainement) */}
      <div className="rounded-xl border border-white/10 bg-[#0A0D12]/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-medium text-[#D4AF5F]">
            <MapIcon className="h-4 w-4" />
            <span>Roadmap Vitruve PPA</span>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-[#9AA5B4]">
            <span className="font-mono">MàJ {roadmap.updatedAt}</span>
            <a
              href={`https://github.com/${resolvedRepo}/releases`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-[#D4AF5F] hover:underline"
            >
              <span>Releases</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {/* Livré */}
          <div className="rounded-xl border border-[#2EC486]/25 bg-[#11161F]/80 p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#2EC486]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>Livré</span>
            </div>
            <ul className="mt-2 space-y-2">
              {roadmap.columns.shipped.map((item) => (
                <li key={item.title} className="rounded-lg border border-white/[0.06] bg-[#0A0D12]/65 p-2">
                  <div className="flex items-start justify-between gap-1.5">
                    <span className="text-[11px] font-medium leading-snug text-[#F3EFE6]">
                      {item.title}
                    </span>
                    <span className="shrink-0 rounded bg-[#2EC486]/15 px-1.5 py-px font-mono text-[10px] text-[#2EC486]">
                      {item.tag}
                    </span>
                  </div>
                  <p className="mt-1 text-[10px] leading-snug text-[#9AA5B4]">{item.note}</p>
                </li>
              ))}
            </ul>
          </div>

          {/* En cours */}
          <div className="rounded-xl border border-[#D4AF5F]/30 bg-[#11161F]/80 p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#D4AF5F]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>En cours</span>
            </div>
            <ul className="mt-2 space-y-2">
              {roadmap.columns.inProgress.map((item) => (
                <li key={item.title} className="rounded-lg border border-white/[0.06] bg-[#0A0D12]/65 p-2">
                  <div className="flex items-start justify-between gap-1.5">
                    <span className="text-[11px] font-medium leading-snug text-[#F3EFE6]">
                      {item.title}
                    </span>
                    <span className="shrink-0 rounded bg-[#D4AF5F]/15 px-1.5 py-px font-mono text-[10px] text-[#D4AF5F]">
                      {item.tag}
                    </span>
                  </div>
                  <p className="mt-1 text-[10px] leading-snug text-[#9AA5B4]">{item.note}</p>
                </li>
              ))}
            </ul>
          </div>

          {/* Prochainement */}
          <div className="rounded-xl border border-[#4F8FF7]/25 bg-[#11161F]/80 p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#8AB8FF]">
              <Clock className="h-3.5 w-3.5" />
              <span>Prochainement</span>
            </div>
            {roadmap.columns.planned.length === 0 ? (
              <p className="mt-2 rounded-lg border border-dashed border-white/10 bg-[#0A0D12]/45 p-2.5 text-[11px] leading-relaxed text-[#9AA5B4]">
                Les prochaines évolutions seront ajoutées ici au fil des retours. Proposez une idée
                via le formulaire ci-dessus.
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {roadmap.columns.planned.map((item) => (
                  <li key={item.title} className="rounded-lg border border-white/[0.06] bg-[#0A0D12]/65 p-2">
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="text-[11px] font-medium leading-snug text-[#F3EFE6]">
                        {item.title}
                      </span>
                      <span className="shrink-0 rounded bg-[#4F8FF7]/15 px-1.5 py-px font-mono text-[10px] text-[#8AB8FF]">
                        {item.tag}
                      </span>
                    </div>
                    <p className="mt-1 text-[10px] leading-snug text-[#9AA5B4]">{item.note}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
