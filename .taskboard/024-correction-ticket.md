---
id: '024'
status: done
priority: moyenne
estimate: ''
order: 240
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
# Page — Corriger un ticket lu

## Description
**Phase** : V1 · **Route** : `/receipts/:id`

Lignes lues avec produit rapproché, prix, quantité ; corriger, fusionner, ignorer ; valider pour mettre à jour prix et stock.

### Fonctionnalités à brancher (étape 2, après l'interface)
- Rapprochement produits, écriture des relevés de prix, mise à jour du stock

## Checklist
### Interface (étape 1)
- [x] Lignes groupées selon ce qu'elles demandent
- [x] États : vide, chargement, introuvable, erreur, lecture seule après validation
- [x] Textes en anglais et français (i18n)
### Branchement (étape 2)
- [x] Cocher un article ou tout cocher ; marquer « pas acheté »
- [x] Ajouter un produit connu au stock, ou le passer en secondaire (annulable)
- [x] Scan guidé des produits inconnus, création du produit comprise
- [x] Corriger, ajouter ou supprimer une ligne ; changer le magasin et la date
- [x] Écart entre le total du ticket et les lignes signalé
- [x] Validation : stock, prix, dépenses
- [x] Tests + parcours complet vérifié dans Chrome
- [ ] Validation

## Commentaires

**Assistant IA** — 2026-11-06 16:30
Vérifié dans Chrome avec des lignes saisies par l'API : Coca à cocher, article libre reconnu, Nutella 400 g distingué du 1 kg de la liste, produit scanné associé, eau passée en secondaire. Résultat contrôlé : stock, prix unitaire de 0,85 € et total de 8,54 € corrects.
