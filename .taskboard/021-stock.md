---
id: '021'
status: done
priority: haute
estimate: ''
order: 210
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
# Page — Stock du foyer

## Description
**Phase** : MVP · **Route** : `/stock`

Inventaire par catégorie ou emplacement, quantités, péremption, filtres (bientôt périmé, stock bas), ajout rapide, ajustement d'un geste.

### Fonctionnalités à brancher (étape 2, après l'interface)
- CRUD stock, alertes péremption/seuil, ajout depuis liste/scan

## Checklist
### Interface (étape 1)
- [x] Page mobile d'abord, regroupée par emplacement
- [x] États : vide, filtre sans résultat, chargement, erreur avec réessai
- [x] Textes en anglais et français (i18n)
- [x] État hors-ligne (mode hors-ligne à traiter globalement)
### Branchement (étape 2)
- [x] Liste réelle, filtres côté serveur (tout, bientôt périmés, stock bas)
- [x] Boutons − et + ; moins désactivé à zéro
- [x] Ajout : recherche d'un produit, quantité, emplacement avec suggestions, péremption
- [x] Ajout depuis la fiche produit, le résultat du scan, la liste et la fin du mode courses
- [x] Tests + vérifié dans Chrome à 320 et 360 px, sans débordement ni erreur console
- [ ] Validation

## Commentaires

**Assistant IA** — 2026-11-06 13:55
Page branchée sur l'API. Vérifié dans Chrome : ajout, « 1,5 » accepté, photo du produit, ajustement, filtres et transfert depuis une liste. Les articles libres cochés restent sur la liste, car ils ne correspondent à aucun produit du stock.

**Assistant IA** — 2026-12-12 05:13
Hors ligne : la PWA affiche le dernier stock connu (carte 039).
