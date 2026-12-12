---
id: '039'
status: done
priority: haute
estimate: ''
order: 25
wi: null
skills:
  - meta-skills:modern-web-design
depends_on:
  - '003'
ask_user_questions: null
refined: false
created: '2026-11-04T18:00:00.000Z'
updated: '2026-12-12T05:13:33'
validated_at: null
---
# Interface — socle frontend et toutes les pages (données factices)

## Description
Étape 1 du plan « interface d'abord » : construire le frontend et toutes les pages avec des données factices, pour brancher ensuite les fonctionnalités page par page (cartes 004 à 038, restées en backlog).

Stack : Vite 7 + React 19 + TypeScript + Tailwind v4 (tokens de `design/tokens.css`) + Motion + react-router + i18next (anglais par défaut, français complet) + Phosphor.

## Checklist
- [x] Socle `frontend/` (Vite, Tailwind branché sur les tokens, i18n EN/FR, thème clair/sombre/système)
- [x] Composants du design system en React (boutons, champs, pastilles, Nutri-Score, tendance de prix, graphique de prix, feuille modale, toasts, états vides, squelettes)
- [x] Navigation : barre d'onglets mobile (scan au centre), barre latérale ordinateur, indicateur hors-ligne
- [x] 38 routes : auth, onboarding, accueil, produits (scan, fiche, création, recherche, historique des prix), listes (liste, détail, mode courses, choix du magasin), magasins (liste, détail, rayons), stock, tickets, dépenses, recettes, planning, habitudes, ustensiles, prochaines courses, alertes, foyer, paramètres, intégrations, pages d'état
- [x] Bouton « Y aller » natif (liens `geo:` / `maps://` / Google Maps), sans interface dédiée
- [x] Comparatif de magasins : prix manquants estimés d'après les autres magasins, nombre de lignes estimées affiché
- [x] Compilation `tsc` + `vite build` sans erreur ; les 38 routes se chargent sans erreur d'exécution
- [x] Adaptation mobile : audit automatique des 35 routes à 320, 360 et 390 px (0 débordement, zones tactiles ≥ 44 px), pas de régression à 1280 px
- [ ] Vérification visuelle page par page sur mobile et ordinateur (accueil, fiche produit, choix du magasin, scanner, liste, planning contrôlés)
- [ ] Audit d'accessibilité (clavier, lecteur d'écran) et Lighthouse
- [x] Mode hors-ligne réel (service worker / PWA) : seul l'indicateur est en place

## Commentaires
**Assistant IA** — 2026-11-04 18:00
Interface codée avec données factices (`frontend/src/data/mock.ts`). Lancer : `cd frontend && npm install && npm run dev`.
Points à savoir :
- Les cartes 004 à 038 restent en `backlog` : à toi de les passer en `todo` pour l'étape de branchement.
- Le français est complet (≈400 chaînes) ; la langue par défaut est l'anglais.
- Bundle principal ≈ 190 Ko gzip : pages déjà chargées à la demande, à optimiser encore (icônes, motion) pendant le branchement.
- Scanner : caméra simulée (pas de `BarcodeDetector` branché), carte des magasins en aperçu statique, ticket : lecture simulée.
- Piège corrigé : comparer des totaux de listes incomplets donnait un classement faux ; les prix absents sont désormais estimés et signalés.

**Assistant IA** — 2026-11-04 20:00
Adaptation mobile faite. L'audit (`frontend/scripts/mobile-audit.js`) avait trouvé 7 pages qui débordaient à 360 px, des cases à cocher et interrupteurs trop petits, et un planning en tableau de 7 colonnes. Corrigé à la racine : colonne de grille unique par défaut, champs `min-w-0`, zones tactiles de 44 px, planning en cartes par jour sur téléphone, actions d'en-tête sous le titre, total de la liste remonté en haut.
Limite : testé en émulation Chrome, pas sur un vrai téléphone. La caméra du scanner exigera HTTPS (le navigateur la refuse en HTTP hors localhost).

**Assistant IA** — 2026-12-12 05:13
PWA : service worker (interface en cache, lectures de l'API en réseau d'abord puis dernières données connues hors ligne, écritures jamais mises en cache, cache vidé à la déconnexion) et manifeste d'installation.
