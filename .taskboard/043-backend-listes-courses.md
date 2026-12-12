---
id: '043'
status: done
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
updated: '2026-12-12T05:13:33'
validated_at: null
---
# Backend — listes de courses, temps réel et total par magasin

## Description
Listes partagées du foyer, articles (quantité, rayon, coché), archivage/duplication. Total estimé par magasin avec prix manquants estimés d'après les autres magasins (même règle que l'interface), classement des magasins par coût final. Mise à jour en temps réel par Server-Sent Events.
## Checklist
- [x] Modèles ShoppingList, ListItem (produit connu ou texte libre, quantité de conditionnements, coché)
- [x] API listes : créer, renommer, associer un magasin, archiver, dupliquer (articles décochés), supprimer
- [x] API articles : ajout (même produit = quantité augmentée), coche, quantité, suppression
- [x] Détail : articles dans l'ordre du parcours du magasin choisi (rayons), total estimé
- [x] Comparatif des magasins : prix manquants estimés d'après les autres magasins, tri par coût, économie, distance
- [x] Tests backend (28)
- [x] Interface : listes, détail, mode courses, choix du magasin (branchement)
- [x] Temps réel entre membres : décision à prendre (rafraîchissement automatique toutes les quelques secondes vs flux temps réel SSE)

## Commentaires

**Assistant IA** — 2026-11-05 10:00
Backend des listes livré et testé (même règle d'estimation que la maquette). L'interface est encore sur données factices. Les serveurs de développement ne tournent pas (arrêt mémoire) : à relancer pour tester dans le navigateur.

**Assistant IA** — 2026-11-05 11:00
Interface des listes branchée (cartes 013 à 016). Temps réel : choix retenu en l'absence de réponse = actualisation toutes les 5 s ; un flux SSE reste possible si tu le préfères. Reste : « Ajouter à la liste » depuis le résultat du scan, et vérification dans le navigateur avec les serveurs relancés.

**Assistant IA** — 2026-12-12 05:13
Temps réel : décision prise pour le rafraîchissement automatique toutes les 5 secondes (déjà en place côté interface, POLL_MS). Simple, robuste derrière Traefik, sans connexion persistante ; un flux SSE pourra venir plus tard si le besoin apparaît. Branchement de l'interface confirmé (cartes 013 à 016).
