---
id: '007'
status: doing
priority: haute
estimate: ''
order: 70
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
# Page — Accueil / tableau de bord

## Description
**Phase** : MVP · **Route** : `/`

Vue d'ensemble : liste en cours, alertes (péremption, stock bas), baisses de prix récentes, prochain repas, prochaines courses suggérées, accès rapide au scan.

### Fonctionnalités à brancher (étape 2, après l'interface)
- Agrégation des données : listes, stock, prix, planning

## Checklist
### Interface (étape 1)
- [x] Page mobile d'abord
- [x] États : vide, chargement, erreur partielle avec réessai
- [x] Textes en anglais et français (i18n)
### Branchement (étape 2)
- [x] Date du jour réelle (fuseau de l'appareil)
- [x] Liste modifiée le plus récemment, avec progression
- [x] Alertes : péremption et stock bas, sans doublon
- [x] Tests + vérifié dans Chrome à 320 et 360 px
- [ ] Prochain repas (carte 046)
- [ ] Baisses de prix récentes
- [ ] Prochaines courses suggérées
- [ ] Validation

## Commentaires

**Assistant IA** — 2026-11-06 13:55
Les blocs factices (prochaines courses, baisses de prix, repas du soir) sont retirés de l'accueil : ils reviendront avec de vraies données. La carte reste en cours pour cette raison.
