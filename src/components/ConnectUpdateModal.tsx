import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BookMarked,
  Bot,
  Check,
  Copy,
  Download,
  ExternalLink,
  MessageSquarePlus,
  Plug,
  RefreshCw,
  Send,
  Sparkles,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap';
import type {
  BtcMarketData,
  CommoditiesDataset,
  CurrencyPpaRecord,
  MacroRegimeDataset,
  RankedCurrency,
} from '../types/ppa';
import {
  classifyEconomicRegime,
  formatSdrAmount,
  getSdrStatusMeta,
} from '../services/macroRegimeService';
import { getCountryTaxTransparency } from '../data/taxTransparency';
import { FeedbackRoadmapTab } from './FeedbackRoadmapTab';

export type HubTab = 'ai' | 'mcp' | 'updates' | 'feedback';

interface LocalBridgeStatus {
  ok: boolean;
  mode: string;
  projectRoot: string;
  mcpScriptPath: string;
  cliScriptPath: string;
  version: string;
  releasedAt: string;
  channel: string;
  githubRepo: string;
  manifestUrl: string;
  changelog: Array<{ version: string; date: string; highlights: string[] }>;
  git: { isGitRepo: boolean; branch: string | null; commit: string | null };
}

export interface ReleaseInstallerAsset {
  id: number | null;
  name: string;
  size: number;
  browserDownloadUrl: string | null;
  apiAssetUrl: string | null;
}

export interface InstallerDownloadStatus {
  state: 'idle' | 'downloading' | 'ready' | 'launched' | 'error';
  assetName: string;
  downloadedBytes: number;
  totalBytes: number;
  percent: number;
  filePath: string | null;
  error: string | null;
}

export interface UpdateCheckResult {
  ok: boolean;
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  gitBehindCount: number;
  canAutoApply: boolean;
  canDownloadInstall?: boolean;
  installerAsset?: ReleaseInstallerAsset | null;
  platformLabel?: string;
  releaseNotes: string;
  downloadUrl: string | null;
  releasePageUrl?: string | null;
  sourceLabel: string;
  checkedAt: string;
  isSimulated?: boolean;
}

type AiProtocol = 'openai' | 'anthropic' | 'gemini';
type McpTarget = 'claude' | 'opencode' | 'hermes' | 'strata' | 'pyrome' | 'magnitude' | 'http';

interface AiEngineConfig {
  preset: 'ollama' | 'lmstudio' | 'llamacpp' | 'openrouter' | 'anthropic' | 'gemini' | 'hermes' | 'openai';
  protocol: AiProtocol;
  endpointUrl: string;
  model: string;
  apiKey: string;
}

const AI_CONFIG_KEY = 'vitruve_ai_engine_config_v1';
const UPDATE_SOURCE_KEY = 'vitruve_update_source_v1';

const AI_PRESETS: Array<{
  id: AiEngineConfig['preset'];
  protocol: AiProtocol;
  label: string;
  endpointUrl: string;
  defaultModel: string;
  hint: string;
}> = [
  {
    id: 'ollama',
    protocol: 'openai',
    label: 'Ollama (local)',
    endpointUrl: 'http://127.0.0.1:11434/v1',
    defaultModel: 'llama3.2',
    hint: 'Local · port 11434',
  },
  {
    id: 'lmstudio',
    protocol: 'openai',
    label: 'LM Studio',
    endpointUrl: 'http://127.0.0.1:1234/v1',
    defaultModel: 'local-model',
    hint: 'Local · port 1234',
  },
  {
    id: 'llamacpp',
    protocol: 'openai',
    label: 'llama.cpp / vLLM',
    endpointUrl: 'http://127.0.0.1:8080/v1',
    defaultModel: 'default',
    hint: 'Serveur local OpenAI',
  },
  {
    id: 'openrouter',
    protocol: 'openai',
    label: 'OpenRouter',
    endpointUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'nousresearch/hermes-3-llama-3.1-70b',
    hint: 'Multi-modèles + Hermes',
  },
  {
    id: 'anthropic',
    protocol: 'anthropic',
    label: 'Claude (Anthropic)',
    endpointUrl: 'https://api.anthropic.com/v1',
    defaultModel: 'claude-sonnet-4-5',
    hint: 'API native Anthropic',
  },
  {
    id: 'gemini',
    protocol: 'gemini',
    label: 'Google Gemini',
    endpointUrl: 'https://generativelanguage.googleapis.com/v1beta',
    defaultModel: 'gemini-2.5-flash',
    hint: 'API native Gemini',
  },
  {
    id: 'hermes',
    protocol: 'openai',
    label: 'Nous / Hermes API',
    endpointUrl: 'https://inference-api.nousresearch.com/v1',
    defaultModel: 'Hermes-3-Llama-3.1-70B',
    hint: 'Inférence Nous Hermes',
  },
  {
    id: 'openai',
    protocol: 'openai',
    label: 'OpenAI / Custom',
    endpointUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    hint: 'Groq, Mistral, LiteLLM…',
  },
];

const QUICK_AI_PROMPTS = [
  {
    label: 'Analyser la paire & le risque pays',
    prompt:
      'Fais une analyse concise en français de la paire active (pouvoir d’achat PPA, régime macro, PIB trimestriel, réserves DTS FMI, dette publique et CRS/FATCA) et dégage 3 points clés.',
  },
  {
    label: 'Stratégie de protection épargne',
    prompt:
      'À partir des données temps réel ci-dessous (inflation, récessions trimestrielles, DTS et cours Or/BTC), compare les forces et faiblesses des grandes devises pour préserver du pouvoir d’achat.',
  },
  {
    label: 'Alertes récessions & DTS',
    prompt:
      'Liste les pays actuellement en récession ou stagflation ainsi que les signaux importants sur les réserves DTS FMI dans le contexte fourni.',
  },
  {
    label: 'Synthèse prête pour Obsidian',
    prompt:
      'Rédige une note de synthèse structurée en Markdown (titres, points clés, tableau comparatif et conclusion) prête à être archivée dans Obsidian.',
  },
];

interface ConnectUpdateModalProps {
  open: boolean;
  initialTab?: HubTab;
  onClose: () => void;
  refRecord: CurrencyPpaRecord;
  selectedTarget: RankedCurrency | null;
  allRanked: RankedCurrency[];
  refAmount: number;
  macroDataset: MacroRegimeDataset;
  commoditiesDataset: CommoditiesDataset;
  btc: BtcMarketData;
  detectedUpdate: UpdateCheckResult | null;
  onUpdateDetected: (result: UpdateCheckResult) => void;
  onSimulateUpdatePopup: () => void;
}

const AI_SESSION_KEY = 'vitruve_ai_apikey_session_v1';
const GH_TOKEN_SESSION_KEY = 'vitruve_gh_token_session_v1';

function isSafeHttpsUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const u = new URL(rawUrl);
    return u.protocol === 'https:';
  } catch {
    return false;
  }
}

function readStoredAiConfig(): AiEngineConfig {
  const sessionKey = (() => {
    try {
      return globalThis.sessionStorage?.getItem(AI_SESSION_KEY) ?? '';
    } catch {
      return '';
    }
  })();
  try {
    const raw = globalThis.localStorage?.getItem(AI_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AiEngineConfig>;
      if (parsed.endpointUrl) {
        return {
          preset: parsed.preset ?? 'ollama',
          protocol: parsed.protocol ?? 'openai',
          endpointUrl: parsed.endpointUrl,
          model: parsed.model ?? 'llama3.2',
          apiKey: sessionKey,
        };
      }
    }
  } catch {
    // Ignore storage errors
  }
  return {
    preset: 'ollama',
    protocol: 'openai',
    endpointUrl: 'http://127.0.0.1:11434/v1',
    model: 'llama3.2',
    apiKey: sessionKey,
  };
}

