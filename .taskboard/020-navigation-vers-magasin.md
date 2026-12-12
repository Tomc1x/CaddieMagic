---
id: '020'
status: backlog
priority: haute
estimate: ''
order: 200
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
# Bouton « Y aller » (navigation native)

## Description
**Phase** : MVP · **Route** : (composant réutilisé)

**Pas de design d'interface** : le choix de l'application d'itinéraire est géré par le téléphone. Nous ne dessinons qu'un simple bouton « Y aller » (style bouton du design system), présent sur le choix du magasin, le détail magasin et le mode courses.

### Fonctionnalités à brancher
- Android : lien `geo:` (le système propose les applications installées : Waze, Google Maps, transports…)
- iOS : lien `maps://` (Apple Plans) ; Waze et Google Maps en options via lien profond si installés
- Ordinateur : ouverture de Google Maps dans un nouvel onglet
- Repli : copier l'adresse
- Mémoriser la préférence éventuelle dans les paramètres

## Checklist
- [ ] Bouton « Y aller » intégré (design system)
- [ ] Liens natifs par plateforme
- [ ] Repli adresse copiée
- [ ] Test sur Android et iOS

## Commentaires

