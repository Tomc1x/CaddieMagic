---
id: '046'
status: backlog
priority: moyenne
estimate: ''
order: 32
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
# Backend — recettes et planning des repas (V1)

## Description
Recettes via providers en cascade (TheMealDB, recettes personnelles), correspondance avec le stock (quantités) et les ustensiles, ajout des ingrédients manquants à la liste, planning matin/midi/soir avec personnes et restes, génération de la liste de courses.
## Checklist
- [ ] Modèles Recipe, RecipeIngredient, Utensil, MealPlan
- [ ] Interface RecipeProvider + adapter TheMealDB
- [ ] Matching stock ↔ ingrédients
- [ ] Génération de liste depuis le planning
- [ ] Tests

## Commentaires