function readStoredUpdateSource(): {
  githubRepo: string;
  githubToken: string;
  manifestUrl: string;
} {
  const sessionToken = (() => {
    try {
      return globalThis.sessionStorage?.getItem(GH_TOKEN_SESSION_KEY) ?? '';
    } catch {
      return '';
    }
  })();
  try {
    const raw = globalThis.localStorage?.getItem(UPDATE_SOURCE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        githubRepo?: string;
        manifestUrl?: string;
      };
      return {
        githubRepo: parsed.githubRepo ?? '',
        githubToken: sessionToken,
        manifestUrl: parsed.manifestUrl ?? '',
      };
    }
  } catch {
    // Ignore storage errors
  }
  return { githubRepo: '', githubToken: sessionToken, manifestUrl: '' };
}

export function ConnectUpdateModal({
  open,
  initialTab = 'ai',
  onClose,
  refRecord,
  selectedTarget,
  allRanked,
  refAmount,
  macroDataset,
  commoditiesDataset,
  btc,
  detectedUpdate,
  onUpdateDetected,
  onSimulateUpdatePopup,
}: ConnectUpdateModalProps) {
  const [tab, setTab] = useState<HubTab>(initialTab);
  const [mcpTarget, setMcpTarget] = useState<McpTarget>('claude');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Local bridge status & version manifest
  const [bridgeStatus, setBridgeStatus] = useState<LocalBridgeStatus | null>(null);

  // AI Inference state
  const [aiConfig, setAiConfig] = useState<AiEngineConfig>(readStoredAiConfig);
  const [detectedModels, setDetectedModels] = useState<string[]>([]);
  const [aiTestMsg, setAiTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [aiTesting, setAiTesting] = useState(false);
  const [aiPrompt, setAiPrompt] = useState(QUICK_AI_PROMPTS[0].prompt);
  const [aiRunning, setAiRunning] = useState(false);
  const [aiResponse, setAiResponse] = useState<string>('');
  const [aiError, setAiError] = useState<string | null>(null);

  // Update center state
  const [updateSource, setUpdateSource] = useState(readStoredUpdateSource);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [applyingUpdate, setApplyingUpdate] = useState(false);
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(detectedUpdate);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [applyOutput, setApplyOutput] = useState<string | null>(null);
  const [installerDownload, setInstallerDownload] = useState<InstallerDownloadStatus | null>(null);

  const dialogRef = useRef<HTMLDivElement>(null);
  const [confirmApplyUpdate, setConfirmApplyUpdate] = useState(false);

  useEffect(() => {
    if (installerDownload?.state !== 'downloading') return;
    let cancelled = false;
    const poll = window.setInterval(async () => {
      try {
        const res = await fetch('/api/local/update/download-status');
        if (!res.ok) return;
        const data = (await res.json()) as { ok?: boolean; download?: InstallerDownloadStatus };
        if (!cancelled && data.ok && data.download) {
          setInstallerDownload(data.download);
          if (data.download.state === 'error' && data.download.error) {
            setUpdateError(data.download.error);
          }
        }
      } catch {
        // Ignore transient poll error
      }
    }, 350);
    return () => {
      cancelled = true;
      window.clearInterval(poll);
    };
  }, [installerDownload?.state]);

  useEffect(() => {
    if (detectedUpdate) setUpdateResult(detectedUpdate);
  }, [detectedUpdate]);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      setConfirmApplyUpdate(false);
    }
  }, [open, initialTab]);

  useDialogFocusTrap(open, dialogRef, onClose);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch('/api/local/status');
        if (res.ok) {
          const data = (await res.json()) as LocalBridgeStatus;
          if (!cancelled && data.ok) {
            setBridgeStatus(data);
            setUpdateSource((prev) => ({
              ...prev,
              githubRepo: prev.githubRepo || data.githubRepo || '',
              manifestUrl: prev.manifestUrl || data.manifestUrl || '',
            }));
            return;
          }
        }
      } catch {
        // Static build without local Vite bridge — fallback to /version.json
      }
      try {
        const vRes = await fetch('/version.json');
        if (vRes.ok) {
          const manifest = (await vRes.json()) as Partial<LocalBridgeStatus>;
          if (!cancelled) {
            setBridgeStatus({
              ok: false,
              mode: 'static-web',
              projectRoot: 'C:\\chemin\\vers\\vitruve-ppa',
              mcpScriptPath: 'C:\\chemin\\vers\\vitruve-ppa\\server\\vitruve-mcp.mjs',
              cliScriptPath: 'C:\\chemin\\vers\\vitruve-ppa\\server\\vitruve-cli.mjs',
              version: manifest.version ?? '1.5.0',
              releasedAt: manifest.releasedAt ?? '2026-12-26',
              channel: manifest.channel ?? 'stable',
              githubRepo: manifest.githubRepo ?? '',
              manifestUrl: manifest.manifestUrl ?? '',
              changelog: manifest.changelog ?? [],
              git: { isGitRepo: false, branch: null, commit: null },
            });
          }
        }
      } catch {
        // Ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    try {
      // Persist non-sensitive preferences in localStorage; keep API key in sessionStorage only
      const { apiKey, ...nonSensitive } = aiConfig;
      globalThis.localStorage?.setItem(AI_CONFIG_KEY, JSON.stringify(nonSensitive));
      if (apiKey) {
        globalThis.sessionStorage?.setItem(AI_SESSION_KEY, apiKey);
      } else {
        globalThis.sessionStorage?.removeItem(AI_SESSION_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }, [aiConfig]);

  useEffect(() => {
    try {
      // Persist repo/manifest URL in localStorage; keep GitHub PAT strictly in sessionStorage
      const { githubToken, ...nonSensitive } = updateSource;
      globalThis.localStorage?.setItem(UPDATE_SOURCE_KEY, JSON.stringify(nonSensitive));
      if (githubToken) {
        globalThis.sessionStorage?.setItem(GH_TOKEN_SESSION_KEY, githubToken);
      } else {
        globalThis.sessionStorage?.removeItem(GH_TOKEN_SESSION_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }, [updateSource]);

  const copyText = useCallback((id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
  }, []);

  // Build real-time structured context injected into AI inference prompts
  const liveAiContext = useMemo(() => {
    const refMacro = macroDataset.byCountry[refRecord.countryCode];
    const refRegime = classifyEconomicRegime(refMacro);
    const activeCountry = selectedTarget ?? refRecord;
    const activeMacro = macroDataset.byCountry[activeCountry.countryCode];
    const activeRegime = classifyEconomicRegime(activeMacro);
    const activeTax = getCountryTaxTransparency(activeCountry.countryCode);

    const recessionCountries = Object.entries(macroDataset.byCountry)
      .filter(([, m]) => {
        const reg = classifyEconomicRegime(m).id;
        return reg === 'recession' || reg === 'stagflation';
      })
      .slice(0, 12)
      .map(([cc, m]) => `${cc} (${classifyEconomicRegime(m).labelFr}, IPC ${m.inflationYoYPct ?? '—'}%, PIB ${m.gdpGrowthPct ?? '—'}%)`);

    const topGain = allRanked
      .slice(0, 5)
      .map((r) => `${r.countryNameFr} (${r.currencyCode}): +${r.pouvoirDeViePct.toFixed(1)}%`);

    return [
      `Date: ${new Date().toISOString().slice(0, 10)}`,
      `Référence: ${refRecord.countryNameFr} (${refRecord.currencyCode}), Montant: ${refAmount} ${refRecord.symbol}, CPL USD: ${refRecord.liveCplUsd.toFixed(1)}, Régime: ${refRegime.labelFr}, IPC: ${refMacro?.inflationYoYPct ?? '—'}%, PIB: ${refMacro?.gdpGrowthPct ?? '—'}%, DTS: ${formatSdrAmount(refMacro?.sdrHoldingsBn)} (${refMacro?.sdrRatioPct ?? '—'}%), Dette publique: ${refMacro?.publicDebtPctGdp ?? '—'}% PIB.`,
      selectedTarget
        ? `Cible sélectionnée: ${selectedTarget.countryNameFr} (${selectedTarget.currencyCode}), Pouvoir de vie comparé: ${selectedTarget.pouvoirDeViePct >= 0 ? '+' : ''}${selectedTarget.pouvoirDeViePct.toFixed(1)}%, Prix locaux: ${selectedTarget.relativePriceIndex.toFixed(1)} (Base 100 = ${refRecord.currencyCode}), Régime: ${activeRegime.labelFr}, IPC: ${activeMacro?.inflationYoYPct ?? '—'}%, PIB annuel: ${activeMacro?.gdpGrowthPct ?? '—'}%, Trimestres: ${(activeMacro?.quarterlyGdp ?? []).map((q) => `${q.period}=${q.value}%`).join(', ') || 'N/D'}, DTS: ${formatSdrAmount(activeMacro?.sdrHoldingsBn)} / Alloc. ${formatSdrAmount(activeMacro?.sdrAllocationBn)} (${activeMacro?.sdrRatioPct ?? '—'}% · ${getSdrStatusMeta(activeMacro?.sdrRatioPct).labelFr}), Dette: ${activeMacro?.publicDebtPctGdp ?? '—'}% PIB, CRS: ${activeTax.crs}, FATCA: ${activeTax.fatca}.`
        : '',
      `Marchés live: Or spot = ${Math.round(commoditiesDataset.goldSpotUsd)} USD/oz, Bitcoin = ${Math.round(btc.priceUsd)} USD.`,
      `Top 5 pouvoir de vie vs ${refRecord.currencyCode}: ${topGain.join(' | ')}.`,
      `Pays en récession / stagflation détectés: ${recessionCountries.join(' ; ')}.`,
    ]
      .filter(Boolean)
      .join('\n');
  }, [allRanked, btc.priceUsd, commoditiesDataset.goldSpotUsd, macroDataset.byCountry, refAmount, refRecord, selectedTarget]);

  // Build Obsidian-ready Markdown note for the active country
  const obsidianTarget = selectedTarget ?? refRecord;
  const obsidianMarkdown = useMemo(() => {
    const dateStr = new Date().toISOString().slice(0, 10);
    const m = macroDataset.byCountry[obsidianTarget.countryCode];
    const reg = classifyEconomicRegime(m);
    const tax = getCountryTaxTransparency(obsidianTarget.countryCode);
    const sdrMeta = getSdrStatusMeta(m?.sdrRatioPct);
    const gainPct = selectedTarget ? selectedTarget.pouvoirDeViePct : 0;
    const equivVal = Math.round(refAmount * (refRecord.liveCplUsd / obsidianTarget.liveCplUsd));
    const qLines =
      m?.quarterlyGdp && m.quarterlyGdp.length > 0
        ? m.quarterlyGdp
            .map((q) => `- **${q.period}** : ${q.value > 0 ? '+' : ''}${q.value}%`)
            .join('\n')
        : '- Données trimestrielles non publiées (suivi annuel FMI/BM)';

    return `---
title: "Fiche Macro & PPA — ${obsidianTarget.countryNameFr} (${obsidianTarget.currencyCode})"
date: ${dateStr}
country_code: ${obsidianTarget.countryCode}
currency: ${obsidianTarget.currencyCode}
reference_currency: ${refRecord.currencyCode}
regime: ${reg.labelFr}
pouvoir_de_vie_pct: ${gainPct.toFixed(1)}
inflation_pct: ${m?.inflationYoYPct ?? ''}
pib_pct: ${m?.gdpGrowthPct ?? ''}
dette_pib_pct: ${m?.publicDebtPctGdp ?? ''}
dts_ratio_pct: ${m?.sdrRatioPct ?? ''}
tags:
  - vitruve-ppa
  - macroeconomie
  - devises
  - ${obsidianTarget.countryCode.toLowerCase()}
---

# ${obsidianTarget.countryNameFr} (${obsidianTarget.currencyCode}) — Observatoire Vitruve PPA

> Fiche générée en temps réel le ${dateStr} (référence : **${refRecord.countryNameFr} · ${refRecord.currencyCode}**).

## Pouvoir d'achat & PPA
| Indicateur | Valeur |
| :--- | :--- |
| Pouvoir de vie comparé vs ${refRecord.currencyCode} | **${gainPct >= 0 ? '+' : ''}${gainPct.toFixed(1).replace('.', ',')} %** |
| Équivalent de ${refAmount.toLocaleString('fr-FR')} ${refRecord.symbol} sur place | **${equivVal.toLocaleString('fr-FR')} ${refRecord.symbol}** |
| CPL mondial (USA = 100) | ${obsidianTarget.liveCplUsd.toFixed(1).replace('.', ',')} |

## Régime économique, DTS & Dette publique
| Indicateur | Valeur |
| :--- | :--- |
| Régime détecté | **${reg.labelFr}** |
| Inflation annuelle (IPC) | **${m?.inflationYoYPct !== null && m?.inflationYoYPct !== undefined ? `${m.inflationYoYPct.toFixed(1).replace('.', ',')} %` : '—'}** (${m?.inflationSource ?? 'FMI'} ${m?.inflationPeriod ?? ''}) |
| Croissance PIB réel annuel | **${m?.gdpGrowthPct !== null && m?.gdpGrowthPct !== undefined ? `${m.gdpGrowthPct.toFixed(1).replace('.', ',')} %` : '—'}** (${m?.gdpSource ?? 'FMI'} ${m?.gdpPeriod ?? ''}) |
| Réserves DTS (FMI) | **${formatSdrAmount(m?.sdrHoldingsBn)} DTS** / Alloc. ${formatSdrAmount(m?.sdrAllocationBn)} (${m?.sdrRatioPct ?? '—'} % · ${sdrMeta.labelFr}) |
| Dette publique brute | **${m?.publicDebtPctGdp !== null && m?.publicDebtPctGdp !== undefined ? `${m.publicDebtPctGdp.toFixed(1).replace('.', ',')} % PIB` : '—'}** (FMI ${m?.publicDebtPeriod ?? ''}) |

### PIB trimestriel (T/T · ${m?.quarterlyGdpSource ?? 'Annuel'})
${qLines}

## Transparence fiscale (CRS / FATCA)
- **CRS** : ${tax.crsNoteFr}
- **FATCA** : ${tax.fatcaNoteFr}
${aiResponse ? `\n## Analyse IA (${aiConfig.model})\n${aiResponse}\n` : ''}
`;
  }, [aiConfig.model, aiResponse, macroDataset.byCountry, obsidianTarget, refAmount, refRecord, selectedTarget]);

  const mcpSnippets = useMemo(() => {
    const scriptPath =
      bridgeStatus?.mcpScriptPath ?? 'C:\\chemin\\vers\\vitruve-ppa\\server\\vitruve-mcp.mjs';
    const cliPath =
      bridgeStatus?.cliScriptPath ?? 'C:\\chemin\\vers\\vitruve-ppa\\server\\vitruve-cli.mjs';
    const yamlPath = scriptPath.replace(/\\/g, '/');

    return {
      claude: {
        title: 'Claude Desktop / Cursor / Antigravity (MCP stdio)',
        code: JSON.stringify(
          {
            mcpServers: {
              'vitruve-ppa': {
                command: 'node',
                args: [scriptPath],
              },
            },
          },
          null,
          2,
        ),
      },
      opencode: {
        title: 'OpenCode (opencode.json)',
        code: JSON.stringify(
          {
            $schema: 'https://opencode.ai/config.json',
            mcp: {
              'vitruve-ppa': {
                type: 'local',
                command: ['node', scriptPath],
                enabled: true,
              },
            },
          },
          null,
          2,
        ),
      },
      hermes: {
        title: 'Hermes Agent (~/.hermes/config.yaml)',
        code: `mcp_servers:
  vitruve-ppa:
    command: "node"
    args:
      - "${yamlPath}"`,
      },
      strata: {
        title: 'Strata MCP Router (HTTP / JSON-RPC)',
        code: `# 1. Lancer le serveur MCP HTTP Vitruve (port 3847) :
npm run mcp:http

# 2. Ajouter dans Strata / routeur MCP distant :
{
  "name": "vitruve-ppa",
  "transport": "streamable-http",
  "url": "http://127.0.0.1:3847/mcp"
}`,
      },
      pyrome: {
        title: 'Pyrome (CLI Node & commandes JSON)',
        code: `# Utilisable directement depuis Pyrome (sortie JSON propre) :
node "${cliPath}" country ${obsidianTarget.countryCode} --ref ${refRecord.currencyCode} --json
node "${cliPath}" rank --ref ${refRecord.currencyCode} --min-gain 50 --crs hors-crs --json
node "${cliPath}" macro --regime recession --json
node "${cliPath}" dts --sort ratio_asc --limit 15 --json
node "${cliPath}" obsidian ${obsidianTarget.countryCode} --ref ${refRecord.currencyCode}

# Ou via l'API REST locale quand Vitruve est ouvert :
curl "http://127.0.0.1:5173/api/v1/country/${obsidianTarget.countryCode}?ref=${refRecord.currencyCode}"`,
      },
      magnitude: {
        title: 'Magnitude (MCP / API REST locale)',
        code: `# 1. Démarrer le serveur MCP HTTP Vitruve (ou utiliser Vitruve ouvert sur le port 5173) :
npm run mcp:http

# 2. Connecter Magnitude via MCP ou lire les endpoints JSON temps réel :
MCP  : http://127.0.0.1:3847/mcp
REST : http://127.0.0.1:5173/api/v1/country/${obsidianTarget.countryCode}?ref=${refRecord.currencyCode}
REST : http://127.0.0.1:5173/api/v1/macro?regime=recession`,
      },
      http: {
        title: 'OpenWebUI / n8n / HTTP REST',
        code: `# Démarrer le serveur MCP HTTP + API REST dédiée (port 3847) :
npm run mcp:http

# Endpoint MCP JSON-RPC 2.0 :
http://127.0.0.1:3847/mcp

# Endpoints REST JSON temps réel (actifs aussi sur le port 5173 de l'app) :
http://127.0.0.1:5173/api/v1/country/${obsidianTarget.countryCode}?ref=${refRecord.currencyCode}&amount=${Math.round(refAmount)}
http://127.0.0.1:5173/api/v1/ranking?ref=${refRecord.currencyCode}&minGain=50&crs=hors-crs
http://127.0.0.1:5173/api/v1/macro?regime=recession
http://127.0.0.1:5173/api/v1/dts?sort=ratio_asc`,
      },
    };
  }, [bridgeStatus?.cliScriptPath, bridgeStatus?.mcpScriptPath, obsidianTarget.countryCode, refAmount, refRecord.currencyCode]);

  const cliSnippet = `# Fiche complète d'un pays (PPA, régime, trimestres, DTS, dette, CRS)
npm run cli -- country ${obsidianTarget.countryCode} --ref ${refRecord.currencyCode} --amount ${Math.round(refAmount)}

# Lister tous les pays en récession (ou ajouter --json pour un script)
npm run cli -- macro --regime recession

# Pays avec réserves DTS FMI les plus tendues
npm run cli -- dts --sort ratio_asc --limit 15

# Générer une note Obsidian directement dans ton coffre
npm run cli -- obsidian ${obsidianTarget.countryCode} --ref ${refRecord.currencyCode} --vault "C:\\Chemin\\Vers\\Ton\\Coffre"`;

  const handleTestAiConnection = async () => {
    setAiTesting(true);
    setAiTestMsg(null);
    setAiError(null);
    try {
      const res = await fetch('/api/local/ai-models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpointUrl: aiConfig.endpointUrl,
          protocol: aiConfig.protocol,
          apiKey: aiConfig.apiKey,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; models?: string[]; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? `HTTP ${res.status}`);
      }
      const models = data.models ?? [];
      setDetectedModels(models);
      if (models.length > 0 && (!aiConfig.model || aiConfig.model === 'local-model')) {
        setAiConfig((prev) => ({ ...prev, model: models[0] }));
      }
      setAiTestMsg({
        ok: true,
        text:
          models.length > 0
            ? `Connecté · ${models.length} modèle${models.length > 1 ? 's' : ''} détecté${models.length > 1 ? 's' : ''}`
            : 'Serveur joignable (saisis le nom du modèle manuellement)',
      });
    } catch (err) {
      setAiTestMsg({
        ok: false,
        text:
          err instanceof Error
            ? `Impossible de joindre le moteur IA : ${err.message}`
            : 'Moteur IA injoignable (vérifie qu’Ollama ou LM Studio est démarré).',
      });
    } finally {
      setAiTesting(false);
    }
  };

  const handleRunAiAnalysis = async () => {
    if (!aiPrompt.trim()) return;
    setAiRunning(true);
    setAiError(null);
    try {
      const res = await fetch('/api/local/ai-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpointUrl: aiConfig.endpointUrl,
          protocol: aiConfig.protocol,
          model: aiConfig.model,
          apiKey: aiConfig.apiKey,
          messages: [
            {
              role: 'system',
              content:
                'Tu es un analyste macroéconomique rigoureux connecté en temps réel à l’observatoire Vitruve PPA (OCDE, FMI, Eurostat, Banque Mondiale). Réponds en français clair, structuré et factuel en t’appuyant exclusivement sur les chiffres temps réel fournis. Ne donne pas de conseil financier personnalisé.',
            },
            {
              role: 'user',
              content: `DONNÉES TEMPS RÉEL VITRUVE PPA :\n${liveAiContext}\n\nDEMANDE :\n${aiPrompt.trim()}`,
            },
          ],
        }),
      });
      const data = (await res.json()) as { ok?: boolean; content?: string; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? `HTTP ${res.status}`);
      }
      setAiResponse(data.content || 'Réponse vide du modèle.');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : String(err));
    } finally {
      setAiRunning(false);
    }
  };

  const handleDownloadObsidianNote = () => {
    const blob = new Blob([obsidianMarkdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Vitruve-${obsidianTarget.countryCode}-${new Date().toISOString().slice(0, 10)}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleOpenInObsidian = () => {
    const fileName = `Vitruve - ${obsidianTarget.countryNameFr} (${new Date().toISOString().slice(0, 10)})`;
    const uri = `obsidian://new?name=${encodeURIComponent(fileName)}&content=${encodeURIComponent(obsidianMarkdown)}`;
    window.open(uri, '_blank');
  };

  const handleCheckUpdates = async () => {
    setCheckingUpdate(true);
    setUpdateError(null);
    setApplyOutput(null);
    try {
      const res = await fetch('/api/local/update/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          githubRepo: updateSource.githubRepo.trim(),
          githubToken: updateSource.githubToken.trim(),
          manifestUrl: updateSource.manifestUrl.trim(),
        }),
      });
      const data = (await res.json()) as UpdateCheckResult & { error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? `HTTP ${res.status}`);
      }
      setUpdateResult(data);
      if (data.updateAvailable) {
        onUpdateDetected(data);
      }
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : String(err));
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleApplyUpdate = async () => {
    setApplyingUpdate(true);
    setUpdateError(null);
    setApplyOutput(null);
    try {
      const res = await fetch('/api/local/update/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      const data = (await res.json()) as { ok?: boolean; output?: string; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? `HTTP ${res.status}`);
      }
      setApplyOutput(data.output || 'Mise à jour installée avec succès.');
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : String(err));
    } finally {
      setApplyingUpdate(false);
    }
  };

  const handleDownloadAndInstall = async (asset: ReleaseInstallerAsset) => {
    if (!asset.browserDownloadUrl) return;
    setUpdateError(null);
    try {
      const res = await fetch('/api/local/update/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assetName: asset.name,
          browserDownloadUrl: asset.browserDownloadUrl,
          apiAssetUrl: asset.apiAssetUrl ?? '',
          githubToken: updateSource.githubToken,
          autoLaunch: true,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        download?: InstallerDownloadStatus;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? `HTTP ${res.status}`);
      }
      setInstallerDownload(
        data.download ?? {
          state: 'downloading',
          assetName: asset.name,
          downloadedBytes: 0,
          totalBytes: asset.size || 0,
          percent: 0,
          filePath: null,
          error: null,
        },
      );
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRelaunchInstaller = async () => {
    setUpdateError(null);
    try {
      const res = await fetch('/api/local/update/launch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      const data = (await res.json()) as {
        ok?: boolean;
        download?: InstallerDownloadStatus;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error ?? `HTTP ${res.status}`);
      }
      if (data.download) setInstallerDownload(data.download);
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="connect-modal-title"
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
            className="relative flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#D4AF5F]/30 bg-[#11161F] shadow-2xl shadow-black/80"
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-4 border-b border-white/10 px-6 py-4">
              <div>
                <div className="flex items-center gap-2">
                  <Plug className="h-4 w-4 text-[#D4AF5F]" />
                  <h2
                    id="connect-modal-title"
                    className="font-display text-2xl font-semibold text-[#F3EFE6]"
                  >
                    Connecteurs, IA &amp; Mises à jour
                  </h2>
                  <span className="rounded-md border border-[#D4AF5F]/35 bg-[#D4AF5F]/12 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#D4AF5F]">
                    v{bridgeStatus?.version ?? '1.9.0'}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-[#9AA5B4]">
                  Reliez Vitruve PPA à votre moteur IA d&apos;inférence, à Claude/Cursor/Obsidian via
                  MCP &amp; CLI, et gérez les mises à jour de l&apos;application.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fermer la fenêtre Connecteurs et Mises à jour"
                className="pressable flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-[#0A0D12] text-[#9AA5B4] hover:border-[#D4AF5F]/40 hover:text-[#F3EFE6]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* 4-Tab Switcher */}
            <div
              role="tablist"
              aria-label="Sections Connecteurs, Mises à jour et Retours"
              className="grid grid-cols-2 gap-1.5 border-b border-white/10 bg-[#0A0D12]/60 px-6 py-2.5 sm:grid-cols-4"
            >
              {(
                [
                  { id: 'ai' as HubTab, label: 'Moteur IA', icon: Bot },
                  { id: 'mcp' as HubTab, label: 'MCP · CLI', icon: Terminal },
                  { id: 'updates' as HubTab, label: 'Mises à jour', icon: Download },
                  { id: 'feedback' as HubTab, label: 'Retours & Roadmap', icon: MessageSquarePlus },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTab(item.id)}
                    className={`pressable flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                      active
                        ? 'border-[#D4AF5F]/55 bg-[#D4AF5F]/16 text-[#D4AF5F]'
                        : 'border-white/10 bg-[#11161F] text-[#9AA5B4] hover:border-[#D4AF5F]/35 hover:text-[#F3EFE6]'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Tab Content */}
            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4 text-xs text-[#F3EFE6]/90">
              {bridgeStatus?.mode === 'static-web' && tab !== 'feedback' && (
                <div className="rounded-xl border border-[#D4AF5F]/35 bg-[#D4AF5F]/10 px-3 py-2 text-[11px] text-[#F3EFE6]">
                  <strong>Mode web statique</strong> : le pont local (moteur IA local et mise à jour
                  automatique) nécessite de lancer Vitruve en local (`npm run dev`). Les configurations
                  MCP, CLI et l&apos;export Obsidian restent copiables ci-dessous.
                </div>
              )}

              {tab === 'ai' && (
                <>
                  {/* Engine Presets */}
                  <div className="rounded-xl border border-white/10 bg-[#0A0D12]/70 p-3.5">
                    <div className="mb-2 flex items-center justify-between">
                      <span className="font-medium text-[#D4AF5F]">
                        1. Choisissez votre moteur d&apos;inférence IA
                      </span>
                      <span className="text-[11px] text-[#9AA5B4]">
                        OpenAI · Anthropic · Gemini · Local 100 % privé
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                      {AI_PRESETS.map((p) => {
                        const selected = aiConfig.preset === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() =>
                              setAiConfig((prev) => ({
                                ...prev,
                                preset: p.id,
                                protocol: p.protocol,
                                endpointUrl: p.endpointUrl,
                                model: p.defaultModel,
                              }))
                            }
                            className={`pressable cursor-pointer rounded-lg border px-2.5 py-2 text-left transition-colors ${
                              selected
                                ? 'border-[#D4AF5F]/55 bg-[#D4AF5F]/15 text-[#F3EFE6]'
                                : 'border-white/10 bg-[#11161F] text-[#9AA5B4] hover:border-[#D4AF5F]/35 hover:text-[#F3EFE6]'
                            }`}
                          >
                            <div className="font-medium">{p.label}</div>
                            <div className="mt-0.5 text-[10px] opacity-75">{p.hint}</div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      <label className="block">
                        <span className="text-[11px] text-[#9AA5B4]">URL du serveur IA</span>
                        <input
                          type="text"
                          value={aiConfig.endpointUrl}
                          onChange={(e) =>
                            setAiConfig((prev) => ({ ...prev, endpointUrl: e.target.value }))
                          }
                          placeholder="http://127.0.0.1:11434/v1"
                          className="mt-1 w-full rounded-lg border border-white/10 bg-[#11161F] px-2.5 py-1.5 font-mono text-xs text-[#F3EFE6] focus:border-[#D4AF5F]/60 focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] text-[#9AA5B4]">Nom du modèle</span>
                        <input
                          type="text"
                          value={aiConfig.model}
                          onChange={(e) =>
                            setAiConfig((prev) => ({ ...prev, model: e.target.value }))
                          }
                          placeholder="llama3.2, qwen2.5:14b, gpt-4o-mini..."
                          className="mt-1 w-full rounded-lg border border-white/10 bg-[#11161F] px-2.5 py-1.5 font-mono text-xs text-[#F3EFE6] focus:border-[#D4AF5F]/60 focus:outline-none"
                        />
                      </label>
                    </div>

                    <div className="mt-2.5 flex flex-wrap items-end gap-2">
                      <label className="min-w-[200px] flex-1">
                        <span className="text-[11px] text-[#9AA5B4]">
                          Clé API (optionnelle en local · session uniquement, effacée à la fermeture)
                        </span>
                        <div className="mt-1 flex items-center gap-1.5">
                          <input
                            type="password"
                            value={aiConfig.apiKey}
                            onChange={(e) =>
                              setAiConfig((prev) => ({ ...prev, apiKey: e.target.value }))
                            }
                            placeholder="Laisser vide pour Ollama / LM Studio"
                            className="w-full rounded-lg border border-white/10 bg-[#11161F] px-2.5 py-1.5 font-mono text-xs text-[#F3EFE6] focus:border-[#D4AF5F]/60 focus:outline-none"
                          />
                          {aiConfig.apiKey && (
                            <button
                              type="button"
                              onClick={() => setAiConfig((prev) => ({ ...prev, apiKey: '' }))}
                              aria-label="Effacer la clé API enregistrée"
                              data-tooltip="Effacer la clé API de ce navigateur"
                              className="pressable inline-flex h-[32px] shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-[#11161F] px-2 text-[#9AA5B4] hover:border-[#E5534B]/45 hover:text-[#F27972]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </label>
                      <button
                        type="button"
                        onClick={handleTestAiConnection}
                        disabled={aiTesting || bridgeStatus?.mode === 'static-web'}
                        className="pressable inline-flex h-[32px] cursor-pointer items-center gap-1.5 rounded-lg border border-[#D4AF5F]/40 bg-[#D4AF5F]/14 px-3 text-xs font-medium text-[#D4AF5F] hover:bg-[#D4AF5F]/22 disabled:opacity-50"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${aiTesting ? 'animate-spin' : ''}`} />
                        <span>{aiTesting ? 'Test…' : 'Détecter les modèles'}</span>
                      </button>
                    </div>

                    {aiTestMsg && (
                      <p
                        className={`mt-2 text-[11px] ${
                          aiTestMsg.ok ? 'text-[#2EC486]' : 'text-[#F27972]'
                        }`}
                      >
                        {aiTestMsg.text}
                      </p>
                    )}

                    {detectedModels.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {detectedModels.slice(0, 10).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setAiConfig((prev) => ({ ...prev, model: m }))}
                            className={`cursor-pointer rounded-md border px-2 py-0.5 font-mono text-[10px] ${
                              aiConfig.model === m
                                ? 'border-[#2EC486]/50 bg-[#2EC486]/15 text-[#2EC486]'
                                : 'border-white/10 bg-[#11161F] text-[#9AA5B4] hover:text-[#F3EFE6]'
                            }`}
                          >
                            {m}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Real-time Analysis Prompt */}
                  <div className="rounded-xl border border-white/10 bg-[#0A0D12]/70 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-[#2EC486]">
                        2. Analyse IA sur les données temps réel ({refRecord.currencyCode}
                        {selectedTarget ? ` → ${selectedTarget.currencyCode}` : ''})
                      </span>
                      <span className="font-mono text-[10px] text-[#9AA5B4]">
                        PPA + Macro + DTS + Or/BTC injectés
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {QUICK_AI_PROMPTS.map((q) => (
                        <button
                          key={q.label}
                          type="button"
                          onClick={() => setAiPrompt(q.prompt)}
                          className="pressable cursor-pointer rounded-md border border-white/10 bg-[#11161F] px-2 py-1 text-[11px] text-[#9AA5B4] hover:border-[#D4AF5F]/40 hover:text-[#F3EFE6]"
                        >
                          {q.label}
                        </button>
                      ))}
                    </div>

                    <textarea
                      rows={3}
                      value={aiPrompt}
                      onChange={(e) => setAiPrompt(e.target.value)}
                      className="mt-2 w-full rounded-lg border border-white/10 bg-[#11161F] p-2.5 text-xs text-[#F3EFE6] focus:border-[#D4AF5F]/60 focus:outline-none"
                    />

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => copyText('ai-ctx', liveAiContext)}
                        className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-[#9AA5B4] hover:text-[#D4AF5F]"
                      >
                        {copiedId === 'ai-ctx' ? (
                          <Check className="h-3.5 w-3.5 text-[#2EC486]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {copiedId === 'ai-ctx'
                            ? 'Contexte live copié !'
                            : 'Copier le contexte live seul'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={handleRunAiAnalysis}
                        disabled={aiRunning}
                        className="pressable inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#D4AF5F] px-3.5 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-[#DFBE73] disabled:opacity-50"
                      >
                        {aiRunning ? (
                          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Send className="h-3.5 w-3.5" />
                        )}
                        <span>{aiRunning ? 'Analyse en cours…' : 'Lancer l’analyse IA'}</span>
                      </button>
                    </div>

                    {aiError && (
                      <div className="mt-2.5 rounded-lg border border-[#E5534B]/40 bg-[#E5534B]/12 p-2.5 text-[11px] text-[#F27972]">
                        {aiError}
                      </div>
                    )}

                    {aiResponse && (
                      <div className="mt-3 rounded-lg border border-[#2EC486]/30 bg-[#11161F] p-3">
                        <div className="mb-2 flex items-center justify-between gap-2 border-b border-white/10 pb-1.5">
                          <span className="flex items-center gap-1.5 text-[11px] font-medium text-[#2EC486]">
                            <Sparkles className="h-3.5 w-3.5" />
                            <span>Réponse ({aiConfig.model})</span>
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => copyText('ai-resp', aiResponse)}
                              className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-[#9AA5B4] hover:text-[#F3EFE6]"
                            >
                              {copiedId === 'ai-resp' ? (
                                <Check className="h-3 w-3 text-[#2EC486]" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                              <span>{copiedId === 'ai-resp' ? 'Copié' : 'Copier'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={handleOpenInObsidian}
                              className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-[#D4AF5F] hover:underline"
                            >
                              <BookMarked className="h-3 w-3" />
                              <span>Envoyer vers Obsidian</span>
                            </button>
                          </div>
                        </div>
                        <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap font-sans text-xs leading-relaxed text-[#F3EFE6]/95">
                          {aiResponse}
                        </pre>
                      </div>
                    )}
                  </div>
                </>
              )}

              {tab === 'mcp' && (
                <>
                  {/* MCP Server Config (6 ready-to-copy client profiles) */}
                  <div className="rounded-xl border border-white/10 bg-[#0A0D12]/70 p-3.5">
                    <div>
                      <div className="font-medium text-[#D4AF5F]">
                        Serveur MCP Vitruve (6 outils + 2 ressources temps réel)
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#9AA5B4]">
                        Choisis ton outil ci-dessous pour copier la configuration exacte prête à
                        coller (OpenCode, Hermes, Strata, Pyrome, Magnitude, Claude, Cursor, OpenWebUI).
                      </p>
                    </div>

                    <div className="mt-2.5 flex flex-wrap gap-1">
                      {(
                        [
                          { id: 'claude' as McpTarget, label: 'Claude / Cursor / Antigravity' },
                          { id: 'opencode' as McpTarget, label: 'OpenCode' },
                          { id: 'hermes' as McpTarget, label: 'Hermes' },
                          { id: 'strata' as McpTarget, label: 'Strata' },
                          { id: 'pyrome' as McpTarget, label: 'Pyrome' },
                          { id: 'magnitude' as McpTarget, label: 'Magnitude' },
                          { id: 'http' as McpTarget, label: 'OpenWebUI / HTTP' },
                        ] as const
                      ).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setMcpTarget(item.id)}
                          className={`pressable cursor-pointer rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                            mcpTarget === item.id
                              ? 'border-[#D4AF5F]/55 bg-[#D4AF5F]/18 text-[#D4AF5F]'
                              : 'border-white/10 bg-[#11161F] text-[#9AA5B4] hover:border-[#D4AF5F]/35 hover:text-[#F3EFE6]'
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>

                    <div className="relative mt-2.5">
                      <div className="mb-1 text-[10px] text-[#9AA5B4]">
                        {mcpSnippets[mcpTarget].title}
                      </div>
                      <pre className="overflow-x-auto rounded-lg border border-white/10 bg-[#11161F] p-3 font-mono text-[11px] leading-relaxed text-[#F3EFE6]">
                        {mcpSnippets[mcpTarget].code}
                      </pre>
                      <button
                        type="button"
                        onClick={() => copyText('mcp-cfg', mcpSnippets[mcpTarget].code)}
                        className="pressable absolute right-2 top-6 inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/15 bg-[#0A0D12]/90 px-2 py-1 text-[10px] font-medium text-[#D4AF5F] hover:border-[#D4AF5F]/50"
                      >
                        {copiedId === 'mcp-cfg' ? (
                          <Check className="h-3 w-3 text-[#2EC486]" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>{copiedId === 'mcp-cfg' ? 'Copié' : 'Copier'}</span>
                      </button>
                    </div>

                    <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[10px] text-[#9AA5B4]">
                      {[
                        'vitruve_country_profile',
                        'vitruve_ppa_ranking',
                        'vitruve_macro_regimes',
                        'vitruve_sdr_ranking',
                        'vitruve_commodities_market',
                        'vitruve_obsidian_note',
                      ].map((tool) => (
                        <span
                          key={tool}
                          className="rounded border border-white/10 bg-[#11161F] px-1.5 py-0.5 text-[#8AB8FF]"
                        >
                          {tool}
                        </span>
                      ))}
                    </div>
                  </div>

                  {/* CLI Section */}
                  <div className="rounded-xl border border-white/10 bg-[#0A0D12]/70 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-medium text-[#2EC486]">
                        CLI Vitruve (`npm run cli` ou `vitruve` après `npm link`)
                      </div>
                      <button
                        type="button"
                        onClick={() => copyText('cli-cmds', cliSnippet)}
                        className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-[#D4AF5F] hover:underline"
                      >
                        {copiedId === 'cli-cmds' ? (
                          <Check className="h-3 w-3 text-[#2EC486]" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>{copiedId === 'cli-cmds' ? 'Copié' : 'Copier les commandes'}</span>
                      </button>
                    </div>
                    <pre className="mt-2 overflow-x-auto rounded-lg border border-white/10 bg-[#11161F] p-3 font-mono text-[11px] leading-relaxed text-[#F3EFE6]/90">
                      {cliSnippet}
                    </pre>
                  </div>

                  {/* Obsidian 1-click export */}
                  <div className="rounded-xl border border-[#D4AF5F]/25 bg-[#0A0D12]/70 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 font-medium text-[#F3EFE6]">
                          <BookMarked className="h-4 w-4 text-[#D4AF5F]" />
                          <span>
                            Export Obsidian · {obsidianTarget.countryNameFr} (
                            {obsidianTarget.currencyCode})
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#9AA5B4]">
                          Note Markdown complète avec frontmatter YAML, PPA, régime macro, PIB
                          trimestriel, DTS FMI, dette publique et CRS/FATCA.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={handleOpenInObsidian}
                          className="pressable inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#D4AF5F] px-3 py-1.5 text-[11px] font-semibold text-[#0A0D12] hover:bg-[#DFBE73]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>Ouvrir dans Obsidian</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleDownloadObsidianNote}
                          className="pressable inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-[#11161F] px-2.5 py-1.5 text-[11px] font-medium text-[#F3EFE6] hover:border-[#D4AF5F]/45"
                        >
                          <Download className="h-3.5 w-3.5 text-[#D4AF5F]" />
                          <span>Télécharger .md</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => copyText('obs-md', obsidianMarkdown)}
                          className="pressable inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-[#11161F] px-2.5 py-1.5 text-[11px] font-medium text-[#9AA5B4] hover:border-[#D4AF5F]/45 hover:text-[#F3EFE6]"
                        >
                          {copiedId === 'obs-md' ? (
                            <Check className="h-3.5 w-3.5 text-[#2EC486]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>{copiedId === 'obs-md' ? 'Copié' : 'Copier'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </>
              )}

              {tab === 'updates' && (
                <>
                  {/* Installed Version Card */}
                  <div className="rounded-xl border border-[#D4AF5F]/25 bg-[#0A0D12]/70 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-[11px] text-[#9AA5B4]">Version installée</div>
                        <div className="mt-0.5 flex items-baseline gap-2">
                          <span className="font-mono text-2xl font-bold text-[#F3EFE6]">
                            v{bridgeStatus?.version ?? '1.5.0'}
                          </span>
                          <span className="font-mono text-[11px] text-[#9AA5B4]">
                            {bridgeStatus?.releasedAt ?? '2026-12-26'} · canal{' '}
                            {bridgeStatus?.channel ?? 'stable'}
                          </span>
                        </div>
                        <div className="mt-1 font-mono text-[11px] text-[#9AA5B4]">
                          {bridgeStatus?.git.isGitRepo
                            ? `Mode local Git (${bridgeStatus.git.branch} · #${bridgeStatus.git.commit}) — mise à jour auto 1-clic active`
                            : 'Mode local / bureau — vérification GitHub Releases ou manifeste distant'}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {import.meta.env.VITE_VITRUVE_DEV_TOOLS === 'true' && (
                          <button
                            type="button"
                            onClick={onSimulateUpdatePopup}
                            data-tooltip="Afficher un aperçu du popup reçu par le client lorsqu'une mise à jour est détectée."
                            className="pressable inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-[#11161F] px-2.5 py-2 text-[11px] font-medium text-[#9AA5B4] hover:border-[#D4AF5F]/45 hover:text-[#F3EFE6]"
                          >
                            <Sparkles className="h-3.5 w-3.5 text-[#D4AF5F]" />
                            <span>Tester le popup</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleCheckUpdates}
                          disabled={checkingUpdate || bridgeStatus?.mode === 'static-web'}
                          className="pressable inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#D4AF5F] px-3.5 py-2 text-xs font-semibold text-[#0A0D12] hover:bg-[#DFBE73] disabled:opacity-50"
                        >
                          <RefreshCw className={`h-3.5 w-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
                          <span>
                            {checkingUpdate ? 'Vérification…' : 'Vérifier les mises à jour'}
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* Configurable Source for Developer Releases (triggers local popup on new version) */}
                    <div className="mt-3 grid grid-cols-1 gap-2 border-t border-white/10 pt-3 sm:grid-cols-2">
                      <label className="block">
                        <span className="text-[11px] text-[#9AA5B4]">
                          Dépôt GitHub (public ou privé : owner/vitruve-ppa)
                        </span>
                        <input
                          type="text"
                          value={updateSource.githubRepo}
                          onChange={(e) =>
                            setUpdateSource((prev) => ({ ...prev, githubRepo: e.target.value }))
                          }
                          placeholder="owner/vitruve-ppa"
                          className="mt-1 w-full rounded-lg border border-white/10 bg-[#11161F] px-2.5 py-1.5 font-mono text-xs text-[#F3EFE6] focus:border-[#D4AF5F]/60 focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] text-[#9AA5B4]">
                          Jeton GitHub (optionnel · lecture seule si dépôt privé)
                        </span>
                        <div className="mt-1 flex items-center gap-1.5">
                          <input
                            type="password"
                            value={updateSource.githubToken}
                            onChange={(e) =>
                              setUpdateSource((prev) => ({ ...prev, githubToken: e.target.value }))
                            }
                            placeholder="github_pat_… (session uniquement, effacé à la fermeture)"
                            className="w-full rounded-lg border border-white/10 bg-[#11161F] px-2.5 py-1.5 font-mono text-xs text-[#F3EFE6] focus:border-[#D4AF5F]/60 focus:outline-none"
                          />
                          {updateSource.githubToken && (
                            <button
                              type="button"
                              onClick={() =>
                                setUpdateSource((prev) => ({ ...prev, githubToken: '' }))
                              }
                              aria-label="Effacer le jeton GitHub enregistré"
                              data-tooltip="Effacer le jeton GitHub de ce navigateur"
                              className="pressable inline-flex h-[32px] shrink-0 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-[#11161F] px-2 text-[#9AA5B4] hover:border-[#E5534B]/45 hover:text-[#F27972]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </label>
                      <label className="block sm:col-span-2">
                        <span className="text-[11px] text-[#9AA5B4]">
                          Ou URL directe d&apos;un manifeste `version.json` (déclenche le popup local dès que la version augmente)
                        </span>
                        <input
                          type="text"
                          value={updateSource.manifestUrl}
                          onChange={(e) =>
                            setUpdateSource((prev) => ({ ...prev, manifestUrl: e.target.value }))
                          }
                          placeholder="https://monsite.com/vitruve/version.json"
                          className="mt-1 w-full rounded-lg border border-white/10 bg-[#11161F] px-2.5 py-1.5 font-mono text-xs text-[#F3EFE6] focus:border-[#D4AF5F]/60 focus:outline-none"
                        />
                      </label>
                    </div>

                    {updateError && (
                      <div className="mt-3 rounded-lg border border-[#E5534B]/40 bg-[#E5534B]/12 p-2.5 text-[11px] text-[#F27972]">
                        {updateError}
                      </div>
                    )}

                    {updateResult && (
                      <div
                        className={`mt-3 rounded-lg border p-3 ${
                          updateResult.updateAvailable
                            ? 'border-[#2EC486]/45 bg-[#2EC486]/10'
                            : 'border-white/10 bg-[#11161F]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="font-medium text-[#F3EFE6]">
                            {updateResult.updateAvailable
                              ? `Nouvelle version disponible : v${updateResult.latestVersion}`
                              : `Votre application est à jour (v${updateResult.currentVersion})`}
                          </div>
                          <span className="font-mono text-[10px] text-[#9AA5B4]">
                            {updateResult.sourceLabel}
                          </span>
                        </div>
                        {updateResult.releaseNotes && (
                          <pre className="mt-2 whitespace-pre-wrap font-sans text-[11px] text-[#9AA5B4]">
                            {updateResult.releaseNotes}
                          </pre>
                        )}
                        {updateResult.updateAvailable && (
                          <div className="mt-2.5 space-y-2">
                            <div className="flex flex-wrap gap-2">
                              {updateResult.canDownloadInstall && updateResult.installerAsset && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleDownloadAndInstall(updateResult.installerAsset!)
                                  }
                                  disabled={installerDownload?.state === 'downloading'}
                                  className="pressable inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#2EC486] px-3 py-1.5 text-xs font-semibold text-[#0A0D12] hover:opacity-90 disabled:opacity-60"
                                >
                                  <Download
                                    className={`h-3.5 w-3.5 ${
                                      installerDownload?.state === 'downloading'
                                        ? 'animate-bounce'
                                        : ''
                                    }`}
                                  />
                                  <span>
                                    {installerDownload?.state === 'downloading'
                                      ? `Téléchargement… ${installerDownload.percent} %`
                                      : `Télécharger & installer (${updateResult.platformLabel ?? 'Bureau'}${
                                          updateResult.installerAsset.size > 0
                                            ? ` · ${(updateResult.installerAsset.size / 1048576).toFixed(0)} Mo`
                                            : ''
                                        })`}
                                  </span>
                                </button>
                              )}

                              {updateResult.canAutoApply && !confirmApplyUpdate && (
                                <button
                                  type="button"
                                  onClick={() => setConfirmApplyUpdate(true)}
                                  disabled={applyingUpdate}
                                  className={`pressable inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50 ${
                                    updateResult.canDownloadInstall
                                      ? 'border border-white/15 bg-[#0A0D12] text-[#F3EFE6] hover:border-[#2EC486]/50'
                                      : 'bg-[#2EC486] text-[#0A0D12] hover:opacity-90'
                                  }`}
                                >
                                  <RefreshCw
                                    className={`h-3.5 w-3.5 ${applyingUpdate ? 'animate-spin' : ''}`}
                                  />
                                  <span>
                                    {applyingUpdate
                                      ? 'Mise à jour Git…'
                                      : updateResult.canDownloadInstall
                                        ? 'Ou mettre à jour via Git'
                                        : 'Installer la mise à jour automatiquement'}
                                  </span>
                                </button>
                              )}

                              {updateResult.canAutoApply && confirmApplyUpdate && (
                                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#D4AF5F]/45 bg-[#D4AF5F]/12 px-2.5 py-1.5">
                                  <span className="text-[11px] text-[#F3EFE6]">
                                    Confirmer le git pull &amp; build local ?
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setConfirmApplyUpdate(false);
                                      void handleApplyUpdate();
                                    }}
                                    disabled={applyingUpdate}
                                    className="pressable cursor-pointer rounded-md bg-[#2EC486] px-2.5 py-1 text-[11px] font-semibold text-[#0A0D12]"
                                  >
                                    Confirmer
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmApplyUpdate(false)}
                                    className="cursor-pointer rounded-md border border-white/15 px-2 py-1 text-[11px] text-[#9AA5B4] hover:text-[#F3EFE6]"
                                  >
                                    Annuler
                                  </button>
                                </div>
                              )}

                              {isSafeHttpsUrl(updateResult.releasePageUrl ?? updateResult.downloadUrl) && (
                                <a
                                  href={(updateResult.releasePageUrl ?? updateResult.downloadUrl)!}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4AF5F]/35 bg-[#D4AF5F]/10 px-2.5 py-1.5 text-xs font-medium text-[#D4AF5F] hover:bg-[#D4AF5F]/20"
                                >
                                  <span>Page GitHub</span>
                                  <ExternalLink className="h-3 w-3" />
                                </a>
                              )}
                            </div>

                            {/* Live Installer Download Progress / Launch Status */}
                            {installerDownload && installerDownload.state !== 'idle' && (
                              <div className="rounded-lg border border-white/10 bg-[#0A0D12]/80 p-2.5">
                                {installerDownload.state === 'downloading' && (
                                  <>
                                    <div className="flex items-center justify-between gap-2 text-[11px]">
                                      <span className="truncate font-mono text-[#F3EFE6]">
                                        {installerDownload.assetName}
                                      </span>
                                      <span className="shrink-0 font-mono font-semibold tabular-nums text-[#2EC486]">
                                        {installerDownload.percent} % ·{' '}
                                        {(installerDownload.downloadedBytes / 1048576).toFixed(1).replace('.', ',')}
                                        {installerDownload.totalBytes > 0
                                          ? ` / ${(installerDownload.totalBytes / 1048576).toFixed(1).replace('.', ',')} Mo`
                                          : ' Mo'}
                                      </span>
                                    </div>
                                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                                      <div
                                        className="h-full rounded-full bg-[#2EC486] transition-all duration-200"
                                        style={{ width: `${Math.max(4, installerDownload.percent)}%` }}
                                      />
                                    </div>
                                  </>
                                )}
                                {(installerDownload.state === 'ready' ||
                                  installerDownload.state === 'launched') && (
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                    <div className="min-w-0">
                                      <div className="font-semibold text-[#2EC486]">
                                        {installerDownload.state === 'launched'
                                          ? 'Installeur téléchargé et lancé automatiquement !'
                                          : 'Installeur téléchargé et prêt !'}
                                      </div>
                                      {installerDownload.filePath && (
                                        <div className="truncate font-mono text-[10px] text-[#9AA5B4]">
                                          {installerDownload.filePath}
                                        </div>
                                      )}
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => void handleRelaunchInstaller()}
                                      className="pressable shrink-0 cursor-pointer rounded-md border border-[#2EC486]/45 bg-[#2EC486]/15 px-2.5 py-1 text-[11px] font-semibold text-[#2EC486] hover:bg-[#2EC486]/25"
                                    >
                                      Relancer l&apos;installeur
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {applyOutput && (
                      <div className="mt-3 rounded-lg border border-[#2EC486]/40 bg-[#11161F] p-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[#2EC486]">
                            Mise à jour appliquée !
                          </span>
                          <button
                            type="button"
                            onClick={() => window.location.reload()}
                            className="cursor-pointer rounded-md bg-[#2EC486] px-2.5 py-1 text-[11px] font-semibold text-[#0A0D12]"
                          >
                            Recharger l&apos;application
                          </button>
                        </div>
                        <pre className="mt-2 max-h-32 overflow-y-auto font-mono text-[10px] text-[#9AA5B4]">
                          {applyOutput}
                        </pre>
                      </div>
                    )}
                  </div>

                  {/* Changelog History */}
                  <div className="rounded-xl border border-white/10 bg-[#0A0D12]/70 p-4">
                    <div className="font-medium text-[#D4AF5F]">
                      Journal des versions (Changelog)
                    </div>
                    <div className="mt-2.5 space-y-2.5">
                      {(bridgeStatus?.changelog ?? []).map((entry) => (
                        <div
                          key={entry.version}
                          className="rounded-lg border border-white/10 bg-[#11161F]/80 p-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-semibold text-[#F3EFE6]">
                              v{entry.version}
                            </span>
                            <span className="font-mono text-[11px] text-[#9AA5B4]">
                              {entry.date}
                            </span>
                          </div>
                          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[11px] text-[#9AA5B4]">
                            {entry.highlights.map((h) => (
                              <li key={h}>{h}</li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {tab === 'feedback' && (
                <FeedbackRoadmapTab
                  appVersion={bridgeStatus?.version ?? '1.9.0'}
                  runtimeMode={bridgeStatus?.mode ?? 'static-web'}
                  githubRepo={bridgeStatus?.githubRepo ?? 'Mach-shaman/Vitruve-PPA-mondiale'}
                  refRecord={refRecord}
                  selectedTarget={selectedTarget}
                />
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
