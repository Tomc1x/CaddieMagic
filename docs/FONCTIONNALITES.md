# CaddieMagic — Fonctionnalités finales (v0.2)

Phases : **MVP** → **V1** → **V2**. Détail technique dans `CONCEPTION.md`.

## 1. Comptes et foyer (MVP)
- Création de compte, connexion, session persistante
- Rôles admin / membre ; l'admin gère les utilisateurs
- Invitation de membres, partage des listes, stocks, magasins, planning
- Interface en anglais (défaut) et français
- Une instance auto-hébergée par foyer

## 2. Produits et scan (MVP)
- Scan de code-barres (`BarcodeDetector`, repli `zxing-wasm` sur iOS), recherche manuelle
- Cascade de sources : Open Food Facts → autres bases gratuites → saisie manuelle mémorisée
- Correction d'une fiche par l'utilisateur, cache des résultats
- **Fiche produit** : nom, marque, photo, calories, macros, Nutri-Score, allergènes, source et confiance
- **Quantité du conditionnement** (ex. 500 ml, 250 g, 6 × 1 L) avec unité normalisée
- **Prix unitaire normalisé** (prix au kg / au L) pour comparer des formats différents

## 3. Suivi des prix (MVP)
- Prix relevé par produit, magasin et date (saisie, ticket, ou mise à jour rapide en magasin)
- **Historique des prix** par produit avec graphique
- Indicateur de tendance : hausse, baisse, stable
- Comparaison entre magasins : « moins cher ici que là-bas »
- Alerte de variation notable (V1)

## 4. Liste de courses (MVP)
- Ajout par scan, recherche, saisie libre ou depuis une recette
- Quantités et unités, cases à cocher en magasin
- Liste partagée en temps réel, plusieurs listes, historique et réutilisation
- Tri automatique par rayon selon le magasin choisi
- **Total estimé de la liste par magasin**
- **Choix du magasin selon le coût final** : classement des magasins par prix total, produits sans prix signalés, option « meilleur compromis prix / distance » (V1)

## 5. Magasins et rayons (MVP)
- Création de magasins par **géolocalisation** (identification rapide du lieu) ou saisie manuelle de l'adresse
- Modification manuelle possible à tout moment
- Rayons ordonnés selon le parcours du magasin, association produit ↔ rayon mémorisée
- **Bouton « Y aller »** : délègue au téléphone (lien natif `geo:` / `maps://`), qui propose ses propres applications d'itinéraire et de transport. Aucune interface de choix à concevoir
- Distance et horaires d'ouverture si disponibles

## 6. Stock (MVP)
- Inventaire avec quantités et unités, péremption et alertes
- Ajout depuis la liste cochée, le scan ou un ticket
- Seuil de stock bas → proposition d'ajout à la liste
- Décrément à la consommation, y compris via les repas planifiés

## 7. Tickets et dépenses (V1)
- Scan de ticket (Tesseract, vision LLM en option), correction manuelle
- Alimente l'historique des prix et le stock
- Vue des dépenses par période, magasin, catégorie

## 8. Recettes (V1)
- Adapters en cascade + recettes personnelles
- Suggestions selon le stock (quantités) et les ustensiles du foyer
- Ajout des ingrédients manquants à la liste, adaptation au nombre de personnes

## 9. Planning des repas (V1)
- Matin / midi / soir par jour, plat et personnes
- Gestion des restes, apprentissage des habitudes du foyer
- Génération de la liste de courses depuis le planning

## 10. Intelligence et intégrations (V2)
- Agent IA : date optimale des prochaines courses, optimisation économique, prévision de consommation
- Serveur MCP, webhooks n8n, calendrier (ICS en lecture, Google Calendar via n8n)
- Adapters extensibles : produits, recettes, OCR, LLM

## 11. Transverses
- PWA installable, mobile d'abord, responsive ordinateur
- Hors-ligne pour la liste en magasin, synchronisation au retour du réseau
- Accessibilité, déploiement Docker Compose sur Dokploy, gratuit par défaut

## Hors périmètre
SaaS multi-foyers hébergé, app native, commande ou livraison en ligne.

## Points d'attention
- **Prix** : stocker quantité + unité de base pour calculer un prix au kg/L comparable. Sans cela, la comparaison entre magasins est fausse.
- **Total par magasin** : n'est fiable que pour les produits qui ont un prix connu dans ce magasin. L'interface doit montrer la couverture (« 12/15 produits chiffrés »).
- **Géolocalisation** : demande de permission explicite, jamais bloquante, repli sur saisie manuelle.
- **Liens de navigation** : schémas d'URL (`waze://`, `https://www.google.com/maps/dir/?api=1`, `maps://`), sans clé API.
