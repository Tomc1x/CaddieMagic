# CaddieMagic — Style Reference
> Un carnet de courses chaleureux, pas une application de plus.

**Theme:** light · **Source:** derived from the project's `design/tokens.css` and `design/styleguide.html` (v0.1) on 2026-12-07

Values in this file are for reading. `theme.css` is the source of truth.

## Summary

Direction chaleureuse et organique : papier crème, encre brune, argile
(terracotta) pour l'action, sauge pour le calme et le succès, et une seule
étincelle de safran pour tout ce qui est « magique » (scan, suggestions IA).
Les formes sont généreuses (pilules, rayons de 16 à 24 px, un « galet »
organique pour les éléments signature) et les ombres sont chaudes, jamais
noires. Les titres et les prix sont en Fraunces, l'interface en Instrument
Sans. L'application est d'abord mobile, avec des cibles tactiles de 48 px.

Le code a aussi un **thème sombre** (`design/tokens.css`, `[data-theme="dark"]`).
Il n'est pas encore repris ici. On l'ajoutera comme design system secondaire
quand on maquettera en sombre.

Correspondance avec le code : les tokens nommés de `theme.css`
(`--text-xs`…`--text-3xl`, `--space-1`…`--space-8`, `--radius-*`,
`--shadow-1`…`3`, `--radius-blob`, `--touch`, `--font-ui`) ont les mêmes noms
que dans `design/tokens.css`. Les couleurs de la palette portent des noms
descriptifs. La colonne « Code » des Colors donne le nom côté front.

## Colors

| Name | Token | Value | Role | Code |
|---|---|---|---|---|
| Papier crème | `--color-cream-paper` | `oklch(97.5% 0.012 85)` | Fond de l'app | --paper |
| Carte | `--color-card-white` | `oklch(99% 0.006 85)` | Cartes et panneaux | --surface |
| Avoine | `--color-oat` | `oklch(94.5% 0.02 80)` | Zones en retrait, champs de saisie | --surface-2 |
| Lin | `--color-linen-line` | `oklch(86% 0.02 75)` | Filets, bordures, séparateurs en pointillés | --line |
| Encre brune | `--color-brown-ink` | `oklch(25% 0.03 45)` | Texte principal, icônes, texte sur safran | --ink, --on-saffron |
| Terre d'ombre | `--color-umber` | `oklch(42% 0.03 50)` | Texte secondaire, prix stable | --ink-2, --price-flat |
| Argile | `--color-clay` | `oklch(52% 0.15 38)` | Action principale, onglet actif, liens | --clay |
| Argile foncée | `--color-clay-deep` | `oklch(47% 0.15 38)` | Survol de l'action principale | --clay-hover |
| Crème | `--color-cream` | `oklch(98% 0.01 85)` | Texte sur argile | --on-clay |
| Lavis d'argile | `--color-clay-wash` | `oklch(92% 0.04 45)` | Pastilles, fond des vignettes produit, survol du bouton fantôme | --clay-soft |
| Sauge | `--color-sage` | `oklch(46% 0.07 150)` | Succès, stock OK, case cochée | --sage |
| Lavis de sauge | `--color-sage-wash` | `oklch(93% 0.035 140)` | Fond du meilleur magasin, pastille « stock OK » | --sage-soft |
| Safran | `--color-saffron` | `oklch(84% 0.15 88)` | L'étincelle « magic » : bouton Scan, suggestions IA. Jamais décoratif | --saffron |
| Brique | `--color-brick` | `oklch(46% 0.16 28)` | Prix en hausse, erreurs | --price-up |
| Fougère | `--color-fern` | `oklch(44% 0.1 155)` | Prix en baisse | --price-down |
| Bleu focus | `--color-focus-blue` | `oklch(45% 0.17 260)` | Anneau de focus clavier uniquement | --focus |
| Nutri A | `--color-nutri-a` | `oklch(52% 0.13 150)` | Nutri-Score uniquement | --nutri-a |
| Nutri B | `--color-nutri-b` | `oklch(62% 0.15 130)` | Nutri-Score uniquement | --nutri-b |
| Nutri C | `--color-nutri-c` | `oklch(82% 0.16 95)` | Nutri-Score uniquement | --nutri-c |
| Nutri D | `--color-nutri-d` | `oklch(68% 0.16 60)` | Nutri-Score uniquement | --nutri-d |
| Nutri E | `--color-nutri-e` | `oklch(55% 0.18 30)` | Nutri-Score uniquement | --nutri-e |

