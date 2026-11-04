---
id: '003'
status: doing
priority: haute
estimate: ''
order: 30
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
# Page — Design system et identité visuelle

## Description
**Phase** : MVP · **Route** : `(transverse)`

Palette chaleureuse/organique, typographie, espacements, rayons, ombres, icônes, composants de base (bouton, champ, carte, feuille modale, toast, onglets), thème clair et sombre, tokens, règles de micro-interactions.

### Fonctionnalités à brancher (étape 2, après l'interface)
- Aucun (livrable de design et bibliothèque de composants)

## Checklist
### Interface (étape 1)
- [x] Direction visuelle validée (chaleureux/organique)
- [x] Tokens couleurs, typo, formes, ombres, mouvement (`design/tokens.css`)
- [x] Thèmes clair et sombre
- [x] Contrastes validés (`design/check-contrast.py`)
- [x] Guide de style visuel (`design/styleguide.html`)
- [ ] Jeu d'icônes
- [ ] Composants restants (tableaux, onglets, menus, date, graphique complet, états vides)
- [ ] Contraste du texte sur Nutri-Score
- [ ] États : vide, chargement, erreur, hors-ligne
- [ ] Accessibilité (contrastes, focus, lecteur d'écran)
- [ ] Textes en anglais et français (i18n)
- [ ] Intégration de la page avec données factices
### Branchement (étape 2)
- [ ] Brancher les fonctionnalités listées ci-dessus
- [ ] Tests
- [ ] Validation

## Commentaires

**Assistant IA** — 2026-11-04 18:00
Tokens, thèmes clair/sombre, contrastes validés (0 échec) et guide de style livrés (`design/`). Nutri-Score revu : segments francs, le grade actif est agrandi et dépasse du cadre. Feuille « Y aller » retirée (gérée par le système, voir carte 020). Composants portés en React dans `frontend/src/components/ui.tsx` (icônes : Phosphor). Reste : tableaux, menus, sélecteur de date, états vides illustrés, contraste du texte sur Nutri-Score C/D.
