---
id: '048'
status: backlog
priority: haute
estimate: ''
order: 34
wi: null
skills: []
depends_on:
  - '001'
ask_user_questions: null
refined: false
created: '2026-11-04T19:00:00.000Z'
updated: '2026-11-04T19:00:00.000Z'
validated_at: null
---
# Déploiement — Docker, Dokploy, CI et sauvegardes

## Description
Dockerfile multi-étapes (build du frontend + Django/gunicorn), `docker-compose` pour Dokploy (web, worker, PostgreSQL), HTTPS via le proxy de Dokploy, sauvegardes PostgreSQL planifiées, GitHub Actions (ruff, pytest, tsc, build).
## Checklist
- [ ] Dockerfile et compose
- [ ] Servir le frontend (build statique) avec repli SPA
- [ ] Variables d'environnement et secrets
- [ ] Sauvegardes planifiées
- [ ] CI GitHub Actions

## Commentaires

