import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  Camera,
  Download,
  ExternalLink,
  Globe2,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  BtcSort,
  CameraPreset,
  CatalogScope,
  CommoditiesDataset,
  CommodityPeriodPreset,
  InflationStrategy,
  MacroRegimeDataset,
  MoodState,
  PanelView,
  PpaDataset,
  RankingFilter,
  RankingSort,
  RealityHolding,
  RealityPeriod,
  ThemeMode,
} from './types/ppa';
import {
  fetchOecdPpaDataset,
  getInitialSnapshotDataset,
} from './services/oecdPpaService';
import {
  computeInflationErosion,
  fetchWorldBankCpiDataset,
  getInitialCpiDataset,
  type CpiDatasetResult,
} from './services/inflationService';
import {
  computeCommodityChange,
  fetchCommoditiesDataset,
  getInitialCommoditiesDataset,
} from './services/commoditiesService';
import {
  fetchMacroRegimeDataset,
  getInitialMacroRegimeDataset,
} from './services/macroRegimeService';
import {
  fetchLiveTaxCbdcDataset,
  getInitialLiveTaxCbdcDataset,
  type LiveTaxCbdcDataset,
} from './services/taxRatesService';
import {
  computeBtcComparisons,
  computeGlobalRefScore,
  computeRankings,
  filterAndSortRankings,
  formatSignedPct,
  getDisplayCode,
  getMoodFromScore,
  getSphereSigle,
  getSurvivalFactor,
} from './utils/ppaCalculations';
import { computeRealitySnapshot } from './utils/realityCalculator';
import { getCountryLatLon } from './data/countryCoords';
import { getCountryCbdcInfo } from './data/cbdcData';
import { getCountryTaxInfo } from './data/globalTaxData';
import {
  matchesTaxTransparencyFilter,
  type TaxTransparencyFilter,
} from './data/taxTransparency';
import { soundEngine } from './utils/soundEngine';
import { TopCommandBar, LiveSyncBanner } from './components/TopCommandBar';
import { RankingPanel } from './components/RankingPanel';
import { RealityPanel } from './components/RealityPanel';
import { BtcComparisonPanel } from './components/BtcComparisonPanel';
import { InflationErosionPanel } from './components/InflationErosionPanel';
import { CommoditiesPanel } from './components/CommoditiesPanel';
import { TaxPanel } from './components/TaxPanel';
import { CbdcPanel } from './components/CbdcPanel';
import { CurrencyDetailDrawer } from './components/CurrencyDetailDrawer';
import { MethodModal } from './components/MethodModal';
import {
  ConnectUpdateModal,
  type HubTab,
  type UpdateCheckResult,
} from './components/ConnectUpdateModal';
import { VitruvianScene3D } from './components/VitruvianScene3D';

type TelemetryMode = 'live' | 'simulate';

const CAMERA_PRESETS: Array<{ id: CameraPreset; label: string }> = [
  { id: 'vitruve', label: 'Globe' },
  { id: 'neurones', label: 'Astrolabe' },
  { id: 'visage', label: 'Focus pays' },
];

const SIM_PRESETS = [
  { label: '-100%', value: -100 },
  { label: '-50%', value: -50 },
  { label: '0%', value: 0 },
  { label: '+25%', value: 25 },
  { label: '+75%', value: 75 },
];

