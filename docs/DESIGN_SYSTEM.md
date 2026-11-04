# CaddieMagic — Design system v0.1

Direction : **chaleureux / organique**, mouvement limité aux **micro-interactions**.
Livrables : `design/tokens.css` (source de vérité), `design/styleguide.html` (aperçu vivant), `design/check-contrast.py` (validation WCAG).

## Principes
1. **Un carnet, pas un tableau de bord** : papier crème, encre brune, filets en pointillés, grain léger.
2. **L'étincelle safran est réservée au « magique »** : scan, suggestions IA. Elle ne sert jamais de décoration.
3. **Jamais la couleur seule** : une hausse de prix est toujours ▲ + signe + libellé accessible.
4. **Mobile d'abord** : cibles de 48 px, actions principales à portée de pouce, scan au centre de la barre d'onglets.
5. **Performance** : pas de 3D, pas de scrollytelling ; animations CSS (transform/opacité), désactivées en « mouvement réduit ».

## Fondations
| Domaine | Choix |
|---|---|
| Couleurs | OKLCH. Argile (action), sauge (succès/stock), safran (magie), prix ▲/▼, Nutri-Score A–E |
| Thèmes | Clair et sombre, suit le système, forçable via `data-theme` |
| Typo | Fraunces (titres, prix), Instrument Sans (interface). Échelle fluide `clamp()` |
| Formes | Rayons 10/16/24 px, pilule pour les boutons, « galet » pour les éléments signature |
| Ombres | 3 niveaux, teintées chaudes |
| Mouvement | 150/250/400 ms, ressort pour le retour tactile |

## Composants du guide
Boutons (principal, secondaire, fantôme, étincelle), champs avec erreur, pastilles, Nutri-Score, fiche produit avec prix et tendance, ligne de liste, comparatif de magasins, feuille « Y aller », barre d'onglets, toast, squelette de chargement.

## Accessibilité
- `python design/check-contrast.py` : texte courant ≥ 7:1, texte secondaire et boutons ≥ 4.5:1, focus ≥ 3:1, en clair et en sombre. **État actuel : 0 échec.**
- Focus visible sur tout, lien d'évitement, `aria-label` sur les graphiques et le Nutri-Score.

## À faire (suite de la carte 003)
- Vérifier le contraste du texte sur les pastilles Nutri-Score (C, D en particulier).
- Définir : tableaux, onglets internes, menus, sélecteur de date, graphique de prix complet, états vides illustrés.
- Choisir les icônes (jeu cohérent, trait arrondi) à la place des emojis du guide.
- Auto-héberger les polices pour la production (pas de Google Fonts dans l'app, vie privée et hors-ligne).
- Porter les tokens vers Tailwind au démarrage du frontend.
