---
id: '049'
status: todo
priority: haute
estimate: ''
order: 40
wi: null
skills: []
depends_on:
  - '044'
  - '046'
ask_user_questions: null
refined: true
created: '2026-11-06T19:30:00.000Z'
updated: '2026-11-06T19:30:00.000Z'
validated_at: null
---
# Aliments et quantités nécessaires

## Description
Ajouter une notion d'aliment (« Beurre ») entre les recettes et les produits précis (« Président 250 g »), et raisonner en quantités nécessaires dans les recettes comme dans les courses.

### Décisions du foyer (2026-11-06)
- Option retenue : une couche « aliment », et non des produits parents.
- Quand un ingrédient manque, on choisit parmi les produits déjà pris, même épuisés.
- Une liste peut garder un aliment sans marque. Le scan en magasin ajoute alors le produit et remplace l'aliment.
- Si un paquet ne couvre pas le besoin, l'aliment disparaît quand même : la ligne passe au nombre de paquets nécessaire et l'interface dit clairement d'en prendre autant.
- Pas d'équivalence : le lait entier ne remplace pas le demi-écrémé.
- Les quantités nécessaires sont importantes, dans les recettes et dans les courses.
- Les 9 aspects étudiés sont retenus : stock regroupé, choix en rayon, ticket, prix entre marques, rayons, fusion des doublons, basiques, substituts, conversions.

## Checklist
- [ ] Étape 1 : modèle Aliment, import de la taxonomie, rattachement des produits, fusion des doublons
- [ ] Étape 2 : quantités nécessaires et conversions, dans les recettes et les listes
- [ ] Étape 3 : choix parmi les produits déjà pris, aliment sur la liste, scan qui remplace
- [ ] Étape 4 : stock et seuils par aliment, recettes et ticket par aliment
- [ ] Étape 5 : prix entre marques, rayons hérités, basiques, substituts déclarés à la main
- [ ] Tests et vérification dans le navigateur à chaque étape

## Commentaires

**Assistant IA** — 2026-11-06 19:30
Carte créée à partir des décisions du foyer. Rien n'est développé. Taxonomie Open Food Facts essayée : 6 726 ingrédients, noms français et parents présents. La page de licence d'Open Food Facts indique ODbL pour la base, mais ne mentionne pas les taxonomies : à traiter comme ODbL, avec attribution visible.
