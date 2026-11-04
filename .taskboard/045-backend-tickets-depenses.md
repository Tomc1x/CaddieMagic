---
id: '045'
status: backlog
priority: moyenne
estimate: ''
order: 31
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
# Backend — tickets (OCR) et dépenses (V1)

## Description
Import d'un ticket, lecture par OCR (Tesseract, interface `OcrProvider` pour brancher un LLM de vision en option), rapprochement des lignes avec les produits, validation qui met à jour prix et stock. Dépenses par période, magasin, catégorie, budget.
## Checklist
- [ ] Modèles Receipt, ReceiptLine, Budget
- [ ] Tâche de fond OCR (Procrastinate)
- [ ] Rapprochement produit et correction
- [ ] API dépenses
- [ ] Tests

## Commentaires

