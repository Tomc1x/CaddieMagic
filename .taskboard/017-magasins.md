---
id: '017'
status: done
priority: haute
estimate: ''
order: 170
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
# Page — Mes magasins

## Description
**Phase** : MVP · **Route** : `/stores`

Liste et carte des magasins, distance, ajout par géolocalisation ou saisie manuelle, favori.

### Fonctionnalités à brancher (étape 2, après l'interface)
- Géolocalisation (permission), recherche de lieux, CRUD magasins

## Checklist
### Interface (étape 1)
- [ ] Wireframe mobile
- [ ] Maquette mobile
- [ ] Maquette ordinateur
- [ ] États : vide, chargement, erreur, hors-ligne
- [ ] Accessibilité (contrastes, focus, lecteur d'écran)
- [ ] Textes en anglais et français (i18n)
- [ ] Intégration de la page avec données factices
### Branchement (étape 2)
- [ ] Brancher les fonctionnalités listées ci-dessus
- [ ] Tests
- [ ] Validation

## Commentaires

**Assistant IA** — 2026-11-05 03:00
Liste des magasins branchée : création (saisie ou position GPS), tri par distance, favori, états. 20 tests ; tri vérifié dans Chrome (position simulée).
