---
id: '036'
status: doing
priority: moyenne
estimate: ''
order: 360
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
# Page — Paramètres et profil

## Description
**Phase** : MVP · **Route** : `/settings`

Profil, langue, thème, unités, devise, notifications, service de navigation préféré, export des données.

### Fonctionnalités à brancher (étape 2, après l'interface)
- Préférences utilisateur, export

## Checklist
### Branchement (étape 2)
- [x] Profil : nom modifiable, e-mail en lecture seule
- [x] Langue enregistrée sur le serveur (suit l'utilisateur d'un appareil à l'autre)
- [x] Thème et application d'itinéraire préférée (mémorisés sur l'appareil)
- [x] Changement de mot de passe, déconnexion
- [ ] Export des données (retiré : pas de backend)
- [ ] Devise et unités (retirées : à rouvrir avec le modèle de prix, carte 041)

## Commentaires

**Assistant IA** — 2026-11-04 21:00
Partie « compte » branchée. L'export, la devise et les unités ont été retirés de l'écran pour ne pas afficher des réglages sans effet.
