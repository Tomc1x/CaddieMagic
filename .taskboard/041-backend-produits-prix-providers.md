---
id: '041'
status: done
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
updated: '2026-12-12T05:13:33'
validated_at: null
---
# Backend — produits, prix et cascade de sources

## Description
Modèle Product (code-barres, quantité + unité normalisée, nutrition, Nutri-Score, allergènes, source, confiance), relevés de prix (produit, magasin, date, prix, source) et calcul du prix au kg/L.

Cascade de providers branchables (interface `ProductProvider`) : Open Food Facts → autres bases gratuites → saisie manuelle mémorisée ; cache en base des codes-barres déjà résolus pour économiser les quotas.
## Checklist
- [x] Modèles Product, PriceReading, Store (+ contraintes : quantité > 0, prix > 0, code-barres unique ou vide)
- [x] Unités et prix comparables au kg / litre / pièce
- [x] Interface `ProductProvider` + adaptateurs Open Food Facts (et bases sœurs) et UPCitemdb, ordre réglable (`PRODUCT_PROVIDERS`)
- [x] Cascade : base locale → sources dans l'ordre → erreur « sources injoignables » (jamais mémorisée) ou « introuvable » (mémorisé 24 h)
- [x] Validation du chiffre de contrôle GS1 des codes-barres
- [x] API : recherche, fiche avec prix par magasin et tendances, création, correction, suppression (admin), prix (ajout, historique, suppression auteur/admin)
- [x] 171 tests (sources simulées, sans réseau) + vérification réelle contre Open Food Facts
- [x] Recherche en ligne par texte (Open Food Facts) — à décider

## Commentaires

**Assistant IA** — 2026-11-04 23:00
Backend produits livré. Constat réel : Open Food Facts retrouve Nutella et Coca-Cola ; UPCitemdb (dernier recours) renvoie parfois un résultat peu fiable (confiance 0,5), signalé dans l'interface.

**Assistant IA** — 2026-12-12 05:13
Recherche en ligne par texte : en place (Open Food Facts, page de recherche).
