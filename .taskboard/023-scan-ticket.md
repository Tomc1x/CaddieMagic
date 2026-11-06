---
id: '023'
status: done
priority: moyenne
estimate: ''
order: 230
wi: null
skills: []
depends_on:
  - '002'
ask_user_questions: null
refined: false
created: '2026-11-04T17:00:00.000Z'
updated: '2026-11-04T17:00:00.000Z'
validated_at: null
---
# Page — Scanner un ticket de caisse

## Description
**Phase** : V1 · **Route** : `/receipts/scan`

Photo ou import du ticket, recadrage, lancement de la lecture, progression.

### Fonctionnalités à brancher (étape 2, après l'interface)
- Upload, OCR (Tesseract), tâche de fond

## Checklist
### Interface (étape 1)
- [x] Photo ou import, lecture en cours, erreurs
- [x] Textes en anglais et français (i18n)
### Branchement (étape 2)
- [x] Route `/lists/:id/receipt`, atteinte en terminant les courses
- [x] Envoi de l'image et ouverture de la comparaison
- [x] Moteur absent : message clair et saisie à la main
- [x] Terminer sans ticket : les cochés vont au stock
- [x] Tests + vérifié dans Chrome à 360 px
- [ ] Recadrage de la photo (non fait)
- [ ] Lecture réelle d'une photo (Tesseract à installer)
- [ ] Validation

## Commentaires

**Assistant IA** — 2026-11-06 16:30
L'ancienne route `/receipts/scan` et l'entrée du menu « Plus » sont retirées : un ticket se scanne uniquement en fin de courses.
