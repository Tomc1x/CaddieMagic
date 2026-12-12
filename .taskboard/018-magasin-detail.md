---
id: '018'
status: done
priority: haute
estimate: ''
order: 180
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
# Page — Détail d'un magasin

## Description
**Phase** : MVP · **Route** : `/stores/:id`

Adresse modifiable, carte, horaires, rayons, produits suivis, **bouton « Y aller »** ouvrant Waze, Google Maps, Apple Plans ou transports en commun (ex. Île-de-France Mobilités, Citymapper), prix moyens.

### Fonctionnalités à brancher (étape 2, après l'interface)
- Édition adresse/géoloc, liens de navigation par schémas d'URL, détection de la plateforme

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
Détail branché : modification, suppression (admin, confirmation), produits suivis avec prix et rayon, bouton « Y aller ». Reste : tester la géolocalisation sur un vrai téléphone.
