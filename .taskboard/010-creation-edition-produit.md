---
id: '010'
status: done
priority: haute
estimate: ''
order: 100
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
# Page — Créer / corriger un produit

## Description
**Phase** : MVP · **Route** : `/products/new · /products/:id/edit`

Formulaire : code-barres, nom, marque, photo, quantité et unité (g, kg, ml, L, pièce, pack), valeurs nutritionnelles, rayon. Utilisé quand le produit est introuvable ou erroné.

### Fonctionnalités à brancher (étape 2, après l'interface)
- Enregistrement local mémorisé, validation des unités, upload photo

## Checklist
### Branchement (étape 2)
- [x] Création : code-barres facultatif, nom, marque, quantité + unité, nutrition, Nutri-Score, allergènes
- [x] Correction d'une fiche existante (marque la fiche comme vérifiée par le foyer)
- [x] Préremplissage depuis la recherche (`?name=`) et le scan (`?barcode=`)
- [x] Validation (nom, quantité > 0, code-barres 4–14 chiffres, nutrition ≥ 0, virgule décimale acceptée), code-barres déjà utilisé, double envoi bloqué
- [x] 8 tests
- [x] Photo du produit (pas d'envoi de fichier côté serveur pour l'instant)

## Commentaires

**Assistant IA** — 2026-11-04 23:00
Formulaire branché. L'ajout de photo a été retiré (aucun stockage de fichiers) ; la photo vient des sources en ligne quand elles en ont une.

**Assistant IA** — 2026-12-12 05:13
Photo du produit : envoi depuis le formulaire (réduite à 1280 px), stockée côté serveur ; corrige aussi la perte de la photo lors d'une modification de la fiche.
