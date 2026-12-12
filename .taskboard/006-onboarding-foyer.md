---
id: '006'
status: done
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
updated: '2026-12-12T05:13:33'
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
- [x] Étape Ustensiles (dépend de la carte 046)
- [x] Étape Premier magasin avec géolocalisation (dépend de la carte 042)

## Commentaires

**Assistant IA** — 2026-11-04 21:00
Les étapes « ustensiles » et « premier magasin » ont été **retirées temporairement** du parcours (elles n'avaient aucun backend et auraient affiché des choix non enregistrés). Elles reviendront avec les cartes 042 et 046.

**Assistant IA** — 2026-12-12 05:13
Premier lancement en 4 étapes : foyer → ustensiles (cases à cocher, enregistrées tout de suite) → premier magasin (« Trouver les magasins près de moi » propose les magasins déjà connus de la base commune, triés par distance ; sinon création avec la position) → invitations. Tests mis à jour + 2 nouveaux (ustensiles, magasins proches puis création).
