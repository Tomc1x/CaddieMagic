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
updated: '2026-11-04T18:00:00.000Z'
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
- [ ] Vérification visuelle page par page sur mobile et ordinateur (3 pages contrôlées : accueil, fiche produit, choix du magasin)
- [ ] Audit d'accessibilité (clavier, lecteur d'écran) et Lighthouse
- [ ] Mode hors-ligne réel (service worker / PWA) : seul l'indicateur est en place

## Commentaires
**Assistant IA** — 2026-11-04 18:00
Interface codée avec données factices (`frontend/src/data/mock.ts`). Lancer : `cd frontend && npm install && npm run dev`.
Points à savoir :
- Les cartes 004 à 038 restent en `backlog` : à toi de les passer en `todo` pour l'étape de branchement.
- Le français est complet (≈400 chaînes) ; la langue par défaut est l'anglais.
- Bundle principal ≈ 190 Ko gzip : pages déjà chargées à la demande, à optimiser encore (icônes, motion) pendant le branchement.
- Scanner : caméra simulée (pas de `BarcodeDetector` branché), carte des magasins en aperçu statique, ticket : lecture simulée.
- Piège corrigé : comparer des totaux de listes incomplets donnait un classement faux ; les prix absents sont désormais estimés et signalés.
