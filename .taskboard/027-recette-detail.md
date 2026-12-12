---
id: '027'
status: done
priority: moyenne
estimate: ''
order: 270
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
# Page — Détail d'une recette

## Description
**Phase** : V1 · **Route** : `/recipes/:id`

Ingrédients ajustés au nombre de personnes, étapes, nutrition, ustensiles requis, boutons : ajouter les manquants à la liste, planifier ce repas, cuisiner (décrémente le stock).

### Fonctionnalités à brancher (étape 2, après l'interface)
- Ajustement quantités, ajout liste, planification, décrément stock

## Checklist
- [x] Portions ajustables, ingrédients à la maison ou manquants, ustensiles
- [x] Ajout des manquants à une liste, planification, « J'ai cuisiné »
- [x] Modification, suppression avec confirmation
- [x] Tests + vérifié dans Chrome
- [ ] Nutrition détaillée (la source ne la fournit pas)
- [ ] Validation

## Commentaires

**Assistant IA** — 2026-11-06 18:30
Branchée sur l'API.
