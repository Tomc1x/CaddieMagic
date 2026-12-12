---
id: '049'
status: done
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
updated: '2026-12-12T05:13:33'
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
- [x] Étape 1 : modèle Aliment, import de la taxonomie, rattachement des produits, fusion des doublons
- [x] Étape 2 : quantités nécessaires et conversions, dans les recettes et les listes
- [x] Étape 3 : choix parmi les produits déjà pris, aliment sur la liste, scan qui remplace
- [x] Étape 4 : stock et seuils par aliment, recettes et ticket par aliment
- [x] Étape 5 : prix entre marques, rayons hérités, basiques, substituts déclarés à la main
- [x] Tests, et parcours recette, liste, scan vérifié dans Chrome à 360 px
- [x] Liaison d'un ingrédient à un produit ou un aliment depuis le formulaire de recette
- [x] Estimation du prix d'une ligne sans marque dans le comparatif des magasins
- [ ] Validation

## Commentaires

**Assistant IA** — 2026-11-06 19:30
Carte créée à partir des décisions du foyer. Rien n'est développé. Taxonomie Open Food Facts essayée : 6 726 ingrédients, noms français et parents présents. La page de licence d'Open Food Facts indique ODbL pour la base, mais ne mentionne pas les taxonomies : à traiter comme ODbL, avec attribution visible.

**Assistant IA** — 2026-11-06 21:00
Les cinq étapes sont faites. Ajout non demandé : un aliment précis répond à un ingrédient général (demi-écrémé pour « lait »), jamais l'inverse ni entre aliments voisins. Corrigé au passage : deux recettes de la semaine comptaient chacune le même stock. Limites : une ligne sans marque n'a pas de prix dans le comparatif des magasins, et un volume demandé pour un produit au poids est estimé et signalé « à vérifier ».

**Assistant IA** — 2026-12-12 05:13
Lien ingrédient → aliment/produit dans le formulaire de recette. Une ligne sans marque est chiffrée d'après le produit de l'aliment le moins cher relevé dans chaque magasin (au kilo/litre/pièce si la quantité est connue, sinon au conditionnement ; moyenne des autres magasins sinon).
