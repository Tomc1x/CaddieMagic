---
id: '046'
status: done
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
- [x] Modèles Recipe, RecipeIngredient, Utensil, MealSlot ; habitudes sur le foyer
- [x] Interface RecipeProvider + adapter TheMealDB
- [x] Correspondance stock et ingrédients, quantités comprises, vocabulaire anglais-français de base
- [x] Génération de liste depuis le planning, ajout des manquants, décrément en cuisinant
- [x] Restes et répétition hebdomadaire
- [x] Tests

## Commentaires

**Assistant IA** — 2026-11-06 18:30
Vérifié avec la vraie API TheMealDB : 20 résultats, import et génération d'une liste de 16 ingrédients. Limite connue : TheMealDB est en anglais et le dictionnaire anglais-français reste court, donc un ingrédient peut paraître manquant alors qu'il est au stock.