export default function App() {
  const [dataset, setDataset] = useState<PpaDataset>(() => getInitialSnapshotDataset());
  const [cpiDataset, setCpiDataset] = useState<CpiDatasetResult>(() => getInitialCpiDataset());
  const [commoditiesDataset, setCommoditiesDataset] = useState<CommoditiesDataset>(() =>
    getInitialCommoditiesDataset()
  );
  const [macroDataset, setMacroDataset] = useState<MacroRegimeDataset>(() =>
    getInitialMacroRegimeDataset()
  );
  const [liveTaxCbdc, setLiveTaxCbdc] = useState<LiveTaxCbdcDataset>(() =>
    getInitialLiveTaxCbdcDataset()
  );
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const [catalogScope, setCatalogScope] = useState<CatalogScope>('currencies');
  const [refCountryCode, setRefCountryCode] = useState<string>('FRA');
  const [refAmount, setRefAmount] = useState<number>(1000);
  const [refAmountText, setRefAmountText] = useState<string>('1000');
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [selectedCountryCode, setSelectedCountryCode] = useState<string | null>('JPN');

  const [panelView, setPanelView] = useState<PanelView>('ppa');
  const [filter, setFilter] = useState<RankingFilter>('all');
  const [taxFilter, setTaxFilter] = useState<TaxTransparencyFilter>('all');
  const [sort, setSort] = useState<RankingSort>('power_desc');
  const [search, setSearch] = useState<string>('');
  const [btcSort, setBtcSort] = useState<BtcSort>('btc_ppa_desc');
  const [btcSearch, setBtcSearch] = useState<string>('');
  const [btcSelectedCountryCode, setBtcSelectedCountryCode] = useState<string | null>('FRA');

  // Inflation Erosion (Franc -> Euro 1999/2002 -> 2025) state
  const [inflationCountryCode, setInflationCountryCode] = useState<string>('FRA');
  const [inflationStartYear, setInflationStartYear] = useState<number>(1999);
  const [inflationPlaybackYear, setInflationPlaybackYear] = useState<number | null>(null);
  const [inflationPlaying, setInflationPlaying] = useState<boolean>(false);
  const [inflationStrategy, setInflationStrategy] = useState<InflationStrategy>('cash');

  // Commodities (IMF PCPS + Live Gold) state
  const [commodityPeriod, setCommodityPeriod] = useState<CommodityPeriodPreset>(1999);
  const [selectedCommodityId, setSelectedCommodityId] = useState<string | null>('POILBRE');

  // Reality (General Inflation: Fiat vs Gold) state
  const [realityHolding, setRealityHolding] = useState<RealityHolding>('fiat');
  const [realityPeriod, setRealityPeriod] = useState<RealityPeriod>(1999);
  const [taxSelectedCountryCode, setTaxSelectedCountryCode] = useState<string>('ARE');
  const [cbdcSelectedCountryCode, setCbdcSelectedCountryCode] = useState<string>('FRA');

  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('vitruve');
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = globalThis.localStorage?.getItem('vitruve_theme_mode_v1');
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // Ignore storage access errors
    }
    return 'dark';
  });
  const [telemetryMode, setTelemetryMode] = useState<TelemetryMode>('live');
  const [simulatedScorePct, setSimulatedScorePct] = useState<number>(30);
  const [methodOpen, setMethodOpen] = useState<boolean>(false);
  const [connectOpen, setConnectOpen] = useState<boolean>(false);
  const [connectInitialTab, setConnectInitialTab] = useState<HubTab>('ai');
  const [detectedUpdate, setDetectedUpdate] = useState<UpdateCheckResult | null>(null);
  const [updatePopupOpen, setUpdatePopupOpen] = useState<boolean>(false);

  // Silent background check for app updates on startup (+ every 4 hours)
  useEffect(() => {
    let cancelled = false;
    const checkSilent = async () => {
      try {
        let githubRepo = '';
        let githubToken = '';
        let manifestUrl = '';
        try {
          const saved = globalThis.localStorage?.getItem('vitruve_update_source_v1');
          if (saved) {
            const parsed = JSON.parse(saved) as {
              githubRepo?: string;
              githubToken?: string;
              manifestUrl?: string;
            };
            githubRepo = parsed.githubRepo ?? '';
            githubToken = parsed.githubToken ?? '';
            manifestUrl = parsed.manifestUrl ?? '';
          }
        } catch {
          // Ignore storage errors
        }
        const res = await fetch('/api/local/update/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ githubRepo, githubToken, manifestUrl }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as UpdateCheckResult;
        if (!cancelled && data.ok && data.updateAvailable) {
          setDetectedUpdate(data);
          let dismissedVersion = '';
          try {
            dismissedVersion =
              globalThis.localStorage?.getItem('vitruve_dismissed_update_v1') ?? '';
          } catch {
            // Ignore
          }
          if (dismissedVersion !== data.latestVersion) {
            setUpdatePopupOpen(true);
          }
        }
      } catch {
        // Silent in offline or static mode
      }
    };

    const startTimer = window.setTimeout(() => void checkSilent(), 2200);
    const interval = window.setInterval(() => void checkSilent(), 4 * 60 * 60 * 1000);
    return () => {
      cancelled = true;
      window.clearTimeout(startTimer);
      window.clearInterval(interval);
    };
  }, []);

  const handleDismissUpdatePopup = useCallback(
    (rememberVersion: boolean) => {
      soundEngine.playUiTick();
      setUpdatePopupOpen(false);
      if (rememberVersion && detectedUpdate && !detectedUpdate.isSimulated) {
        try {
          globalThis.localStorage?.setItem(
            'vitruve_dismissed_update_v1',
            detectedUpdate.latestVersion,
          );
        } catch {
          // Ignore
        }
      }
    },
    [detectedUpdate],
  );

  const handleSimulateUpdatePopup = useCallback(() => {
    soundEngine.playUiTick();
    setDetectedUpdate({
      ok: true,
      currentVersion: '1.5.0',
      latestVersion: '1.6.0',
      updateAvailable: true,
      gitBehindCount: 0,
      canAutoApply: false,
      releaseNotes:
        '• Nouveaux indicateurs macro temps réel et alertes de taux\n• Amélioration des connecteurs MCP, Ollama et Obsidian',
      downloadUrl: null,
      sourceLabel: 'Aperçu de notification',
      checkedAt: new Date().toISOString(),
      isSimulated: true,
    });
    setConnectOpen(false);
    setUpdatePopupOpen(true);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      globalThis.localStorage?.setItem('vitruve_theme_mode_v1', theme);
    } catch {
      // Ignore storage access errors
    }
  }, [theme]);

  const handleToggleTheme = useCallback(() => {
    soundEngine.playUiTick();
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const loadData = useCallback(async (forceRefresh = false) => {
    setIsLoading(true);
    try {
      const [liveData, liveCpi, liveCommodities, liveMacro, liveTax] = await Promise.all([
        fetchOecdPpaDataset(forceRefresh),
        fetchWorldBankCpiDataset(forceRefresh),
        fetchCommoditiesDataset(forceRefresh),
        fetchMacroRegimeDataset(forceRefresh),
        fetchLiveTaxCbdcDataset(forceRefresh),
      ]);
      setDataset(liveData);
      setCpiDataset(liveCpi);
      setCommoditiesDataset(liveCommodities);
      setMacroDataset(liveMacro);
      setLiveTaxCbdc(liveTax);
      if (forceRefresh) {
        soundEngine.playOecdSync();
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(false);
  }, [loadData]);

  const currencyRecords = useMemo(
    () => dataset.records.filter((r) => r.isPrimaryCurrencyRep),
    [dataset.records]
  );

  const visibleRecords = useMemo(
    () => (catalogScope === 'countries' ? dataset.records : currencyRecords),
    [catalogScope, dataset.records, currencyRecords]
  );

  const refRecord = useMemo(() => {
    const direct = visibleRecords.find((r) => r.countryCode === refCountryCode);
    if (direct) return direct;
    const rawCurrent = dataset.records.find((r) => r.countryCode === refCountryCode);
    if (rawCurrent) {
      const sameCurrency = visibleRecords.find((r) => r.currencyCode === rawCurrent.currencyCode);
      if (sameCurrency) return sameCurrency;
    }
    return visibleRecords[0] ?? dataset.records[0];
  }, [visibleRecords, dataset.records, refCountryCode]);

  const allRanked = useMemo(
    () => computeRankings(visibleRecords, refRecord.countryCode),
    [visibleRecords, refRecord.countryCode]
  );

  const filteredRanked = useMemo(
    () =>
      filterAndSortRankings(allRanked, filter, sort, search).filter((item) =>
        matchesTaxTransparencyFilter(item.countryCode, taxFilter)
      ),
    [allRanked, filter, taxFilter, sort, search]
  );

  const globalSummary = useMemo(
    () => computeGlobalRefScore(allRanked),
    [allRanked]
  );

  const btcComparisons = useMemo(
    () =>
      computeBtcComparisons(
        visibleRecords,
        refRecord.countryCode,
        dataset.btc,
        btcSort,
        btcSearch
      ),
    [visibleRecords, refRecord.countryCode, dataset.btc, btcSort, btcSearch]
  );

  const selectedBtcItem = useMemo(
    () =>
      btcSelectedCountryCode
        ? btcComparisons.find((i) => i.record.countryCode === btcSelectedCountryCode) ?? null
        : null,
    [btcComparisons, btcSelectedCountryCode]
  );

  // Keep selectedCountryCode valid when switching reference or scope
  const selectedTarget = useMemo(() => {
    if (!selectedCountryCode || selectedCountryCode === refRecord.countryCode) {
      return null;
    }
    return allRanked.find((r) => r.countryCode === selectedCountryCode) ?? null;
  }, [allRanked, refRecord.countryCode, selectedCountryCode]);

  const inflationRecord = useMemo(
    () =>
      dataset.records.find((r) => r.countryCode === inflationCountryCode) ?? refRecord,
    [dataset.records, inflationCountryCode, refRecord]
  );

  const inflationAnalysis = useMemo(
    () =>
      computeInflationErosion({
        record: inflationRecord,
        cpiByCountry: cpiDataset.byCountry,
        initialAmount: refAmount,
        startYear: inflationStartYear,
        playbackYear: inflationPlaybackYear,
        btc: dataset.btc,
        liveGoldSpotUsd: commoditiesDataset.goldSpotUsd,
      }),
    [
      inflationRecord,
      cpiDataset.byCountry,
      refAmount,
      inflationStartYear,
      inflationPlaybackYear,
      dataset.btc,
      commoditiesDataset.goldSpotUsd,
    ]
  );

  const selectedCommodity = useMemo(
    () =>
      selectedCommodityId
        ? commoditiesDataset.records.find((r) => r.id === selectedCommodityId) ?? null
        : commoditiesDataset.records.find((r) => r.id === 'PALLFNF') ?? null,
    [commoditiesDataset.records, selectedCommodityId]
  );

  const refOfficialInflationForCommodityPeriod = useMemo(() => {
    if (commodityPeriod === '1y') return null;
    const analysisForRef = computeInflationErosion({
      record: refRecord,
      cpiByCountry: cpiDataset.byCountry,
      initialAmount: 1000,
      startYear: commodityPeriod,
      playbackYear: null,
      btc: dataset.btc,
    });
    return analysisForRef ? analysisForRef.activePoint.cumulativeInflationPct : null;
  }, [commodityPeriod, refRecord, cpiDataset.byCountry, dataset.btc]);

  const realitySnapshot = useMemo(
    () =>
      computeRealitySnapshot({
        record: refRecord,
        cpiByCountry: cpiDataset.byCountry,
        commodities: commoditiesDataset,
        refAmount,
        period: realityPeriod,
        holding: realityHolding,
      }),
    [refRecord, cpiDataset.byCountry, commoditiesDataset, refAmount, realityPeriod, realityHolding]
  );

  // Temporal playback animation (1999/2002 -> 2025) driving Vitruve 3D mood year by year
  useEffect(() => {
    if (!inflationPlaying || !inflationAnalysis) return;
    const pts = inflationAnalysis.points;
    if (pts.length < 2) {
      setInflationPlaying(false);
      return;
    }
    const timer = window.setInterval(() => {
      setInflationPlaybackYear((prev) => {
        const current = prev ?? pts[0].year;
        const idx = pts.findIndex((p) => p.year >= current);
        if (idx === -1 || idx >= pts.length - 1) {
          setInflationPlaying(false);
          return pts[pts.length - 1].year;
        }
        soundEngine.playUiTick();
        return pts[idx + 1].year;
      });
    }, 240);
    return () => window.clearInterval(timer);
  }, [inflationPlaying, inflationAnalysis]);

  const handleToggleInflationPlay = useCallback(() => {
    if (!inflationAnalysis) return;
    if (inflationPlaying) {
      setInflationPlaying(false);
      return;
    }
    setTelemetryMode('live');
    setInflationPlaybackYear(inflationAnalysis.startYear);
    setInflationPlaying(true);
    soundEngine.playRebase();
  }, [inflationAnalysis, inflationPlaying]);

  // Include a gleaming Bitcoin (₿) orbital sphere + balanced selection of 23 economies (always including active selection!)
  const neuralCurrencies = useMemo(() => {
    const refBtcComp = btcComparisons.find(
      (i) => i.record.countryCode === refRecord.countryCode
    );
    const btcDelta = refBtcComp ? refBtcComp.fiatVsBtc1YPct : dataset.btc.change24hPct;
    const btcSphereNode = {
      currencyCode: 'BTC',
      countryCode: 'BTC',
      alpha2: 'BT',
      currencyNameFr: 'Bitcoin (Spot Live)',
      countryNameFr: 'Réseau Bitcoin',
      symbol: '₿',
      region: 'Amériques' as const,
      oecdMember: false,
      dataSource: 'oecd' as const,
      isPrimaryCurrencyRep: true,
      oecdMonthlyCplUsd: null,
      oecdMonthlyPeriod: null,
      oecdAnnualPpp: 1,
      oecdAnnualYear: '2026',
      oecdAnnualFx: 1,
      liveFxPerUsd: 1 / Math.max(dataset.btc.priceUsd, 1),
      liveCplUsd: 100,
      previousCplUsd: 100,
      oecdMomentumPct: dataset.btc.change24hPct,
      history: [],
      rank: 0,
      pouvoirDeViePct: btcDelta,
      relativePriceIndex: 100,
      equivalent1000Ref: 1000 * (1 + btcDelta / 100),
      marketCrossRate: 1 / Math.max(dataset.btc.priceUsd * refRecord.liveFxPerUsd, 1),
      pppFairCrossRate: 1,
      valuationGapPct: 0,
      deltaTrendPct: dataset.btc.change24hPct,
      mood: getMoodFromScore(btcDelta).state,
    };

    const chosen: typeof allRanked = [];
    const seen = new Set<string>();
    const pushUnique = (item: (typeof allRanked)[number] | null | undefined) => {
      if (!item || seen.has(item.countryCode) || chosen.length >= 23) return;
      seen.add(item.countryCode);
      chosen.push(item);
    };

    // Always ensure active selection is present in the 3D neural constellation
    pushUnique(selectedTarget);
    if (panelView === 'btc' && btcSelectedCountryCode) {
      pushUnique(allRanked.find((r) => r.countryCode === btcSelectedCountryCode));
    }

    // Balanced mix: top prosperous destinations + most expensive destinations + mid-tier spread
    const topSlice = allRanked.slice(0, 14);
    const bottomSlice = allRanked.slice(-6).reverse();
    for (const item of topSlice) pushUnique(item);
    for (const item of bottomSlice) pushUnique(item);
    for (const item of allRanked) pushUnique(item);

    const sphereNodes = chosen.map((item) => ({
      ...item,
      symbol: getSphereSigle(item, catalogScope),
    }));

    return [btcSphereNode, ...sphereNodes];
  }, [
    allRanked,
    btcComparisons,
    btcSelectedCountryCode,
    catalogScope,
    dataset.btc,
    panelView,
    refRecord,
    selectedTarget,
  ]);

  const handleChangeCatalogScope = useCallback(
    (nextScope: CatalogScope) => {
      if (nextScope === catalogScope) return;
      soundEngine.playUiTick();
      setCatalogScope(nextScope);
      if (nextScope === 'currencies') {
        const currentRef = dataset.records.find((r) => r.countryCode === refCountryCode);
        if (currentRef && !currentRef.isPrimaryCurrencyRep) {
          const primary = dataset.records.find(
            (r) => r.currencyCode === currentRef.currencyCode && r.isPrimaryCurrencyRep
          );
          if (primary) setRefCountryCode(primary.countryCode);
        }
        if (selectedCountryCode) {
          const currentSel = dataset.records.find((r) => r.countryCode === selectedCountryCode);
          if (currentSel && !currentSel.isPrimaryCurrencyRep) {
            setSelectedCountryCode(null);
          }
        }
      }
    },
    [catalogScope, dataset.records, refCountryCode, selectedCountryCode]
  );

  const handleChangeRefCountry = useCallback(
    (newRefCountry: string) => {
      setRefCountryCode(newRefCountry);
      setInflationCountryCode(newRefCountry);
      setInflationPlaying(false);
      setInflationPlaybackYear(null);
      setTelemetryMode('live');
      soundEngine.playRebase();
      if (selectedCountryCode === newRefCountry) {
        setSelectedCountryCode(null);
      }
    },
    [selectedCountryCode]
  );

  const handleChangeRefAmountText = useCallback((text: string) => {
    setRefAmountText(text);
    const cleaned = text.replace(/\s+/g, '').replace(',', '.');
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed) && parsed > 0) {
      setRefAmount(Math.min(100_000_000, parsed));
    }
  }, []);

  const handleChangeRefAmountPreset = useCallback((val: number) => {
    setRefAmount(val);
    setRefAmountText(String(Math.round(val)));
    soundEngine.playUiTick();
  }, []);

  const handleToggleMute = useCallback(() => {
    const nextMuted = soundEngine.toggleMute();
    setIsMuted(nextMuted);
  }, []);

  const handleSelectCountry = useCallback(
    (countryCode: string) => {
      setTelemetryMode('live');
      if (countryCode === 'BTC') {
        setPanelView('btc');
        setBtcSelectedCountryCode(refRecord.countryCode);
        soundEngine.playRebase();
        return;
      }
      if (panelView === 'inflation') {
        setInflationCountryCode(countryCode);
        setInflationPlaying(false);
        setInflationPlaybackYear(null);
        soundEngine.playRebase();
        return;
      }
      if (panelView === 'btc') {
        const btcItem = btcComparisons.find((i) => i.record.countryCode === countryCode);
        setBtcSelectedCountryCode((prev) => {
          if (prev === countryCode) {
            soundEngine.playUiTick();
            return null;
          }
          if (btcItem) {
            soundEngine.playNeuronSelect(
              btcSort === 'btc_ppa_desc' ? btcItem.btcLivingPowerVsRefPct : btcItem.fiatVsBtc1YPct
            );
          }
          return countryCode;
        });
        return;
      }
      const item = allRanked.find((r) => r.countryCode === countryCode);
      setSelectedCountryCode((prev) => {
        if (prev === countryCode) {
          soundEngine.playUiTick();
          return null;
        }
        if (item) {
          soundEngine.playNeuronSelect(item.pouvoirDeViePct);
        }
        return countryCode;
      });
    },
    [allRanked, btcComparisons, btcSort, panelView, refRecord.countryCode]
  );

  // Compute the active score driving the 3D Vitruvian Being of Light's mood & neural network
  const activeMoodScorePct = useMemo(() => {
    if (telemetryMode === 'simulate') return simulatedScorePct;
    if (panelView === 'reality') {
      return realityHolding === 'gold'
        ? Math.min(100, realitySnapshot.goldPowerChangeGeneralPct)
        : realitySnapshot.fiatPowerChangeGeneralPct;
    }
    if (panelView === 'commodities' && selectedCommodity) {
      return computeCommodityChange(selectedCommodity, commodityPeriod).fiatPowerChangePct;
    }
    if (panelView === 'inflation' && inflationAnalysis) {
      const pt = inflationAnalysis.activePoint;
      if (inflationStrategy === 'livretA') return pt.livretARealChangePct;
      if (inflationStrategy === 'gold') return pt.goldRealChangePct;
      if (inflationStrategy === 'btc') return Math.min(100, inflationAnalysis.btcRealChangePct);
      return pt.cashRealChangePct;
    }
    if (panelView === 'btc' && selectedBtcItem) {
      if (btcSort === 'vs_btc_1y_desc') return selectedBtcItem.fiatVsBtc1YPct;
      if (btcSort === 'vs_btc_2021_desc') return selectedBtcItem.fiatVsBtcSince2021Pct;
      return selectedBtcItem.btcLivingPowerVsRefPct;
    }
    if (selectedTarget) return selectedTarget.pouvoirDeViePct;
    return globalSummary.avgPouvoirDeViePct;
  }, [
    telemetryMode,
    simulatedScorePct,
    panelView,
    realityHolding,
    realitySnapshot.goldPowerChangeGeneralPct,
    realitySnapshot.fiatPowerChangeGeneralPct,
    selectedCommodity,
    commodityPeriod,
    inflationAnalysis,
    inflationStrategy,
    selectedBtcItem,
    btcSort,
    selectedTarget,
    globalSummary.avgPouvoirDeViePct,
  ]);

  const activeMood = useMemo(
    () => getMoodFromScore(activeMoodScorePct),
    [activeMoodScorePct]
  );

  const survivalFactor = useMemo(
    () => getSurvivalFactor(activeMoodScorePct),
    [activeMoodScorePct]
  );

  const lastMoodRef = useRef<MoodState>(activeMood.state);
  useEffect(() => {
    if (activeMood.state !== lastMoodRef.current) {
      lastMoodRef.current = activeMood.state;
      soundEngine.playMoodShift(activeMood.state);
    }
  }, [activeMood.state]);

  // Continuous crackling campfire loop while the survival brazier burns (-65% -> -100%)
  useEffect(() => {
    soundEngine.setCampfireIntensity(survivalFactor);
  }, [survivalFactor]);

  useEffect(() => {
    return () => {
      soundEngine.setCampfireIntensity(0);
    };
  }, []);

  const activeContextLabel = useMemo(() => {
    if (telemetryMode === 'simulate') {
      return 'Simulation choc pouvoir d’achat';
    }
    if (panelView === 'reality') {
      return realityHolding === 'gold'
        ? `Réalité en Or (XAU) · Inflation générale (${realityPeriod}→${realitySnapshot.latestYear})`
        : `Réalité en ${refRecord.currencyCode} · Inflation générale (${realityPeriod}→${realitySnapshot.latestYear})`;
    }
    if (panelView === 'commodities' && selectedCommodity) {
      const pTxt = commodityPeriod === '1y' ? 'sur 1 an' : `depuis ${commodityPeriod}`;
      return `Pouvoir d'achat face à : ${selectedCommodity.nameFr} (${pTxt})`;
    }
    if (panelView === 'inflation' && inflationAnalysis) {
      const stratLabel =
        inflationStrategy === 'cash'
          ? 'Cash 0%'
          : inflationStrategy === 'livretA'
            ? 'Livret A réel'
            : inflationStrategy === 'gold'
              ? 'Or (XAU) réel'
              : 'Bitcoin réel';
      return `Inflation ${inflationRecord.countryNameFr} (${inflationAnalysis.startYear}→${inflationAnalysis.activeYear}) · ${stratLabel}`;
    }
    if (panelView === 'tax') {
      const taxRec =
        dataset.records.find((r) => r.countryCode === taxSelectedCountryCode) ?? refRecord;
      const taxInfo = getCountryTaxInfo(taxRec.countryCode);
      return `Fiscalité · ${taxRec.countryNameFr}${taxInfo ? ` (${taxInfo.foreignIncomeLabelFr})` : ''}`;
    }
    if (panelView === 'cbdc') {
      const cbdcRec =
        dataset.records.find((r) => r.countryCode === cbdcSelectedCountryCode) ?? refRecord;
      const cbdcInfo = getCountryCbdcInfo(cbdcRec.countryCode);
      return `MNBC · ${cbdcRec.countryNameFr} (${cbdcInfo.targetBadge})`;
    }
    if (panelView === 'btc' && selectedBtcItem) {
      return `₿ BTC ↔ ${getDisplayCode(selectedBtcItem.record, catalogScope)} · ${selectedBtcItem.record.countryNameFr}`;
    }
    if (selectedTarget) {
      return `${getDisplayCode(refRecord, catalogScope)} → ${getDisplayCode(selectedTarget, catalogScope)} · ${selectedTarget.countryNameFr}`;
    }
    return `Indice moyen global · ${getDisplayCode(refRecord, catalogScope)}`;
  }, [
    telemetryMode,
    panelView,
    realityHolding,
    realityPeriod,
    realitySnapshot.latestYear,
    selectedCommodity,
    commodityPeriod,
    inflationAnalysis,
    inflationStrategy,
    inflationRecord.countryNameFr,
    taxSelectedCountryCode,
    cbdcSelectedCountryCode,
    dataset.records,
    selectedBtcItem,
    selectedTarget,
    refRecord,
    catalogScope,
  ]);

  // Geographic coordinates for the Armillary Globe auto-focus rotation
  const focusLatLon = useMemo(() => {
    if (panelView === 'tax') {
      const taxRec =
        dataset.records.find((r) => r.countryCode === taxSelectedCountryCode) ?? refRecord;
      return getCountryLatLon(taxRec.countryCode, taxRec.region);
    }
    if (panelView === 'cbdc') {
      const cbdcRec =
        dataset.records.find((r) => r.countryCode === cbdcSelectedCountryCode) ?? refRecord;
      return getCountryLatLon(cbdcRec.countryCode, cbdcRec.region);
    }
    if (panelView === 'inflation') {
      return getCountryLatLon(inflationRecord.countryCode, inflationRecord.region);
    }
    if (panelView === 'btc' && selectedBtcItem) {
      return getCountryLatLon(selectedBtcItem.record.countryCode, selectedBtcItem.record.region);
    }
    if (selectedTarget) {
      return getCountryLatLon(selectedTarget.countryCode, selectedTarget.region);
    }
    return getCountryLatLon(refRecord.countryCode, refRecord.region);
  }, [
    panelView,
    taxSelectedCountryCode,
    cbdcSelectedCountryCode,
    dataset.records,
    inflationRecord,
    selectedBtcItem,
    selectedTarget,
    refRecord,
  ]);

  return (
    <div className="flex min-h-screen flex-col bg-[#0A0D12] text-[#F3EFE6] lg:h-screen lg:overflow-hidden">
      <TopCommandBar
        records={visibleRecords}
        catalogScope={catalogScope}
        refCountryCode={refRecord.countryCode}
        onChangeRefCountry={handleChangeRefCountry}
        refAmountText={refAmountText}
        onChangeRefAmountText={handleChangeRefAmountText}
        refMacro={macroDataset.byCountry[refRecord.countryCode]}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        isMuted={isMuted}
        onToggleMute={handleToggleMute}
        isLoading={isLoading}
        onRefresh={() => {
          soundEngine.playUiTick();
          void loadData(true);
        }}
        hasUpdateAvailable={Boolean(detectedUpdate?.updateAvailable)}
        onOpenConnect={() => {
          soundEngine.playUiTick();
          setConnectInitialTab(detectedUpdate?.updateAvailable ? 'updates' : 'ai');
          setConnectOpen(true);
        }}
        onOpenMethod={() => {
          soundEngine.playUiTick();
          setMethodOpen(true);
        }}
      />

      <LiveSyncBanner meta={dataset.meta} isLoading={isLoading} />

      {/* Main Split Observatory Workspace */}
      <main className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left / Center Stage: 3D Floating Vitruvian Man + Neural Network */}
        <section
          aria-label="Observatoire 3D Homme de Vitruve et réseau de neurones"
          className="relative flex min-h-[540px] flex-1 flex-col overflow-hidden border-b border-white/10 bg-[#0A0D12] lg:min-h-0 lg:border-b-0 lg:border-r lg:border-[#D4AF5F]/15"
        >
          {/* Subtle architectural vignette */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0"
            style={{
              background: `radial-gradient(circle at 50% 48%, ${activeMood.accentHex}14 0%, rgba(10,13,18,0) 62%)`,
              transition: 'background 500ms ease',
            }}
          />

          {/* 3D WebGL Canvas */}
          <div className="relative z-10 flex min-h-0 w-full flex-1">
            <VitruvianScene3D
              mood={activeMood}
              moodScorePct={activeMoodScorePct}
              survivalFactor={survivalFactor}
              theme={theme}
              focusLatLon={focusLatLon}
              currencies={neuralCurrencies}
              catalogScope={catalogScope}
              selectedCountryCode={
                panelView === 'tax'
                  ? taxSelectedCountryCode
                  : panelView === 'cbdc'
                    ? cbdcSelectedCountryCode
                    : panelView === 'btc'
                      ? (btcSelectedCountryCode ?? 'BTC')
                      : panelView === 'inflation'
                        ? inflationRecord.countryCode
                        : (selectedTarget?.countryCode ?? null)
              }
              onSelectCountry={handleSelectCountry}
              onHoverNeuron={() => soundEngine.playNeuronHover()}
              onOrbitMotion={(speed, az, intensity) =>
                soundEngine.updateOrbitAudio(speed, az, intensity)
              }
              refAmount={refAmount}
              refSymbol={refRecord.symbol}
              cameraPreset={cameraPreset}
            />
          </div>

          {/* Top-Left Floating Mood HUD */}
          <motion.div
            key={`${activeMood.state}-${activeContextLabel}`}
            initial={{ opacity: 0.85, y: -2 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, ease: [0.23, 1, 0.32, 1] }}
            className="pointer-events-none absolute left-4 top-4 z-20 max-w-[300px] rounded-2xl border border-white/10 bg-[#0A0D12]/78 px-4 py-3 backdrop-blur-md sm:left-6 sm:top-5"
          >
            <div className="flex items-center gap-2">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{
                  backgroundColor: activeMood.accentHex,
                  boxShadow: `0 0 12px ${activeMood.accentHex}`,
                }}
              />
              <span className="text-xs font-medium text-[#9AA5B4]">
                Humeur de Vitruve
              </span>
            </div>

            <div className="mt-1 flex items-baseline gap-3">
              <span className="font-[family-name:var(--font-display)] text-3xl font-semibold leading-none text-[#F3EFE6]">
                {activeMood.labelFr}
              </span>
              <span
                className="whitespace-nowrap font-mono text-xl font-semibold tabular-nums"
                style={{ color: activeMood.accentHex }}
              >
                {formatSignedPct(activeMoodScorePct)}
              </span>
            </div>

            <p className="mt-1 text-xs text-[#F3EFE6]/85">{activeContextLabel}</p>
            {(() => {
              const equiv = Math.max(0, refAmount * (1 + activeMoodScorePct / 100));
              const diff = equiv - refAmount;
              const sign = diff >= 0 ? '+' : '-';
              return (
                <p
                  className="mt-0.5 font-mono text-[11px] font-medium tabular-nums"
                  style={{ color: activeMood.accentHex }}
                >
                  {Math.round(refAmount).toLocaleString('fr-FR')} {refRecord.symbol} →{' '}
                  {Math.round(equiv).toLocaleString('fr-FR')} {refRecord.symbol} ({sign}
                  {Math.round(Math.abs(diff)).toLocaleString('fr-FR')} {refRecord.symbol})
                </p>
              );
            })()}
            <p className="mt-0.5 text-[11px] text-[#9AA5B4]">{activeMood.subtitleFr}</p>
          </motion.div>

          {/* Top-Right Camera Preset Switcher */}
          <div className="absolute right-4 top-4 z-20 flex flex-wrap items-center justify-end gap-2 sm:right-6 sm:top-5">
            <div
              className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#0A0D12]/80 p-1 backdrop-blur-md"
              role="group"
              aria-label="Angle de caméra 3D"
            >
              <Camera className="ml-1.5 mr-1 hidden h-3.5 w-3.5 text-[#D4AF5F] sm:block" />
              {CAMERA_PRESETS.map((preset) => {
                const active = cameraPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      if (cameraPreset !== preset.id) {
                        soundEngine.playCameraGlide();
                        setCameraPreset(preset.id);
                      }
                    }}
                    className={`pressable cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-[#D4AF5F] text-[#0A0D12]'
                        : 'text-[#9AA5B4] hover:bg-white/[0.06] hover:text-[#F3EFE6]'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Automatic Update Available Floating Popup (top-right below camera bar, zero HUD overlap) */}
          <AnimatePresence>
            {updatePopupOpen && detectedUpdate?.updateAvailable && (
              <motion.aside
                initial={{ opacity: 0, y: -12, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10, scale: 0.96 }}
                transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
                role="status"
                aria-live="polite"
                aria-label="Nouvelle mise à jour Vitruve disponible"
                className="absolute right-4 top-16 z-30 w-[340px] max-w-[calc(100%-2rem)] rounded-2xl border border-[#2EC486]/45 bg-[#11161F]/95 p-3.5 shadow-2xl shadow-black/75 backdrop-blur-md sm:right-6 sm:top-[68px]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#2EC486]/40 bg-[#2EC486]/14 text-[#2EC486]">
                      <Download className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold text-[#F3EFE6]">
                          Mise à jour disponible
                        </span>
                        <span className="rounded border border-[#2EC486]/45 bg-[#2EC486]/15 px-1.5 py-px font-mono text-[10px] font-semibold text-[#2EC486]">
                          v{detectedUpdate.latestVersion}
                        </span>
                      </div>
                      <div className="font-mono text-[10px] text-[#9AA5B4]">
                        Actuelle : v{detectedUpdate.currentVersion} · {detectedUpdate.sourceLabel}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDismissUpdatePopup(false)}
                    aria-label="Fermer la notification de mise à jour"
                    className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-[#9AA5B4] hover:bg-white/[0.06] hover:text-[#F3EFE6]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                {detectedUpdate.releaseNotes && (
                  <p className="mt-2.5 max-h-24 overflow-y-auto whitespace-pre-line rounded-lg border border-white/10 bg-[#0A0D12]/70 p-2 text-[11px] leading-relaxed text-[#9AA5B4]">
                    {detectedUpdate.releaseNotes}
                  </p>
                )}

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playUiTick();
                        setUpdatePopupOpen(false);
                        setConnectInitialTab('updates');
                        setConnectOpen(true);
                      }}
                      className="pressable inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#2EC486] px-3 py-1.5 text-xs font-semibold text-[#0A0D12] hover:opacity-90"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>Mettre à jour</span>
                    </button>
                    {detectedUpdate.downloadUrl && (
                      <a
                        href={detectedUpdate.downloadUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-[#0A0D12] px-2.5 py-1.5 text-[11px] text-[#F3EFE6] hover:border-[#D4AF5F]/50"
                      >
                        <span>Release</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDismissUpdatePopup(true)}
                    className="cursor-pointer text-[11px] text-[#9AA5B4] hover:text-[#F3EFE6]"
                  >
                    Plus tard
                  </button>
                </div>
              </motion.aside>
            )}
          </AnimatePresence>

          {/* Bottom Interactive Control Dock */}
          <div className="absolute bottom-4 left-4 right-4 z-20 mx-auto max-w-2xl rounded-2xl border border-[#D4AF5F]/20 bg-[#0A0D12]/82 px-3.5 py-2.5 backdrop-blur-md sm:bottom-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {/* Telemetry Source Switch: Réel OCDE vs Simulateur + Live Source Pill */}
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="flex items-center gap-1 rounded-lg bg-[#11161F] p-0.5">
                  <button
                    type="button"
                    onClick={() => setTelemetryMode('live')}
                    className={`pressable flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${
                      telemetryMode === 'live'
                        ? 'bg-[#171E2A] text-[#F3EFE6] ring-1 ring-[#D4AF5F]/40'
                        : 'text-[#9AA5B4] hover:text-[#F3EFE6]'
                    }`}
                  >
                    <Activity className="h-3.5 w-3.5 text-[#2EC486]" />
                    <span>Données OCDE</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSimulatedScorePct(Math.round(activeMoodScorePct));
                      setTelemetryMode('simulate');
                    }}
                    className={`pressable flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${
                      telemetryMode === 'simulate'
                        ? 'bg-[#171E2A] text-[#F3EFE6] ring-1 ring-[#D4AF5F]/40'
                        : 'text-[#9AA5B4] hover:text-[#F3EFE6]'
                    }`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5 text-[#D4AF5F]" />
                    <span>Simulateur d&apos;humeur</span>
                  </button>
                </div>

                {/* Live data sources status link (moved beside mood simulator) */}
                <a
                  href="https://www.oecd.org/fr/data.html"
                  target="_blank"
                  rel="noreferrer"
                  title={[
                    dataset.meta.status === 'live'
                      ? '🟢 Vert (Live) : toutes les sources (4/4) ont répondu en direct.'
                      : dataset.meta.status === 'hybrid'
                        ? '🟡 Doré (Hybride) : taux de change en direct + relais officiel intégré pour les sources lentes.'
                        : '🔵 Bleu (Hors ligne) : données officielles enregistrées localement.',
                    `• OCDE mensuel : ${dataset.meta.oecdMonthlyLive ? 'en direct' : 'relais intégré'}`,
                    `• OCDE annuel : ${dataset.meta.oecdAnnualLive ? 'en direct' : 'relais intégré'}`,
                    `• Banque Mondiale ICP : ${dataset.meta.worldBankLive ? 'en direct' : 'relais intégré'}`,
                    `• Taux spot FX : ${dataset.meta.fxLive ? 'en direct' : 'relais intégré'}`,
                    'Cliquer pour ouvrir le portail officiel oecd.org',
                  ].join('\n')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#11161F] px-2 py-1 text-[10.5px] text-[#9AA5B4] transition-colors hover:border-[#D4AF5F]/40 hover:text-[#F3EFE6]"
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      dataset.meta.status === 'live'
                        ? 'bg-[#2EC486] shadow-[0_0_8px_rgba(46,196,134,0.8)]'
                        : dataset.meta.status === 'hybrid'
                          ? 'bg-[#D4AF5F] shadow-[0_0_8px_rgba(212,175,95,0.7)]'
                          : 'bg-[#4F8FF7]'
                    }`}
                  />
                  <span className="font-mono">
                    {dataset.meta.status === 'live'
                      ? `OCDE + BM Live · ${dataset.meta.oecdMonthlyPeriod}`
                      : dataset.meta.status === 'hybrid'
                        ? `OCDE + BM + FX · ${dataset.meta.oecdAnnualYear}`
                        : `Instantané OCDE/BM · ${dataset.meta.oecdMonthlyPeriod}`}
                  </span>
                  <ExternalLink className="h-2.5 w-2.5 opacity-60" />
                </a>
              </div>

              {/* Quick action chips for Live Mode */}
              {telemetryMode === 'live' ? (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setSelectedCountryCode(null)}
                    className={`pressable flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 ${
                      selectedTarget === null
                        ? 'border-[#D4AF5F]/50 bg-[#D4AF5F]/15 text-[#D4AF5F]'
                        : 'border-white/10 bg-[#11161F] text-[#9AA5B4] hover:text-[#F3EFE6]'
                    }`}
                  >
                    <Globe2 className="h-3 w-3" />
                    <span>Global {getDisplayCode(refRecord, catalogScope)}</span>
                  </button>

                  {globalSummary.topDestination && (
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedCountryCode(globalSummary.topDestination!.countryCode)
                      }
                      className={`pressable cursor-pointer rounded-md border px-2 py-1 font-mono tabular-nums ${
                        selectedTarget?.countryCode === globalSummary.topDestination.countryCode
                          ? 'border-[#2EC486]/60 bg-[#2EC486]/15 text-[#2EC486]'
                          : 'border-white/10 bg-[#11161F] text-[#9AA5B4] hover:border-[#2EC486]/40 hover:text-[#2EC486]'
                      }`}
                    >
                      Max {getDisplayCode(globalSummary.topDestination, catalogScope)}{' '}
                      {formatSignedPct(globalSummary.topDestination.pouvoirDeViePct)}
                    </button>
                  )}

                  {globalSummary.toughestDestination && (
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedCountryCode(globalSummary.toughestDestination!.countryCode)
                      }
                      className={`pressable cursor-pointer rounded-md border px-2 py-1 font-mono tabular-nums ${
                        selectedTarget?.countryCode ===
                        globalSummary.toughestDestination.countryCode
                          ? 'border-[#E5534B]/60 bg-[#E5534B]/15 text-[#F27972]'
                          : 'border-white/10 bg-[#11161F] text-[#9AA5B4] hover:border-[#E5534B]/40 hover:text-[#F27972]'
                      }`}
                    >
                      Min {getDisplayCode(globalSummary.toughestDestination, catalogScope)}{' '}
                      {formatSignedPct(globalSummary.toughestDestination.pouvoirDeViePct)}
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-1">
                  {SIM_PRESETS.map((p) => (
                    <button
                      key={p.value}
                      type="button"
                      onClick={() => setSimulatedScorePct(p.value)}
                      className={`pressable cursor-pointer rounded-md px-2 py-0.5 font-mono text-[11px] tabular-nums ${
                        simulatedScorePct === p.value
                          ? 'bg-[#D4AF5F] text-[#0A0D12]'
                          : 'bg-[#11161F] text-[#9AA5B4] hover:text-[#F3EFE6]'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Interactive Slider when Simulator is active */}
            <AnimatePresence initial={false}>
              {telemetryMode === 'simulate' && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                  className="overflow-hidden"
                >
                  <div className="mt-2.5 flex items-center gap-3 border-t border-white/10 pt-2.5">
                    <span className="font-mono text-[11px] tabular-nums text-[#D94A2B]">-100%</span>
                    <input
                      type="range"
                      min={-100}
                      max={100}
                      step={1}
                      value={simulatedScorePct}
                      onChange={(e) => setSimulatedScorePct(Number(e.target.value))}
                      aria-label="Simuler une variation du pouvoir d'achat de -100% à +100%"
                      className="vitruve-slider flex-1"
                    />
                    <span className="font-mono text-[11px] tabular-nums text-[#2EC486]">+100%</span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="mt-1.5 flex items-center justify-between gap-4 text-[10px] text-[#9AA5B4]/80">
              <span className="flex min-w-0 items-center gap-1.5 truncate">
                <Sparkles className="h-3 w-3 shrink-0 text-[#D4AF5F]" />
                <span className="truncate">Cliquez sur une devise pour orienter le globe</span>
              </span>
              <span className="hidden shrink-0 font-mono sm:inline">Glisser : rotation · Molette : zoom</span>
            </div>
          </div>
        </section>

        {/* Right Telemetry Panel: PPA Living Standard Ranking OR Face au BTC (₿) */}
        <aside
          aria-label="Classement comparatif des devises en parité de pouvoir d'achat et face au Bitcoin"
          className="flex min-h-0 w-full flex-col bg-[#11161F]/70 lg:w-[440px] xl:w-[480px]"
        >
          {/* Top 7-Tab Mode Switch (2 clean rows: Pouvoir d'achat | Souveraineté & Expat) */}
          <div className="space-y-1 border-b border-white/10 bg-[#0A0D12]/60 px-2 py-2">
            <div className="grid grid-cols-4 gap-1">
              <button
                type="button"
                onClick={() => {
                  if (panelView !== 'ppa') {
                    soundEngine.playUiTick();
                    setInflationPlaying(false);
                    setPanelView('ppa');
                  }
                }}
                className={`pressable cursor-pointer rounded-lg px-1.5 py-1.5 text-[11px] font-semibold transition-colors ${
                  panelView === 'ppa'
                    ? 'bg-[#D4AF5F] text-[#0A0D12] shadow-sm'
                    : 'border border-white/10 bg-[#11161F] text-[#9AA5B4] hover:border-[#D4AF5F]/40 hover:text-[#F3EFE6]'
                }`}
              >
                PPA
              </button>
              <button
                type="button"
                onClick={() => {
                  if (panelView !== 'reality') {
                    soundEngine.playRebase();
                    setInflationPlaying(false);
                    setPanelView('reality');
                  }
                }}
                className={`pressable cursor-pointer rounded-lg px-1.5 py-1.5 text-[11px] font-semibold transition-colors ${
                  panelView === 'reality'
                    ? 'bg-[#F3EFE6] text-[#0A0D12] shadow-sm'
                    : 'border border-[#D4AF5F]/35 bg-[#D4AF5F]/12 text-[#E8C97A] hover:bg-[#D4AF5F]/22'
                }`}
              >
                Réalité
              </button>
              <button
                type="button"
                onClick={() => {
                  if (panelView !== 'inflation') {
                    soundEngine.playRebase();
                    setPanelView('inflation');
                  }
                }}
                className={`pressable cursor-pointer rounded-lg px-1.5 py-1.5 text-[11px] font-semibold transition-colors ${
                  panelView === 'inflation'
                    ? 'bg-[#E5534B] text-white shadow-sm'
                    : 'border border-[#E5534B]/30 bg-[#E5534B]/10 text-[#F27972] hover:bg-[#E5534B]/20'
                }`}
              >
                Érosion
              </button>
              <button
                type="button"
                onClick={() => {
                  if (panelView !== 'commodities') {
                    soundEngine.playRebase();
                    setInflationPlaying(false);
                    setPanelView('commodities');
                  }
                }}
                className={`pressable cursor-pointer rounded-lg px-1.5 py-1.5 text-[11px] font-semibold transition-colors ${
                  panelView === 'commodities'
                    ? 'bg-[#2EC486] text-[#0A0D12] shadow-sm'
                    : 'border border-[#2EC486]/30 bg-[#2EC486]/10 text-[#2EC486] hover:bg-[#2EC486]/20'
                }`}
              >
                Matières
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => {
                  if (panelView !== 'tax') {
                    soundEngine.playRebase();
                    setInflationPlaying(false);
                    setPanelView('tax');
                  }
                }}
                className={`pressable cursor-pointer rounded-lg px-1.5 py-1.5 text-[11px] font-semibold transition-colors ${
                  panelView === 'tax'
                    ? 'bg-[#14B8A6] text-[#0A0D12] shadow-sm'
                    : 'border border-[#14B8A6]/35 bg-[#14B8A6]/12 text-[#5EEAD4] hover:bg-[#14B8A6]/22'
                }`}
              >
                Fiscalité
              </button>
              <button
                type="button"
                onClick={() => {
                  if (panelView !== 'cbdc') {
                    soundEngine.playRebase();
                    setInflationPlaying(false);
                    setPanelView('cbdc');
                  }
                }}
                className={`pressable cursor-pointer rounded-lg px-1.5 py-1.5 text-[11px] font-semibold transition-colors ${
                  panelView === 'cbdc'
                    ? 'bg-[#4F8FF7] text-white shadow-sm'
                    : 'border border-[#4F8FF7]/35 bg-[#4F8FF7]/12 text-[#8AB8FF] hover:bg-[#4F8FF7]/22'
                }`}
              >
                MNBC
              </button>
              <button
                type="button"
                onClick={() => {
                  if (panelView !== 'btc') {
                    soundEngine.playRebase();
                    setInflationPlaying(false);
                    setPanelView('btc');
                  }
                }}
                className={`pressable flex cursor-pointer items-center justify-center gap-0.5 rounded-lg px-1.5 py-1.5 text-[11px] font-semibold transition-colors ${
                  panelView === 'btc'
                    ? 'bg-[#F7931A] text-[#0A0D12] shadow-sm'
                    : 'border border-[#F7931A]/30 bg-[#F7931A]/10 text-[#F7931A] hover:bg-[#F7931A]/20'
                }`}
              >
                <span className="font-mono text-xs leading-none">₿</span>
                <span>BTC</span>
              </button>
            </div>
          </div>

          {/* Scope Switch: Devises uniques (139) vs Tous les pays (200) */}
          <div
            className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#0A0D12]/40 px-3 py-1.5"
            role="group"
            aria-label="Périmètre mondial affiché"
          >
            <span className="flex items-center gap-1.5 text-[11px] text-[#9AA5B4]">
              <Globe2 className="h-3.5 w-3.5 text-[#D4AF5F]" />
              <span>Périmètre mondial</span>
            </span>
            <div className="flex items-center gap-1 rounded-lg bg-[#0A0D12] p-0.5 ring-1 ring-white/10">
              <button
                type="button"
                aria-pressed={catalogScope === 'currencies'}
                onClick={() => handleChangeCatalogScope('currencies')}
                className={`pressable cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  catalogScope === 'currencies'
                    ? 'bg-[#D4AF5F]/20 text-[#D4AF5F] ring-1 ring-[#D4AF5F]/45'
                    : 'text-[#9AA5B4] hover:text-[#F3EFE6]'
                }`}
              >
                Devises · <span className="font-mono tabular-nums">{currencyRecords.length}</span>
              </button>
              <button
                type="button"
                aria-pressed={catalogScope === 'countries'}
                onClick={() => handleChangeCatalogScope('countries')}
                className={`pressable cursor-pointer rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  catalogScope === 'countries'
                    ? 'bg-[#D4AF5F]/20 text-[#D4AF5F] ring-1 ring-[#D4AF5F]/45'
                    : 'text-[#9AA5B4] hover:text-[#F3EFE6]'
                }`}
              >
                Tous les pays ·{' '}
                <span className="font-mono tabular-nums">{dataset.records.length}</span>
              </button>
            </div>
          </div>

          {panelView === 'ppa' ? (
            <>
              <RankingPanel
                refRecord={refRecord}
                refAmount={refAmount}
                catalogScope={catalogScope}
                items={filteredRanked}
                totalCount={allRanked.length}
                countPlus10={globalSummary.countPlus10}
                countPlus50={globalSummary.countPlus50}
                avgPouvoirDeViePct={globalSummary.avgPouvoirDeViePct}
                filter={filter}
                onChangeFilter={(f) => {
                  soundEngine.playUiTick();
                  setFilter(f);
                }}
                taxFilter={taxFilter}
                onChangeTaxFilter={(tf) => {
                  soundEngine.playUiTick();
                  setTaxFilter(tf);
                }}
                sort={sort}
                onChangeSort={(s) => {
                  soundEngine.playUiTick();
                  setSort(s);
                }}
                search={search}
                onChangeSearch={setSearch}
                selectedCountryCode={selectedTarget?.countryCode ?? null}
                onSelectCountry={handleSelectCountry}
              />

              <AnimatePresence mode="wait">
                {selectedTarget && (
                  <CurrencyDetailDrawer
                    key={`${refRecord.countryCode}-${selectedTarget.countryCode}`}
                    refRecord={refRecord}
                    target={selectedTarget}
                    targetMacro={macroDataset.byCountry[selectedTarget.countryCode]}
                    targetTaxInfo={liveTaxCbdc.taxByCountry[selectedTarget.countryCode]}
                    targetCbdcInfo={liveTaxCbdc.cbdcByCountry[selectedTarget.countryCode]}
                    catalogScope={catalogScope}
                    mood={getMoodFromScore(selectedTarget.pouvoirDeViePct)}
                    budget={refAmount}
                    onChangeBudget={handleChangeRefAmountPreset}
                    onClose={() => {
                      soundEngine.playUiTick();
                      setSelectedCountryCode(null);
                    }}
                  />
                )}
              </AnimatePresence>
            </>
          ) : panelView === 'reality' ? (
            <RealityPanel
              refRecord={refRecord}
              refAmount={refAmount}
              holding={realityHolding}
              onChangeHolding={(h) => {
                setTelemetryMode('live');
                soundEngine.playRebase();
                setRealityHolding(h);
              }}
              period={realityPeriod}
              onChangePeriod={(p) => {
                soundEngine.playUiTick();
                setRealityPeriod(p);
              }}
              snapshot={realitySnapshot}
            />
          ) : panelView === 'inflation' ? (
            <InflationErosionPanel
              records={visibleRecords}
              activeRecord={inflationRecord}
              catalogScope={catalogScope}
              cpiByCountry={cpiDataset.byCountry}
              cpiIsLive={cpiDataset.isLive}
              commodities={commoditiesDataset}
              btc={dataset.btc}
              amount={refAmount}
              onChangeAmount={handleChangeRefAmountPreset}
              startYear={inflationStartYear}
              onChangeStartYear={(yr) => {
                soundEngine.playUiTick();
                setInflationPlaying(false);
                setInflationStartYear(yr);
              }}
              playbackYear={inflationPlaybackYear}
              onChangePlaybackYear={(yr) => {
                setInflationPlaying(false);
                setInflationPlaybackYear(yr);
              }}
              isPlaying={inflationPlaying}
              onTogglePlay={handleToggleInflationPlay}
              strategy={inflationStrategy}
              onChangeStrategy={(s) => {
                soundEngine.playUiTick();
                setInflationStrategy(s);
              }}
              analysis={inflationAnalysis}
              onSelectCountry={handleSelectCountry}
              onOpenCommodities={() => {
                soundEngine.playRebase();
                setInflationPlaying(false);
                setPanelView('commodities');
              }}
            />
          ) : panelView === 'commodities' ? (
            <CommoditiesPanel
              dataset={commoditiesDataset}
              refRecord={refRecord}
              refAmount={refAmount}
              officialInflationPct={refOfficialInflationForCommodityPeriod}
              period={commodityPeriod}
              onChangePeriod={(p) => {
                soundEngine.playUiTick();
                setCommodityPeriod(p);
              }}
              selectedId={selectedCommodityId}
              onSelectId={(id) => {
                setTelemetryMode('live');
                soundEngine.playUiTick();
                setSelectedCommodityId(id);
              }}
            />
          ) : panelView === 'tax' ? (
            <TaxPanel
              records={dataset.records}
              catalogScope={catalogScope}
              liveTaxDataset={liveTaxCbdc}
              selectedCountryCode={taxSelectedCountryCode}
              onSelectCountry={(cc) => {
                setTelemetryMode('live');
                soundEngine.playUiTick();
                setTaxSelectedCountryCode(cc);
              }}
            />
          ) : panelView === 'cbdc' ? (
            <CbdcPanel
              records={visibleRecords}
              catalogScope={catalogScope}
              cbdcByCountry={liveTaxCbdc.cbdcByCountry}
              selectedCountryCode={cbdcSelectedCountryCode}
              onSelectCountry={(cc) => {
                setTelemetryMode('live');
                soundEngine.playUiTick();
                setCbdcSelectedCountryCode(cc);
              }}
            />
          ) : (
            <BtcComparisonPanel
              refRecord={refRecord}
              refAmount={refAmount}
              catalogScope={catalogScope}
              btc={dataset.btc}
              items={btcComparisons}
              totalCount={visibleRecords.length}
              sort={btcSort}
              onChangeSort={(s) => {
                soundEngine.playUiTick();
                setBtcSort(s);
              }}
              search={btcSearch}
              onChangeSearch={setBtcSearch}
              selectedCountryCode={btcSelectedCountryCode}
              onSelectCountry={handleSelectCountry}
            />
          )}
        </aside>
      </main>

      <MethodModal
        open={methodOpen}
        onClose={() => setMethodOpen(false)}
        meta={dataset.meta}
      />

      <ConnectUpdateModal
        open={connectOpen}
        initialTab={connectInitialTab}
        onClose={() => setConnectOpen(false)}
        refRecord={refRecord}
        selectedTarget={selectedTarget}
        allRanked={allRanked}
        refAmount={refAmount}
        macroDataset={macroDataset}
        commoditiesDataset={commoditiesDataset}
        btc={dataset.btc}
        detectedUpdate={detectedUpdate}
        onUpdateDetected={(res) => {
          setDetectedUpdate(res);
          setUpdatePopupOpen(true);
        }}
        onSimulateUpdatePopup={handleSimulateUpdatePopup}
      />
    </div>
  );
}
