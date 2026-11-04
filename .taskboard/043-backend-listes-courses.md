---
id: '043'
status: backlog
priority: haute
estimate: ''
order: 29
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
# Backend — listes de courses, temps réel et total par magasin

## Description
Listes partagées du foyer, articles (quantité, rayon, coché), archivage/duplication. Total estimé par magasin avec prix manquants estimés d'après les autres magasins (même règle que l'interface), classement des magasins par coût final. Mise à jour en temps réel par Server-Sent Events.
## Checklist
- [ ] Modèles ShoppingList, ListItem
- [ ] API listes et articles
- [ ] Calcul du total par magasin (prix relevés / estimés / inconnus)
- [ ] Flux SSE
- [ ] Tests

## Commentaires

