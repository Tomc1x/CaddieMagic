---
id: '001'
status: backlog
priority: moyenne
estimate: ''
order: 10
wi: null
skills: []
depends_on: []
ask_user_questions: null
refined: false
created: '2026-11-04T16:07:54.717Z'
updated: '2026-11-04T16:39:32.863Z'
validated_at: null
---
# Conception du projet

## Description
Ce projet à pour but de créé une application de gestion des courses (un peu comme une gestion de stock de la maison). Au lieu d'une simple application de liste de courses on pourra grace a cette derniere scanner des produits pour les ajouters dans sa liste de courses, avoir les informations caloriques, nutriscore etc. On pourra faire des "Magasins" pour ranger les produits par "rayons" et pouvoir retrouver facilement son produit quand on fera ses courses, pouvoir gérer le stock et qu'un programme ou un agent puisse de facon intélligente suggerer une date des prochaines courses en étant optimisant de facon economique la gestion des courses, tout cela ne sont que des propositions et cette carte ne sert qu'a l'explication du contexte. Ce qui en découle est une discution sur la conception de A à Z les technologies utiliser, l'intégration d'une IA , d'un MCP, d'un calendrier, de n8n d'une tache de liste. On doit périmetrer tout le projet avant tout et voir quel fonctionnalités mettre quel avantage et inconvénient. quel style choisir et comment se ferait le déploiement bref, il faut TOUT penser.

Pour le scan, on ne va pas se limiter a l'utilisation d'une seule API. J'ai vue qu'il y avait open food facts et pleins d'autres, le but est d'avoir la vériter, l'utilisateur dois retrouver le produit qu'il cherche. On utilise une api si le produit n'est pas trouver on essaie avec une autre. Etc,Etc. 

Si il existe des API pour des recettes. Il serait intéréssant de penser a une fonctionnalités qui propose des recettes selon ce que l'on a en stock en pensant a la quantité d'ingrédients et aux outils que l'utilisateur a.

De plus, si l'utilisateur veut faire des courses selon des recette on doit pouvoir avoir la possibilités d'ajouter les ingrédients dans la liste de courses. On devrait également pouvoir configurer des plats et des quantités (de personnes)  par jours (en ajoutant matin midi et soir) avec une possible gestion du reste pour pouvoir vraiment entrainer l'application aux habitudes du Foyer.

## Checklist


## Commentaires
**Vous** — 04/11 12:39
Type d'app : PWA responsive.
Stack : Je suis d'accord avec la stack proposé. 
Il faut savoir que je n'hébergerais pas pour tout le monde chaque foyer aura son instance a lui pour le moment. On peut créer des comptes, gérer les utilisateur ( pour l'admin) et partager des listes des stocks etc. pour les recettes on fait cascade également. 
Coter serveur j'aurais dis d'utiliser django mais il faut que ce soit léger mais optimiser pour l'app, que pense tu que l'on devrait faire ? 
Sinon le reste je suis d'accord, le foyer est multi utilisateurs, tout dois etre utilisable gratuit pour le moment tout dois etre sous adapters pour permettre d'autres intégrations au cas ou que ce soit pour les api de recettes ou de produits. En auto hebergement j'ai un dokploy.Pour la récupération des prix je n'avais pas pensé aux tickets c'est une bonne idée. pour la langue on fait francais et anglais, anglais en priorité.
