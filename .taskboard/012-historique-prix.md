---
id: '012'
status: done
priority: haute
estimate: ''
order: 120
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
# Page — Historique des prix d'un produit

## Description
**Phase** : MVP · **Route** : `/products/:id/prices`

Graphique d'évolution, tableau des relevés (date, magasin, prix, prix au kg/L), filtre par magasin et période, comparaison « ici / là-bas », ajout manuel d'un relevé, indicateur de tendance.

### Fonctionnalités à brancher (étape 2, après l'interface)
- Stockage des relevés, calcul des tendances, comparaison entre magasins, saisie rapide

## Checklist
### Branchement (étape 2)
- [x] Graphique par magasin, relevés du plus récent au plus ancien avec prix au kg/L
- [x] Filtre par magasin (requête serveur), évolution depuis le premier relevé
- [x] Ajout d'un prix : magasin, prix (virgule acceptée, 2 décimales max), date (pas dans le futur)
- [x] Aucun magasin : invitation à en créer ; aucun prix : état vide ; erreur avec « Réessayer »
- [x] 9 tests + vérifié dans Chrome
- [x] Suppression d'un relevé depuis l'interface (l'API existe : auteur ou admin)

## Commentaires

**Assistant IA** — 2026-11-04 23:00
Historique branché. Les relevés de démonstration utilisent les trois magasins créés en local.

**Assistant IA** — 2026-12-12 05:13
Suppression d'un relevé : en place (auteur, admin de son foyer, ou modérateur de l'instance en multi-foyer).
