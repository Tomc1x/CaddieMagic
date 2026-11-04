---
id: '011'
status: done
priority: haute
estimate: ''
order: 110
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
# Page — Recherche de produits

## Description
**Phase** : MVP · **Route** : `/search`

Recherche par nom ou code, résultats multi-sources avec badge de provenance, filtres (catégorie, Nutri-Score), historique récent.

### Fonctionnalités à brancher (étape 2, après l'interface)
- Recherche cascade (providers), pagination, produits du foyer en priorité

## Checklist
### Branchement (étape 2)
- [x] Recherche par nom, marque ou code-barres (attente de 300 ms avant l'envoi), filtre Nutri-Score A–B
- [x] Aucun résultat : création préremplie, ou recherche en ligne si la saisie ressemble à un code-barres
- [x] États : chargement, erreur avec « Réessayer »
- [x] 7 tests
- [ ] Recherche en ligne par texte (pour l'instant : produits déjà connus du foyer + recherche par code-barres)

## Commentaires

**Assistant IA** — 2026-11-04 23:00
Recherche branchée sur les produits du foyer. Les produits entrent dans la base du foyer par scan ou création.
