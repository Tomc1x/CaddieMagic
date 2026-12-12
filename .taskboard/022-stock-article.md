---
id: '022'
status: done
priority: moyenne
estimate: ''
order: 220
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
# Page — Détail d'un article en stock

## Description
**Phase** : MVP · **Route** : `/stock/:id`

Quantité, unité, péremption, emplacement, seuil de stock bas, historique de consommation, prix payé.

### Fonctionnalités à brancher (étape 2, après l'interface)
- Édition, seuils, historique de mouvements

## Checklist
### Interface (étape 1)
- [x] Page mobile d'abord (formulaire, statut, historique)
- [x] États : introuvable, chargement, erreur avec réessai
- [x] Textes en anglais et français (i18n)
### Branchement (étape 2)
- [x] Édition de la quantité, du seuil, de l'emplacement et de la péremption (retrait de la date compris)
- [x] Conflit d'emplacement affiché
- [x] Historique des mouvements
- [x] Ajout à une liste, lien vers le produit, suppression avec confirmation
- [x] Tests + vérifié dans Chrome à 320 et 360 px
- [x] « Prix payé » : à brancher avec les tickets (carte 045)
- [ ] Validation

## Commentaires

**Assistant IA** — 2026-11-06 13:55
Détail branché. Le formulaire se recrée si le serveur renvoie d'autres valeurs, pour ne jamais réenregistrer une quantité dépassée. La date a été saisie dans Chrome par script, car l'outil d'automatisation ne remplit pas ce champ : le sélecteur de date natif reste à essayer à la main.

**Assistant IA** — 2026-12-12 05:13
« Prix payé » : dernier ticket validé du foyer où figure le produit (prix d'un conditionnement, magasin, lien vers le ticket). Tests serveur + interface.
