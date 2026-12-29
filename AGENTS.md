# Vitruve PPA — Règles projet & Agent QA automatique

## Vérification obligatoire par l'Agent QA (`vitruve-qa`)

À **chaque modification d'interface, de mise en page, de CSS, de composant, de scène 3D ou de déploiement** dans `vitruve-ppa`, tu DOIS exécuter les étapes suivantes **avant de répondre à l'utilisateur que la tâche est terminée** :

1. **Contrôle TypeScript & Build** :
   - Exécuter `npx tsc --noEmit` et `npm run build` dans `vitruve-ppa`. Zéro erreur autorisée.
2. **Audit automatique par l'Agent QA navigateur (`vitruve-qa`)** :
   - Lire `.agents/skills/vitruve-qa/SKILL.md` et lancer un sous-agent `browser` dédié (rôle : `Vitruve QA Verifier`, modèle `flash`) sur l'URL déployée ou le serveur local.
   - Vérifier l'intégralité de la matrice QA :
     - **Desktop Laptop (`1280×720`)** en mode **Jour (Light)** et **Nuit (Dark)**, tiroirs ouverts (`PPA`, `₿ BTC`, `Matières`).
     - **Desktop Large (`1440×900`)** avec panneau latéral élargi (`~840 px`) : passage automatique en 2 colonnes côte à côte (liste + fiche détail) et réduction fluide du globe 3D sans collision HUD.
     - **Tablette (`768×1024`)** et **Mobile (`375×812`)** : transition immédiate sans débordement horizontal (`scrollWidth <= innerWidth`), en-tête et dock 3D propres.
     - **Balayage des 8 onglets** (`PPA`, `Réalité`, `Érosion`, `Matières`, `Fiscalité`, `Visas`, `MNBC`, `₿ BTC`).
   - Vérifier visuellement les captures finales avec `read_file`.
3. **Politique Zéro Défaut** :
   - Si **un seul** test échoue (chevauchement, liste écrasée `< 120 px`, débordement horizontal, erreur JS/WebGL console), **corriger immédiatement**, rebuilder/redéployer et **relancer l'Agent QA** jusqu'à obtenir un verdict `PASS` complet.

## Déploiement Cloudflare
- Toujours utiliser la CLI officielle `cf` (`npm run cf:deploy` via `scripts/build-cloudflare.mjs` + `cf deploy --prebuilt`), jamais Wrangler.
- Ne jamais commiter `.cloudflare/`, `.wrangler/`, `dist/`, `release/` ni d'identifiants/tokens.
