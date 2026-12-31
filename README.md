# Vitruve PPA — Faites l'arbitrage de votre monnaie à l'international

**Site officiel :** [vitruveppa.com](https://vitruveppa.com) · **Application web :** [vitruveppa.app](https://vitruveppa.app)

J'utilise la parité de pouvoir d'achat depuis plus de 15 ans pour gérer mes achats de devises et ma consommation générale. J'explique souvent que la monnaie qui dort sur un compte bancaire est mangée par l'inflation quoi qu'il arrive, pour finalement vous faire perdre du pouvoir d'achat au fil des années. On pourrait penser que c'est l'or qui prend de la valeur : en réalité, c'est simplement la monnaie qui se déprécie.

Pour celles et ceux qui ne comprennent rien à la monnaie, j'ai intégré la majorité des connecteurs MCP et CLI afin de brancher vos IA et d'obtenir toutes les informations en temps réel.

L'application a été conçue pour rester fonctionnelle même en cas de coupure internet : vous rechargez automatiquement les données de temps en temps, puis vous pouvez faire vos analyses en local, hors ligne, en toute simplicité. Elle est construite en TypeScript, React, Three.js et Electron pour tourner sur Windows, macOS, Linux et le web — et une version optimisée en Rust ou Blood arrivera prochainement.

Je trouve le résultat plutôt pas mal. Le projet continuera d'être amélioré au fur et à mesure et restera open source pour toute personne souhaitant gérer son pouvoir d'achat. J'aurais aimé avoir cet outil il y a 20 ans, mais sans les agents IA cela demandait trop de temps et de travail pour arriver à ce niveau. Je vous recommande de lancer les projets qui traînent dans votre tête depuis des années pour améliorer le quotidien des gens dans tous les domaines.

Si vous aimez ce dépôt, laissez-moi une étoile. À très vite.

## Fonctionnalités principales

- **PPA & Pouvoir de vie (200 pays / 139 devises)** : classement temps réel en pourcentage de niveau de vie comparé (`OCDE CPL mensuel`, `OCDE Tableau 4`, `Banque Mondiale ICP` + taux spot `FX`), montant personnalisable et comparaison **₿ Bitcoin**.
- **Régimes macroéconomiques en direct** : détection automatique (`Normal`, `Inflation`, `Hyperinflation`, `Déflation`, `Stagflation`, `Récession`) basée sur l'IPC mensuel (`OCDE`), le PIB annuel (`FMI WEO`, `Banque Mondiale`) et le **PIB trimestriel `T/T` mondial** (`OCDE QNA OECD+G20`, `Eurostat`, `FMI QNEA` — 68 pays).
- **Réserves DTS (FMI) & Dette publique** : avoirs mensuels, allocations et ratio `Avoirs / Allocation (%)` des **191 États membres du FMI** (`FMI FA`) + dette brute en `% du PIB` (`FMI WEO`).
- **Réalité, Érosion & Matières premières** : comparaison **Euro vs Or (`XAU`)** face à l'inflation générale pondérée (`40 % IPC + 25 % alimentation + 20 % énergie + 15 % métaux`), érosion historique **Franc → Euro (`1999→Live`)** et suivi mensuel des matières premières (`FMI PCPS` + Or/BTC spot `Binance`).
- **Fiscalité mondiale & Expatriés (200 pays)** : distinction `0 % IR`, `Territorial (revenus étrangers 0 %)`, `Remittance / Expat`, `Mondial` et `Citoyenneté`, avec sync auto **OCDE PIT + Tax Foundation IS** + filtres **CRS / FATCA / IGA**.
- **Suivi MNBC (CBDC)** : pays lancés, pilotes, projets avec dates de sortie prévues et projets interdits/suspendus.
- **Connecteurs IA, MCP, CLI & Obsidian** :
  - Connecteur IA intégré (**Ollama, LM Studio, llama.cpp, OpenRouter, Claude Anthropic, Google Gemini, Nous/Hermes, OpenAI**).
  - Serveur **MCP** (`stdio` + `HTTP`) compatible **Claude Desktop, Cursor, Antigravity, OpenCode, Hermes, Strata, Magnitude, OpenWebUI**.
  - **CLI Node** (`vitruve`) utilisable depuis **Pyrome** ou tout script + export **Obsidian** en 1 clic.
  - **Centre de mises à jour** avec détection automatique (dépôt GitHub public ou privé) et popup local.

## Démarrage rapide

```bash
npm install
npm run dev
```

Ouvrir ensuite `http://127.0.0.1:5173/`.

## CLI & Serveur MCP

```bash
# Fiche complète d'un pays (PPA, macro, trimestres, DTS, dette, fiscalité, MNBC, CRS)
npm run cli -- country FRA --ref EUR

# Pays où les revenus internationaux sont à 0 %
npm run cli -- tax --foreign-free

# Pays avec MNBC lancées ou en projet
npm run cli -- mnbc --status launched

# Serveur MCP (mode stdio pour Claude Desktop / OpenCode / Hermes / Cursor)
npm run mcp

# Serveur MCP HTTP + API REST JSON (port 3847)
npm run mcp:http
```

## Publier une mise à jour pour tes clients

1. Mettre à jour `"version"` et `"changelog"` dans `public/version.json` (et `package.json`).
2. Indiquer `"githubRepo": "ton-compte/ton-repo"` dans `public/version.json`.
3. Pousser sur GitHub (et/ou créer une **GitHub Release** taggée `vX.Y.Z`).
4. L'application locale de tes clients affichera automatiquement le popup **« Mise à jour disponible »**.
