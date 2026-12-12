---
id: '037'
status: done
priority: basse
estimate: ''
order: 370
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
# Page — Alertes et notifications

## Description
**Phase** : V1 · **Route** : `/notifications`

Centre d'alertes : péremptions, stock bas, variations de prix, courses à prévoir ; réglages par type.

### Fonctionnalités à brancher (étape 2, après l'interface)
- Génération d'alertes, Web Push (optionnel)

## Checklist
- [x] Péremptions, stock bas, variations de prix, courses prévues, tickets à vérifier
- [x] Réglages par type
- [x] Tests
- [x] Web Push (non fait : les alertes restent dans l'application)
- [ ] Validation

## Commentaires

**Assistant IA** — 2026-11-06 18:30
Alertes calculées à la demande. Aucune notification n'est envoyée hors de l'application.

**Assistant IA** — 2026-12-12 05:13
Web Push : abonnement par appareil dans les réglages des alertes ; envois dans la langue de chaque membre (stock sous le seuil, courses prévues, demande d'adhésion, bienvenue) ; tâche quotidienne `send_alerts` planifiée sur Dokploy à 7 h (péremption, stock bas, courses, prix), une seule fois par alerte.