Les cinq couleurs Nutri sont les seules couleurs de palette qu'une page
utilise directement, et seulement dans le Nutri-Score (`product-card`).

## Roles

| Role | Token | Points at | Value |
|---|---|---|---|
| Page background | `--color-surface` | `--color-cream-paper` | `oklch(97.5% 0.012 85)` |
| Raised surface | `--color-surface-raised` | `--color-card-white` | `oklch(99% 0.006 85)` |
| Sunken surface (fields) | `--color-surface-sunken` | `--color-oat` | `oklch(94.5% 0.02 80)` |
| Text | `--color-ink` | `--color-brown-ink` | `oklch(25% 0.03 45)` |
| Muted text | `--color-ink-muted` | `--color-umber` | `oklch(42% 0.03 50)` |
| Border | `--color-border` | `--color-linen-line` | `oklch(86% 0.02 75)` |
| Primary action | `--color-brand` | `--color-clay` | `oklch(52% 0.15 38)` |
| Primary hover | `--color-brand-hover` | `--color-clay-deep` | `oklch(47% 0.15 38)` |
| Text on primary | `--color-on-brand` | `--color-cream` | `oklch(98% 0.01 85)` |
| Accent surface | `--color-accent` | `--color-clay-wash` | `oklch(92% 0.04 45)` |
| Link | `--color-link` | `--color-clay` | `oklch(52% 0.15 38)` |
| Danger | `--color-danger` | `--color-brick` | `oklch(46% 0.16 28)` |
| Success | `--color-success` | `--color-sage` | `oklch(46% 0.07 150)` |
| Success surface | `--color-success-soft` | `--color-sage-wash` | `oklch(93% 0.035 140)` |
| Warning | `--color-warning` | `--color-saffron` | `oklch(84% 0.15 88)` |
| Magic spark | `--color-spark` | `--color-saffron` | `oklch(84% 0.15 88)` |
| Text on spark | `--color-on-spark` | `--color-brown-ink` | `oklch(25% 0.03 45)` |
| Price up | `--color-price-up` | `--color-brick` | `oklch(46% 0.16 28)` |
| Price down | `--color-price-down` | `--color-fern` | `oklch(44% 0.1 155)` |
| Price flat | `--color-price-flat` | `--color-umber` | `oklch(42% 0.03 50)` |
| Focus ring | `--color-focus` | `--color-focus-blue` | `oklch(45% 0.17 260)` |
| Display face | `--font-display` | — | `"Fraunces", "Iowan Old Style", Georgia, serif` |
| Body face | `--font-body` | `--font-ui` | `"Instrument Sans", system-ui, -apple-system, "Segoe UI", sans-serif` |

## Typography

**Fraunces** (variable, axes SOFT et opsz) pour les titres et les chiffres
de prix : graisse 600 pour les titres, 700 pour les prix, avec
`font-variant-numeric: tabular-nums` sur tous les montants. Le code
l'utilise avec `font-variation-settings: "SOFT" 80, "opsz" 72`.
**Instrument Sans** (variable) pour l'interface : 400 pour le courant, 600
pour les libellés, les boutons et les pastilles, 700 pour les tendances de
prix. Les deux polices sont livrées dans `assets/fonts/` (licence SIL OFL),
copiées depuis `@fontsource-variable` du front.

Les tailles sont fluides (`clamp()`), exactement comme dans le code.

### Type scale

