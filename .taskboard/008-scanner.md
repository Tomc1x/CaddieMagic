---
id: '008'
status: done
priority: haute
estimate: ''
order: 80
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
# Page — Scanner un produit

## Description
**Phase** : MVP · **Route** : `/scan`

Caméra plein écran, cadre de visée, lampe torche, saisie manuelle du code, résultat en feuille modale avec actions : ajouter à la liste, au stock, voir la fiche.

### Fonctionnalités à brancher (étape 2, après l'interface)
- BarcodeDetector/zxing-wasm, cascade de providers, cache, produit introuvable → création

## Checklist
### Interface (étape 1)
- [x] Plein écran, cadre de visée, lampe torche, saisie manuelle, feuilles de résultat
### Branchement (étape 2)
- [x] Recherche par code-barres : base locale puis cascade de sources (API)
- [x] Lecture par la caméra : API native `BarcodeDetector`, sinon lecteur WebAssembly local (`zxing-wasm`, chargé à la demande)
- [x] Produit trouvé / introuvable (création préremplie) / sources injoignables (réessayer) / code invalide
- [x] Caméra refusée ou indisponible (HTTP) : message clair, saisie manuelle toujours possible
- [x] Lampe torche si la caméra la gère ; caméra libérée en quittant la page ; pas de double recherche
- [x] `/scan?code=…` (depuis la recherche) lance la recherche immédiatement
- [x] 14 tests + vérifié dans Chrome (saisie, vraie base Open Food Facts, fausse caméra EAN-13 → « Produit trouvé » en 0,3 s)
- [ ] Test sur un vrai téléphone (caméra réelle, éclairage) — à faire dès qu'on a HTTPS (carte 048)
- [x] « Ajouter à la liste / au stock » depuis le résultat (cartes 043 et 044)

## Commentaires

**Assistant IA** — 2026-11-04 23:00
Scanner branché. Sur Chrome ordinateur et Safari iPhone, l'API native de lecture n'existe pas : le repli WebAssembly prend le relais (+947 Ko, téléchargés seulement dans ce cas). **Non testé sur un vrai téléphone** : la caméra exige HTTPS (sauf localhost), voir la carte 048.

**Assistant IA** — 2026-12-12 05:13
Ajout à la liste et au stock disponibles depuis le produit trouvé. HTTPS disponible : le test sur un vrai téléphone peut se faire sur https://caddiemagic.caraibinf.fr.
