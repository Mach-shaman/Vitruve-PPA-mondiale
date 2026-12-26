---
name: vitruve-release
description: >-
  Routine de publication d'une nouvelle version de Vitruve PPA sur GitHub
  (Mach-shaman/Vitruve-PPA-mondiale) pour déclencher le popup local « Mise à jour
  disponible » chez les clients. À utiliser dès que l'utilisateur demande de
  publier une mise à jour, sortir une nouvelle version ou pousser Vitruve sur GitHub.
---

# Routine de publication — Vitruve PPA

L'utilisateur délègue entièrement la publication des nouvelles versions à l'agent.

## Informations du projet

- **Dossier local** : `C:\Users\Like_\Downloads\session work\Dossier gemini ai\vitruve-ppa`
- **Dépôt GitHub** : `Mach-shaman/Vitruve-PPA-mondiale` (branche `main`, format Git `SHA-1`, privé puis public)
- **Mécanisme client** : l'app locale vérifie au démarrage (et toutes les 4 h) les GitHub Releases puis, en repli, `public/version.json` sur `Mach-shaman/Vitruve-PPA-mondiale`. Dès que la version distante dépasse la version locale, le popup **« Mise à jour disponible »** s'affiche sur le poste du client.

## Étapes obligatoires

1. **Incrémenter la version** (SemVer : patch `x.y.Z` pour correctif, minor `x.Y.0` pour nouveauté) :
   - Mettre à jour `"version"` dans `package.json`.
   - Mettre à jour `"version"`, `"releasedAt"` (date du jour `YYYY-MM-DD`) et ajouter la nouvelle entrée en tête de `"changelog"` (en français, clair et concis) dans `public/version.json`.
   - Vérifier que `"githubRepo": "Mach-shaman/Vitruve-PPA-mondiale"` reste intact dans `public/version.json`.
2. **Valider avant commit** :
   - `node --check server/viteLocalBridge.mjs`
   - `npm run build` (`tsc && vite build` doit sortir avec code `0`).
3. **Vérifier la propreté Git** :
   - Exécuter `git status` et s'assurer qu'aucun secret (`.env*`, jeton, clé API) ni fichier lourd ignoré (`node_modules/`, `dist/`, `blender/`, `*.blend*`) n'est suivi.
4. **Commiter et pousser sur GitHub** :
   - `git add -A`
   - `git commit -m "release: vX.Y.Z — <résumé court>"`
   - `git push origin main`
5. **Tag / Release GitHub (si souhaité ou pour version majeure/mineure)** :
   - Créer et pousser le tag `vX.Y.Z` (`git tag -a vX.Y.Z -m "Vitruve PPA vX.Y.Z"` puis `git push origin vX.Y.Z`), et créer la GitHub Release avec `gh release create` si disponible et authentifié.
6. **Confirmer à l'utilisateur** :
   - Rappeler le numéro de version publié, le hash de commit, le résumé du changelog et confirmer que le popup local se déclenchera automatiquement chez les clients.
