---
id: '028'
status: done
priority: basse
estimate: ''
order: 280
wi: null
skills: []
depends_on:
  - '002'
ask_user_questions: null
refined: false
created: '2026-11-04T17:00:00.000Z'
updated: '2026-12-12T05:13:33'
validated_at: null
---
# Page — Créer / éditer une recette

## Description
**Phase** : V1 · **Route** : `/recipes/new`

Formulaire de recette personnelle : ingrédients liés aux produits, étapes, photo, ustensiles, portions.

### Fonctionnalités à brancher (étape 2, après l'interface)
- CRUD recettes personnelles

## Checklist
- [x] Création et modification : ingrédients, étapes, ustensiles
- [x] Validation et tests
- [x] Liaison d'un ingrédient à un produit depuis le formulaire
- [x] Photo de la recette
- [ ] Validation

## Commentaires

**Assistant IA** — 2026-11-06 18:30
Formulaire réel. La liaison ingrédient-produit existe dans l'API mais pas encore dans l'écran.

**Assistant IA** — 2026-12-12 05:13
Chaque ingrédient peut être relié à un aliment (toutes marques) ou à un produit précis depuis le formulaire. Photo de recette : envoi réduit dans le navigateur, stockée côté serveur (volume persistant).
