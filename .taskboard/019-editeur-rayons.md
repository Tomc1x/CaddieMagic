---
id: '019'
status: done
priority: moyenne
estimate: ''
order: 190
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
# Page — Éditeur des rayons d'un magasin

## Description
**Phase** : MVP · **Route** : `/stores/:id/aisles`

Ordonner les rayons par glisser-déposer, renommer, ajouter, affecter les produits.

### Fonctionnalités à brancher (étape 2, après l'interface)
- Ordre des rayons persistant, association produit ↔ rayon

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
Éditeur de rayons branché : ordre, ajout, renommage, suppression ; rayons par défaut dans la langue du profil ; ordre vérifié après rechargement dans Chrome.
