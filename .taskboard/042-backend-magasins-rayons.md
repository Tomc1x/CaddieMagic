---
id: '042'
status: done
priority: haute
estimate: ''
order: 28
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
# Backend — magasins et rayons

## Description
Magasins (adresse, coordonnées, horaires, favori), rayons ordonnés par magasin, association produit ↔ rayon mémorisée par magasin. Création par géolocalisation (coordonnées envoyées par le client) ou saisie manuelle.
## Checklist
- [ ] Modèles Store, Aisle, ProductAisle
- [ ] API CRUD + réordonnancement des rayons
- [ ] Distance depuis une position donnée
- [ ] Tests

## Commentaires

**Assistant IA** — 2026-11-05 03:00
Backend magasins et rayons livré (tests inclus). Reste : attribution d'un produit à un rayon depuis l'interface (route prête), à brancher avec les listes (carte 043).