| Step | Size token | Size | Leading token | Leading | Tracking token | Tracking |
|---|---|---|---|---|---|---|
| caption | `--text-caption` | `clamp(0.75rem, 0.73rem + 0.1vw, 0.8125rem)` | `--leading-caption` | `1.4` | — | — |
| body-sm | `--text-body-sm` | `clamp(0.875rem, 0.85rem + 0.1vw, 0.9375rem)` | `--leading-body-sm` | `1.5` | — | — |
| body | `--text-body` | `clamp(1rem, 0.97rem + 0.15vw, 1.0625rem)` | `--leading-body` | `1.55` | — | — |
| subheading | `--text-subheading` | `clamp(1.125rem, 1.07rem + 0.3vw, 1.3125rem)` | `--leading-subheading` | `1.3` | — | — |
| heading-sm | `--text-heading-sm` | `clamp(1.375rem, 1.25rem + 0.6vw, 1.75rem)` | `--leading-heading-sm` | `1.1` | `--tracking-heading-sm` | `-0.01em` |
| heading | `--text-heading` | `clamp(1.75rem, 1.5rem + 1.2vw, 2.5rem)` | `--leading-heading` | `1.1` | `--tracking-heading` | `-0.01em` |
| display | `--text-display` | `clamp(2.25rem, 1.8rem + 2.2vw, 3.5rem)` | `--leading-display` | `1.1` | `--tracking-display` | `-0.01em` |

## Spacing & shapes

Base de 4 px, densité confortable. L'échelle complète du code
(`--space-1` à `--space-8`) reste disponible. Les rôles en sont des alias.

| Step | Token | Value |
|---|---|---|
| xs | `--space-xs` | `0.25rem` |
| sm | `--space-sm` | `0.5rem` |
| md | `--space-md` | `1rem` |
| lg | `--space-lg` | `2rem` |
| xl | `--space-xl` | `3rem` |
| 2xl | `--space-2xl` | `4.5rem` |

Pas intermédiaires fréquents : `--space-3` (0.75rem) entre éléments d'une
rangée, `--space-5` (1.5rem) pour le padding horizontal des boutons.

### Radius

| Element | Token | Value |
|---|---|---|
| Petits contrôles | `--radius-sm` | `10px` |
| Champs, magasin mis en avant, toast | `--radius-md` | `16px` |
| Cartes | `--radius-lg` | `24px` |
| Boutons, pastilles | `--radius-pill` | `999px` |
| « Galet » : vignette produit, bouton Scan | `--radius-blob` | `62% 38% 55% 45% / 48% 58% 42% 52%` |

### Shadows

| Use | Token | Value |
|---|---|---|
| Cartes, bouton principal | `--shadow-card` | `0 1px 2px oklch(30% 0.04 50 / 0.1)` |
| Survol, bouton Scan, Nutri actif | `--shadow-2` | `0 4px 14px oklch(30% 0.04 50 / 0.12)` |
| Toast, téléphone, couches flottantes | `--shadow-overlay` | `0 14px 36px oklch(30% 0.04 50 / 0.18)` |

### Layout

| Measure | Token | Value |
|---|---|---|
| Largeur max (web) | `--page-max-width` | `1100px` |
| Cible tactile | `--touch` | `48px` |

Mobile d'abord : écrans de 390 px, padding latéral `--space-md`, sections
espacées de `--space-xl`, cartes à `--space-md` de padding et
`--space-md` entre elles.

## Components

Chaque composant est un fichier sous `design-systems/default/components/`.

### Bouton — `button.html`
Variantes `tone=primary | secondary | ghost | spark`. Pilule de 48 px de haut,
Instrument Sans 600. Primary : `--color-brand` sur `--color-on-brand`, ombre
`--shadow-card` (survol `--color-brand-hover`). Secondary : surface relevée
et bordure `--color-border`. Ghost : texte `--color-link` (survol
`--color-accent`). Spark : `--color-spark`, réservé aux actions « magiques ».
Un seul bouton primary par écran.

### Pastille — `chip.html`
Variantes `tone=neutral | clay | sage | spark`. Étiquettes d'état et de
méta-information, `--radius-pill`, `--text-body-sm` 600.

### Champ — `field.html`
Variantes `state=default | error`. Libellé 600, champ sur
`--color-surface-sunken` à `--radius-md`, aide en `--text-caption`. En erreur,
bordure et aide en `--color-danger`, avec un message qui dit quoi faire.

