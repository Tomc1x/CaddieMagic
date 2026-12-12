---
id: '040'
status: done
priority: haute
estimate: ''
order: 26
wi: null
skills: []
depends_on:
  - '001'
ask_user_questions: null
refined: false
created: '2026-11-04T19:00:00.000Z'
updated: '2026-12-12T05:13:33'
validated_at: null
---
# Backend — socle Django, comptes et foyer

## Description
Projet Django 5.2 + Django Ninja dans `backend/`. Une instance = un foyer.

- Utilisateur par e-mail, rôles admin/membre, foyer unique par instance
- Premier compte = admin ; ensuite inscription sur invitation (jeton à usage unique, haché, lié à l'e-mail, 7 jours)
- Session + CSRF, verrouillage après 5 échecs de connexion
- API : `/auth/*`, `/me`, `/household`, membres (rôle, retrait), invitations
- Documentation OpenAPI (`/api/docs`), admin Django, SQLite par défaut / PostgreSQL via `DATABASE_URL`

## Checklist
- [x] Projet Django, réglages par variables d'environnement
- [x] Modèles Household, User, Invitation + migrations
- [x] API comptes, foyer, membres, invitations
- [x] CSRF réellement vérifié (test dédié) et testé avec le vrai serveur
- [x] 21 tests pytest, ruff sans erreur
- [x] Proxy Vite `/api` → Django
- [x] Brancher le frontend (cartes 005, 006, 035)
- [x] Dockerfile et déploiement (carte 048)

## Commentaires
**Assistant IA** — 2026-11-04 19:00
Socle livré sur `feature/backend`. Voir `backend/README.md`.
Décisions à valider :
- Inscription fermée par défaut (premier compte admin, puis invitation) ; `ALLOW_OPEN_SIGNUP=true` pour l'ouvrir.
- Les invitations ne sont pas envoyées par e-mail : l'admin reçoit un jeton à transmettre (aucun SMTP requis). Un envoi par e-mail est possible plus tard.
- Verrouillage de connexion en cache mémoire (par processus) : suffisant pour un foyer.
- Mots de passe : validateurs Django (8 caractères minimum, pas trop courant).

**Assistant IA** — 2026-12-12 05:13
Frontend branché (cartes 005, 006, 035). Dockerfile multi-étapes et déploiement sur Dokploy (environnement de test) : https://caddiemagic.caraibinf.fr. Multi-foyer ajouté (MULTI_HOUSEHOLD).
