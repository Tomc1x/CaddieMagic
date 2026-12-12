---
id: '016'
status: done
priority: haute
estimate: ''
order: 160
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
# Page — Choisir le magasin (comparatif du panier)

## Description
**Phase** : MVP · **Route** : `/lists/:id/stores`

Classement des magasins selon le **coût total de la liste**, couverture des prix (« 12/15 chiffrés »), écart avec le moins cher, distance, option meilleur compromis prix/distance, bouton « Y aller ».

### Fonctionnalités à brancher (étape 2, après l'interface)
- Calcul du total par magasin, gestion des prix manquants, distance, sélection du magasin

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
Choix du magasin branché : classement par coût avec prix estimés signalés, écart au moins cher, tri « prix + distance » (1,60 € par km), position facultative, « Utiliser ce magasin », bouton « Y aller ». 4 tests.
