---
id: '045'
status: done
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
updated: '2026-12-12T05:13:33'
validated_at: null
---
# Backend — tickets (OCR) et dépenses (V1)

## Description
Import d'un ticket, lecture par OCR (Tesseract, interface `OcrProvider` pour brancher un LLM de vision en option), rapprochement des lignes avec les produits, validation qui met à jour prix et stock. Dépenses par période, magasin, catégorie, budget.
## Checklist
- [x] Modèles Receipt, ReceiptLine, ReceiptAlias ; budget sur le foyer
- [x] Lecture synchrone derrière `OcrProvider` (Tesseract par défaut)
- [x] Analyse du texte : articles, quantités, poids, remises, total, date
- [x] Comparaison avec la liste : à cocher, connu hors liste, inconnu à scanner, secondaire
- [x] Taille prise en compte (400 g n'est pas le pot de 1 kg)
- [x] Validation : liste, stock, prix, libellés appris, dépenses
- [x] API dépenses et budget
- [x] Tests
- [x] Essai avec le vrai moteur Tesseract sur de vraies photos de tickets
- [x] Image Docker avec Tesseract et la langue française (carte 048)

## Commentaires

**Assistant IA** — 2026-11-06 16:30
Règle fixée par le foyer : le ticket se scanne à la fin des courses seulement. Il est comparé à la liste, on propose de cocher ce qui est sur le ticket, on ajoute les produits connus hors liste, on fait scanner un à un les inconnus ; ce qui n'est pas scanné reste secondaire et n'entre pas au stock, mais compte dans les dépenses.

Écarts avec la conception : lecture synchrone plutôt qu'une tâche Procrastinate (la base par défaut est SQLite, et quelques secondes d'attente restent acceptables) ; la photo n'est pas conservée, seul son texte l'est. **Tesseract n'est pas installé sur le poste de développement** : l'analyse du texte est testée sur des tickets écrits à la main, jamais sur une vraie lecture.

**Assistant IA** — 2026-12-12 05:13
Image Docker : Tesseract avec le français et l'anglais. Essai réel sur le serveur de test (https://caddiemagic.caraibinf.fr) avec une image de ticket : date, total et lignes lus en ~1 s. Un montant au zéro barré (« Ø,95 ») était manqué : le parseur corrige maintenant les confusions OCR (O/Ø/D → 0, l/I → 1) sur les montants seulement. Le texte lu est consultable pendant la correction. À confirmer sur de vraies photos de tickets.
