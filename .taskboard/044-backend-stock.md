---
id: '044'
status: done
priority: haute
estimate: ''
order: 30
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
# Backend — stock du foyer

## Description
Stock (quantité, unité, emplacement, péremption, seuil), mouvements (ajout, consommation), alertes péremption et stock bas, ajout depuis la liste cochée ou le scan.
## Checklist
- [x] Modèles StockItem, StockMovement
- [x] API stock et mouvements (liste filtrée, résumé, ajout avec fusion, édition, ajustement, suppression, historique)
- [x] Indicateurs péremption et seuil bas dans l'API
- [x] Transfert des produits cochés d'une liste vers le stock
- [x] Tests
- [x] Notifications d'alerte (carte 037)

## Commentaires

**Assistant IA** — 2026-11-06 13:55
Backend du stock terminé, appliqué à la base locale et exercé depuis le navigateur. L'envoi d'alertes reste à la carte 037 : ici, les alertes sont seulement affichées dans l'application.

**Assistant IA** — 2026-12-12 05:13
Notifications d'alerte : stock sous le seuil envoyé en Web Push (carte 037).
