---
id: '014'
status: done
priority: haute
estimate: ''
order: 140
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
# Page — Liste de courses (détail)

## Description
**Phase** : MVP · **Route** : `/lists/:id`

Articles groupés par rayon, quantités, prix estimé par ligne et total, ajout rapide (scan, recherche, saisie), indication des produits sans prix, membres actifs en direct.

### Fonctionnalités à brancher (étape 2, après l'interface)
- Temps réel (SSE), ajout/retrait, tri par rayon, calcul du total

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
Détail branché : articles par rayon dans l'ordre du parcours, coche, quantité, ajout libre, suppression, total estimé, articles sans prix signalés, actualisation automatique toutes les 5 s (partage entre membres). Ajout d'un produit depuis sa fiche (« Ajouter à la liste »). 12 tests.
