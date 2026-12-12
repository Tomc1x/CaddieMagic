---
id: '035'
status: done
priority: haute
estimate: ''
order: 350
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
# Page — Foyer et membres (admin)

## Description
**Phase** : MVP · **Route** : `/settings/household`

Liste des membres, invitations, rôles admin/membre, retrait d'un membre, informations du foyer.

### Fonctionnalités à brancher (étape 2, après l'interface)
- Gestion utilisateurs, invitations, permissions

## Checklist
### Interface (étape 1)
- [x] Liste des membres, détails du foyer, feuilles d'invitation et de confirmation
### Branchement (étape 2)
- [x] Membres : liste, changement de rôle, retrait avec confirmation
- [x] Invitations : création (lien à copier), liste des invitations en attente, révocation
- [x] Nom du foyer et nombre de personnes modifiables (admin), lecture seule pour un membre
- [x] Garde-fous serveur : dernier admin protégé, impossible de se retirer soi-même
- [x] Tests + vérifié dans Chrome (admin et membre)

## Commentaires

**Assistant IA** — 2026-11-04 21:00
Branché et vérifié. Un membre retiré est renvoyé à la connexion à sa prochaine requête.