### Carte — `card.html`
Conteneur générique : `--color-surface-raised`, bordure `--color-border`,
`--radius-lg`, `--shadow-card`, titre Fraunces. Son contenu est un slot.

### Carte produit — `product-card.html`
Vignette en galet sur `--color-accent`, nom, marque et conditionnement, prix
en Fraunces 700 tabulaire, tendance (▲ `--color-price-up`, ▼
`--color-price-down`, toujours avec flèche et libellé), Nutri-Score et
pastille kcal.

### Élément de liste — `list-item.html`
Variantes `done=no | yes`. Rangée de 48 px, case ronde, quantité à droite en
chiffres tabulaires, séparateur pointillé. Cochée : `--color-success` et nom
barré en `--color-ink-muted`.

### Titre de rayon — `aisle-heading.html`
Petites capitales espacées (`--text-caption`, 600, tracking 0.08em) en
`--color-ink-muted`, au-dessus des éléments d'un même rayon.

### Ligne magasin — `store-row.html`
Variantes `best=yes | no`. Nom, distance et couverture des prix, total en
Fraunces. Le meilleur magasin a un fond `--color-success-soft`.

### Barre d'onglets — `tabbar.html`
Cinq onglets en bas d'écran (Accueil, Listes, Scan, Stock, Plus). L'onglet
actif est en `--color-brand`. Le Scan est central, surélevé, en galet
`--color-spark` : c'est l'action signature.

### Toast — `toast.html`
Retour bref en bas d'écran : fond `--color-ink`, texte `--color-surface`,
`--radius-md`, `--shadow-overlay`.

## Do's and Don'ts

### Do
- Poser le texte en `--color-ink` sur `--color-surface`, et les cartes en `--color-surface-raised`.
- Garder une seule action `--color-brand` par écran.
- Réserver `--color-spark` au scan et aux suggestions IA.
- Toujours doubler une couleur de prix (`--color-price-up`, `--color-price-down`) d'une flèche et d'un libellé.
- Écrire tous les montants en `--font-display` avec chiffres tabulaires.
- Garder des cibles tactiles d'au moins `--touch`.
- Préférer des squelettes de chargement aux roues.

### Don't
- Pas de noir pur, ni pour le texte ni pour les ombres : les ombres sont chaudes.
- Pas de safran décoratif, ni de couleur Nutri hors du Nutri-Score.
- Pas de `--color-danger` comme accent : il signale une erreur ou une hausse.
- Pas de coins carrés : au minimum `--radius-sm`.
- Pas de texte courant centré sur plus de deux lignes.

## Agent prompt guide

| Use | Token | Value |
|---|---|---|
| Fond | `--color-surface` | `oklch(97.5% 0.012 85)` |
| Texte | `--color-ink` | `oklch(25% 0.03 45)` |
| Texte secondaire | `--color-ink-muted` | `oklch(42% 0.03 50)` |
| Carte | `--color-surface-raised` | `oklch(99% 0.006 85)` |
| Bordure | `--color-border` | `oklch(86% 0.02 75)` |
| Action principale | `--color-brand` | `oklch(52% 0.15 38)` |
| Étincelle magic | `--color-spark` | `oklch(84% 0.15 88)` |
| Succès | `--color-success` | `oklch(46% 0.07 150)` |

1. *Écran d'accueil mobile (390 px) :* fond `--color-surface`, salutation en `--font-display` `--text-heading-sm`, une carte d'alertes (produits bientôt périmés, baisses de prix) puis la barre d'onglets.
2. *Liste de courses :* une carte avec titre de rayon, éléments de liste et, en bas, une pastille sage « 12/15 produits chiffrés » et le total en Fraunces 700.
3. *Fiche produit :* la carte produit en tête, la courbe du prix sur 6 mois en `--color-price-up` ou `--color-price-down`, puis un bouton primary « Ajouter à la liste ».
4. *Comparatif magasins :* lignes magasin, la meilleure en premier, puis un bouton primary pleine largeur « Y aller ».
