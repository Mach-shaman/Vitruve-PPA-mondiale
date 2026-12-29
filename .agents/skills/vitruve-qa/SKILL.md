---
name: vitruve-qa
description: >-
  Protocole complet de l'Agent QA Vitruve PPA : vérifie automatiquement après
  chaque modification UI ou déploiement le responsive (1280×720, 1440×900 panneau
  élargi, 768×1024, 375×812), les modes Jour et Nuit, les 8 onglets, l'absence de
  chevauchement/écrasement des listes et tiroirs, et zéro erreur JS/WebGL.
---

# Vitruve QA — Protocole de vérification automatique

Ce skill définit le mandat exact de l'**Agent QA Vitruve** (`browser` subagent, rôle `Vitruve QA Verifier`, modèle `flash`) qui doit être lancé automatiquement après toute modification visuelle, structurelle ou tout déploiement de `vitruve-ppa`.

## 1. Pré-requis avant de lancer l'Agent QA

1. Vérifier que le build passe sans erreur :
   ```powershell
   Set-Location "c:\Users\Like_\Downloads\session work\Dossier gemini ai\vitruve-ppa"
   npx tsc --noEmit
   npm run build
   ```
2. S'assurer que l'application à tester est accessible (URL Cloudflare déployée avec cache-bust `?qa=<timestamp>` — laisser ~10 s après `cf deploy` pour la propagation edge avant la première requête — ou serveur local lancé dans la même session).

## 2. Matrice de vérification obligatoire (à passer au sous-agent `browser`)

Le sous-agent `Vitruve QA Verifier` doit exécuter **tous** les contrôles suivants et retourner les mesures DOM réelles + captures d'écran :

### Scénario A — Laptop `1280×720` (Mode Jour + Mode Nuit)
- Recharger avec cache-bust (`?qa=...`).
- Passer en **Mode Jour** (bouton `Jour`).
- Dans l'onglet **PPA**, cliquer sur `#1` (ex. `EGP · Égypte`) pour ouvrir `CurrencyDetailDrawer`.
- **Invariants obligatoires** :
  - `document.documentElement.scrollWidth <= window.innerWidth` (zéro scroll horizontal).
  - La zone scrollable de la liste (`ul` parent) a une hauteur réelle **`>= 120px`** (au moins 1 à 2 cartes complètes visibles, jamais écrasée à 20 px).
  - **Zéro chevauchement & collage direct sur la sélection** : en mode vertical (`480px`), lorsqu'un pays est sélectionné (`#1 EGP` ou `#2 ETB`), sa carte en surbrillance (`.vitruve-row-selected`, badge `Actif`) est directement collée au sommet du tiroir détail (`Math.abs(drawerTop - selectedCardBottom) <= 2`), et le tiroir occupe toute la hauteur restante (`>= 300px`). Le bouton `Liste` réaffiche la liste complète (`height >= 120px`) avec la sélection épinglée (`sticky`) ; les flèches `‹`/`›` permettent de naviguer d'un pays à l'autre.
  - Le bouton agrandir (`Maximize2`) affiche le tiroir en plein panneau proprement, puis le réduit proprement.
  - Prendre une capture d'écran.

### Scénario B — Desktop Large `1440×900` + Panneau élargi (`~840px`)
- Redimensionner la fenêtre à `1440×900`.
- Glisser la poignée verticale `div[role="separator"]` d'environ `360px` vers la gauche (largeur `<aside>` `>= 760px`).
- Avec la fiche `#1 EGP` ouverte :
  - Vérifier le passage automatique en **2 colonnes côte à côte** (`RankingPanel` à gauche, `CurrencyDetailDrawer` à droite, hauteur `>= 500px` chacun, zéro chevauchement).
  - Vérifier que le globe 3D est bien réduit dans la scène gauche et qu'il n'y a aucune collision entre la carte *Humeur de Vitruve*, la barre caméra (`Globe | Astrolabe | Focus pays`) et le dock inférieur.
  - Prendre une capture d'écran.

### Scénario C — Tablette `768×1024` & Mobile `375×812`
- Redimensionner directement vers `768×1024`, puis vers `375×812`.
- **Invariants obligatoires (dès le premier frame, sans flash)** :
  - `<aside>` ne dépasse JAMAIS `window.innerWidth` (`aside.width <= window.innerWidth`).
  - `document.documentElement.scrollWidth <= window.innerWidth`.
  - `TopCommandBar` : tous les boutons restent dans `window.innerWidth`, aucun élément coupé.
  - Scène 3D : aucune superposition entre *Humeur de Vitruve*, barre caméra et dock inférieur.
  - Fiche détail + liste empilées proprement sans ligne coupée en deux ni superposition.
  - Prendre une capture d'écran mobile `375×812`.

### Scénario D — Balayage des 8 onglets (`1280×720` et `375×812`)
Tester chaque onglet : `PPA`, `Réalité`, `Érosion`, `Matières`, `Fiscalité`, `Visas`, `MNBC`, `₿ BTC`.
- Sur `₿ BTC` (tiroir `EUR` ouvert par défaut) et `Matières` (tiroir ouvert par défaut) :
  - Vérifier à `1280×720` que la liste scrollable au-dessus du tiroir a **`height >= 120px`** et zéro chevauchement.
  - Vérifier à `375×812` que le tiroir détail s'empile proprement sans couper une ligne de liste.
- Sur les 8 onglets : `scrollWidth <= innerWidth` et **0 erreur console JS / pageerror / WebGL** (hors `POST /api/local/update/check` en mode statique web).

## 3. Verdict & Boucle de correction

- L'agent principal doit **lire la capture finale** (`read_file`) mentionnée dans `BROWSER_HOST_FACTS` pour confirmer visuellement le rendu.
- Si **tout passe** → verdict `QA PASS`, on peut livrer à l'utilisateur ou publier la release.
- Si **un seul invariant échoue** → verdict `QA FAIL`, corriger le code, rebuilder/redéployer, et relancer `Vitruve QA Verifier` jusqu'à `QA PASS`.
