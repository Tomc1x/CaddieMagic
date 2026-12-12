---
id: '009'
status: done
priority: haute
estimate: ''
order: 90
wi: null
skills: []
depends_on:
  - '002'
ask_user_questions: null
refined: false
created: '2026-11-04T17:00:00.000Z'
updated: '2026-12-12T05:13:33'
validated_at: null
---
# Page — Fiche produit

## Description
**Phase** : MVP · **Route** : `/products/:id`

Photo, nom, marque, **quantité du conditionnement (ex. 500 ml, 250 g)**, calories et macros, Nutri-Score, allergènes, source et confiance. Prix actuel par magasin avec **tendance (hausse/baisse)** et prix au kg/L, rayon par magasin, actions (liste, stock). Lien vers l'historique des prix.

### Fonctionnalités à brancher (étape 2, après l'interface)
- Lecture produit, normalisation quantité/unité, prix par magasin, tendance, ajout liste/stock

## Checklist
### Branchement (étape 2)
- [x] Fiche chargée depuis l'API : nom, marque, quantité du conditionnement, photo, Nutri-Score, allergènes, valeurs nutritionnelles (masquées si inconnues)
- [x] Prix par magasin : dernier prix, **tendance** (hausse/baisse/stable, avec texte en plus de la flèche), prix au kg/L, magasin le moins cher
- [x] Source et niveau de confiance ; avertissement + lien de correction sous 70 %
- [x] États : chargement, produit introuvable, erreur avec « Réessayer », aucun prix
- [x] 10 tests + vérifié dans Chrome avec de vrais relevés
- [x] Ajouter à la liste / au stock (retirés tant que les cartes 043 et 044 ne sont pas branchées)

## Commentaires

**Assistant IA** — 2026-11-04 23:00
Fiche branchée. Les boutons « Ajouter à la liste / au stock » ont été **retirés** : ils affichaient une confirmation sans rien enregistrer.

**Assistant IA** — 2026-11-05 14:00
Ajout de l'encart « Vu ailleurs » : prix récents (90 jours) constatés par la communauté Open Prices, avec la médiane, indicatifs et non enregistrés dans l'historique. Décision prise avec toi : Open Prices sert de prix par défaut quand le foyer n'en a aucun (ordre : prix du magasin > moyenne de tes autres magasins > Open Prices > inconnu). Les listes l'utilisent et le signalent (« N d'après Open Prices »). Limite : couverture inégale (Coca-Cola 33 cl : aucun prix récent, donc laissé inconnu).

**Assistant IA** — 2026-12-12 05:13
Ajout à la liste et au stock rebranchés sur la fiche produit.
