---
id: '026'
status: done
priority: moyenne
estimate: ''
order: 260
wi: null
skills: []
depends_on:
  - '002'
ask_user_questions: null
refined: false
created: '2026-11-04T17:00:00.000Z'
updated: '2026-11-04T17:00:00.000Z'
validated_at: null
---
# Page — Recettes suggérées

## Description
**Phase** : V1 · **Route** : `/recipes`

Recettes réalisables avec le stock, filtres (temps, ustensiles, régime), score de faisabilité, ingrédients manquants.

### Fonctionnalités à brancher (étape 2, après l'interface)
- Matching stock ↔ ingrédients, providers de recettes en cascade

## Checklist
- [x] Réalisable avec le stock, score, filtres, recherche locale et en ligne
- [x] États vide, chargement, erreur
- [x] Tests + vérifié dans Chrome
- [ ] Validation

## Commentaires

**Assistant IA** — 2026-11-06 18:30
Branchée sur l'API, données factices retirées.
