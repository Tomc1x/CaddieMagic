---
id: '006'
status: doing
priority: haute
estimate: ''
order: 60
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
# Page — Création du foyer et premiers pas

## Description
**Phase** : MVP · **Route** : `/onboarding`

Parcours en quelques étapes : nom du foyer, langue, nombre de personnes, ustensiles, premier magasin, invitation de membres.

### Fonctionnalités à brancher (étape 2, après l'interface)
- Création du foyer, invitations, géolocalisation du premier magasin

## Checklist
### Interface (étape 1)
- [x] Parcours en étapes, mobile et ordinateur
### Branchement (étape 2)
- [x] Étape Foyer : nom + nombre de personnes enregistrés (`PUT /household`)
- [x] Étape Invitations : lien d'inscription à copier (jeton affiché une seule fois)
- [x] Fin du parcours enregistrée sur le serveur (`onboarded`), réservée à l'admin
- [ ] Étape Ustensiles (dépend de la carte 046)
- [ ] Étape Premier magasin avec géolocalisation (dépend de la carte 042)

## Commentaires

**Assistant IA** — 2026-11-04 21:00
Les étapes « ustensiles » et « premier magasin » ont été **retirées temporairement** du parcours (elles n'avaient aucun backend et auraient affiché des choix non enregistrés). Elles reviendront avec les cartes 042 et 046.
