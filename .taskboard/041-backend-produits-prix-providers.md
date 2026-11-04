---
id: '041'
status: backlog
priority: haute
estimate: ''
order: 27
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
# Backend — produits, prix et cascade de sources

## Description
Modèle Product (code-barres, quantité + unité normalisée, nutrition, Nutri-Score, allergènes, source, confiance), relevés de prix (produit, magasin, date, prix, source) et calcul du prix au kg/L.

Cascade de providers branchables (interface `ProductProvider`) : Open Food Facts → autres bases gratuites → saisie manuelle mémorisée ; cache en base des codes-barres déjà résolus pour économiser les quotas.
## Checklist
- [ ] Modèles Product, PriceReading
- [ ] Interface ProductProvider + adapter Open Food Facts
- [ ] Cascade, cache et gestion des quotas
- [ ] API : recherche, fiche, création/correction, historique et tendance des prix
- [ ] Tests (providers simulés)

## Commentaires

