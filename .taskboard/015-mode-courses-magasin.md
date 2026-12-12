---
id: '015'
status: done
priority: haute
estimate: ''
order: 150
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
# Page — Mode courses en magasin

## Description
**Phase** : MVP · **Route** : `/lists/:id/shop`

Vue simplifiée gros boutons : parcours par rayon dans l'ordre du magasin, cocher les articles, mettre à jour un prix en un geste, scanner pour valider, total courant, fonctionne hors-ligne.

### Fonctionnalités à brancher (étape 2, après l'interface)
- Mode hors-ligne + sync, cocher/stocker, mise à jour de prix, total en direct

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

**Assistant IA** — 2026-11-05 11:00
Mode courses branché : progression, total du panier, cases en grand, mise à jour du prix en rayon (enregistre un relevé dans le magasin de la liste). 4 tests. Fonctionne en ligne ; le mode hors-ligne n'existe pas encore (PWA).
