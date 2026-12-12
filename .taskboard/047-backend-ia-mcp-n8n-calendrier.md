---
id: '047'
status: doing
priority: basse
estimate: ''
order: 33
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
# Backend — agent IA, MCP, n8n et calendrier (V2)

## Description
Agent qui suggère la date et la liste des prochaines courses (stock, planning, prix, historique), LLM au choix (Ollama local ou clé fournie, jamais obligatoire), serveur MCP exposant stock/liste/planning, webhooks n8n, flux ICS en lecture.
## Checklist
- [x] Suggestion de date de courses
- [x] Interface LlmProvider, adapter Ollama, conseil facultatif
- [x] Serveur MCP sans dépendance, essayé en réel (outils, jeton refusé)
- [x] Webhooks n8n sortants et entrant
- [x] Flux ICS, essayé en réel
- [x] Tests
- [ ] Essai avec un vrai n8n et un vrai Ollama (couverts par des tests simulés seulement)
- [ ] Essai avec un vrai client MCP
- [ ] Écriture Google Calendar via n8n

## Commentaires

**Assistant IA** — 2026-11-06 18:30
Écart avec la conception : pas d'agent LLM. La suggestion repose sur des règles et le LLM ne fait que la commenter, si on le configure. Le MCP est écrit à la main pour éviter une dépendance et n'a été essayé qu'avec des requêtes HTTP.
