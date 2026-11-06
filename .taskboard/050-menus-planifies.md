---
id: '050'
status: todo
priority: haute
estimate: ''
order: 45
wi: null
skills: []
depends_on:
  - '049'
ask_user_questions: null
refined: false
created: '2026-11-06T22:00:00.000Z'
updated: '2026-11-06T22:00:00.000Z'
validated_at: null
---
# Courses planifiées à la semaine ou au mois

## Description
Un formulaire choisit la période. L'application propose des plats aimés et équilibrés, au moindre coût, puis remplit le planning et crée la liste de courses.

### Décisions du foyer (2026-11-06)
- Mois : à essayer avec une liste de fond et une liste de frais par semaine.
- Préférences : like/dislike sur des plats, profil établi à partir de leurs tags.
- Équilibre : repères simples et suivi calorique.
- Qualité : les plats faits maison sont permis, y compris pizza ou burger. Les plats déjà prêts sont évités dans tous les cas (nouilles instantanées, pâtes carbonara en pot).
- Exception : un plat prêt fabriqué dans le pays du foyer peut être toléré, jamais un plat importé. Le pays dépend de l'instance (France ici, autre chose en Belgique).
- Budget : proposer de définir un budget, et aussi de proposer le moins cher.
- IA : traduction et étiquetage des recettes, résultats enregistrés pour ne jamais rappeler le modèle. Pour l'instant réservée au propriétaire de l'instance ; l'option IA pour les autres foyers viendra plus tard.

## Checklist
- [ ] Étape 1 : fournisseur LLM compatible OpenAI, traduction et étiquetage enregistrés, essai sur 20 recettes
- [ ] Étape 2 : like/dislike et profil de goûts
- [ ] Étape 3 : générateur de menus (équilibre, budget, moins cher, exclusions), écran de proposition
- [ ] Étape 4 : planning et listes, semaine puis mois
- [ ] Étape 5 : suivi calorique estimé

## Commentaires

**Assistant IA** — 2026-11-06 22:00
Carte créée à partir de la discussion. Rien n'est développé. TheMealDB compte environ 790 recettes selon le comptage par catégorie, dont 28 françaises, sans nutrition ni prix.
