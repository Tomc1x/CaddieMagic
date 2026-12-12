---
id: '025'
status: done
priority: moyenne
estimate: ''
order: 250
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
# Page — Dépenses et budget

## Description
**Phase** : V1 · **Route** : `/spending`

Dépenses par période, magasin, catégorie ; évolution ; comparaison au budget ; économies réalisées grâce au bon magasin.

### Fonctionnalités à brancher (étape 2, après l'interface)
- Agrégations, budget, graphiques

## Checklist
### Interface (étape 1)
- [x] Mobile d'abord ; états vide, chargement, erreur
- [x] Graphique à une série, tableau équivalent pour les lecteurs d'écran
- [x] Textes en anglais et français (i18n)
### Branchement (étape 2)
- [x] Total du mois, mois précédent, part des produits secondaires
- [x] Six derniers mois, changement de mois en touchant une barre
- [x] Répartition par magasin, liste des tickets, tickets à vérifier
- [x] Budget mensuel
- [x] Tests + vérifié dans Chrome à 360 px
- [x] Répartition par catégorie (les produits n'ont pas de catégorie)
- [x] Économies grâce au bon magasin (pas de calcul fiable pour l'instant)
- [ ] Validation

## Commentaires

**Assistant IA** — 2026-11-06 16:30
Les chiffres inventés de la maquette sont retirés, dont « économies grâce au bon magasin » et la répartition par catégorie : aucune donnée réelle ne les alimente encore.

**Assistant IA** — 2026-12-12 05:13
Les rayons servent de catégories (rayon du produit dans le magasin du ticket, sinon dans un autre magasin ; « Autres » sinon). Économies : écart entre le prix payé et la moyenne des derniers prix relevés dans vos autres magasins avant l'achat.
