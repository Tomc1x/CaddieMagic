# CaddieMagic — Conception (v0.1)

Statut : brouillon à valider. Source : carte `.taskboard/001-conception-du-projet.md`.

## 1. Principes directeurs

- **Une instance par foyer**, auto-hébergée (Dokploy). Pas de SaaS multi-tenant pour l'instant.
- **Multi-utilisateurs au sein d'un foyer** : comptes, rôle admin (gestion des utilisateurs), partage des listes, stocks, magasins.
- **100 % gratuit par défaut** : aucune dépendance à une API payante. Les options payantes sont possibles mais jamais requises.
- **Tout est branchable (adapters)** : produits, recettes, OCR de tickets, LLM. Ajouter une source = écrire un adapter, sans toucher au cœur.
- **Cascade de sources** : on interroge les providers dans l'ordre, le premier résultat fiable gagne ; sinon saisie manuelle, mémorisée pour la fois suivante.
- **i18n** : anglais (langue par défaut) et français.
- **PWA responsive**, mobile d'abord (scan en magasin), confortable sur ordinateur.

## 2. Périmètre fonctionnel

| Phase | Fonctionnalités |
|---|---|
| **MVP** | Comptes et foyer, liste de courses, scan code-barres, fiche produit (calories, Nutri-Score), magasins et rayons, stock |
| **V1** | Recettes selon le stock (quantités, ustensiles), ingrédients vers la liste, planning repas (matin/midi/soir, personnes, restes), scan de tickets (prix) |
| **V2** | Agent IA (date de courses optimale, budget), calendrier, automatisations n8n, serveur MCP |

## 3. Choix du serveur

Contexte : une instance par foyer, charge très faible, besoin d'un admin utilisateurs, de l'auth, d'un modèle relationnel, déploiement Dokploy.

| Option | Pour | Contre |
|---|---|---|
| **Django + Django Ninja** (recommandé) | Tu connais déjà Django. Admin intégré (gestion des utilisateurs offerte), auth/sessions, ORM + migrations, i18n natif. Ninja apporte une API typée et un OpenAPI sans le poids de DRF | Plus lourd que FastAPI au démarrage (~100 Mo RAM), temps réel moins natif |
| FastAPI + SQLModel | Très léger, async natif | Pas d'admin, auth et migrations à assembler : on reconstruit ce que Django donne |
| PocketBase | Un seul binaire, temps réel et admin inclus | Logique métier (cascade, agent, matching recettes) limitée et hors écosystème Python |

**Décision proposée : Django 5 + Django Ninja.** Pour rester léger :

- **Base** : PostgreSQL par défaut. SQLite (mode WAL) possible pour les très petites instances, car l'ORM abstrait la différence.
- **Serveur** : gunicorn avec `uvicorn` workers (2 workers suffisent), fichiers statiques et PWA servis par Caddy/Traefik de Dokploy, pas de Whitenoise dédié nécessaire.
- **Tâches de fond** (appels API, OCR, rappels) : Procrastinate (file de tâches sur PostgreSQL), donc **pas de Redis ni de Celery**. Alternative plus simple pour démarrer : `django-tasks`.
- **Temps réel** (liste partagée) : Server-Sent Events, pas de Channels/WebSocket.
- **Appels sortants** : `httpx` async, avec cache en base pour ne pas redemander un code-barres déjà résolu.

Le frontend change par rapport à la proposition précédente : **Vite + React + TypeScript + Tailwind + Motion** (et non Next.js). Avec un backend Django, le SSR de Next.js n'apporte rien et alourdit le déploiement. La PWA est un build statique.

## 4. Architecture

```
PWA (Vite/React)  ──HTTPS──►  Django Ninja API ──► PostgreSQL
 service worker                 │   ├─ Adapters produits  (OFF → UPCitemdb → …)
 cache hors-ligne               │   ├─ Adapters recettes  (TheMealDB → … cascade)
                                │   ├─ Adapter OCR tickets
                                │   ├─ Adapter LLM
                                │   └─ Procrastinate (tâches)
                                ├─► Serveur MCP (V2)
                                └─► Webhooks ◄──► n8n ──► Calendrier
```

### Interfaces d'adapters (cœur du projet)

```python
class ProductProvider(Protocol):
    name: str
    async def lookup(self, barcode: str) -> ProductData | None: ...

class RecipeProvider(Protocol):
    name: str
    async def search(self, ingredients: list[str], lang: str) -> list[RecipeData]: ...
```

Un provider est activé/ordonné dans la configuration de l'instance ; un échec ou un `None` passe au suivant. Les résultats portent leur source et un indicateur de confiance.

### Sources gratuites envisagées

- **Produits** : Open Food Facts (base), Open Products Facts / Open Beauty Facts, UPCitemdb (quota gratuit limité), saisie manuelle.
- **Recettes** : TheMealDB (gratuit, catalogue limité), recettes personnelles du foyer ; autres APIs ajoutables via adapter.
- **Tickets** : Tesseract (local, gratuit) en premier ; vision LLM en option.
- **LLM** : Ollama local ou clé fournie par l'utilisateur (optionnel).

## 5. Modèle de données (esquisse)

`Household` · `User` (rôle admin/membre) · `Product` (code-barres, nom, nutrition, source) · `Store` · `Aisle` (rayon, ordre dans le magasin) · `ProductAisle` · `StockItem` (quantité, unité, péremption) · `ShoppingList` · `ListItem` · `Recipe` · `RecipeIngredient` · `Utensil` / `HouseholdUtensil` · `MealPlan` (jour, repas, personnes, plat, restes) · `Receipt` · `Price` (produit, magasin, date) · `ProviderConfig`.

## 6. Déploiement

- Dokploy : un `docker-compose` avec `web` (Django), `worker` (Procrastinate), `db` (PostgreSQL), + build statique de la PWA servi par le proxy.
- Variables d'environnement pour tous les providers. Aucune clé requise pour démarrer.
- Sauvegardes : dump PostgreSQL planifié (n8n ou cron Dokploy).
- CI : GitHub Actions (lint, tests, build d'image).

## 7. Intégrations V2

- **Agent IA** : outils sur le stock, l'historique de consommation et les prix → proposition de date et de liste optimisée.
- **MCP** : expose stock, liste et planning à n'importe quel client MCP.
- **n8n** : webhooks sortants (stock bas, courses à prévoir) ; entrants (ajout à la liste).
- **Calendrier** : flux ICS en lecture (simple, gratuit), écriture Google Calendar via n8n.

## 8. Risques et points ouverts

1. **Couverture des produits** (marques locales) : la cascade et la saisie mémorisée limitent le risque.
2. **Qualité de l'OCR de tickets** : variable selon l'enseigne, prévoir une étape de correction manuelle.
3. **Scan caméra sur iOS** : `BarcodeDetector` est absent de Safari, utiliser `zxing-wasm` comme repli.
4. **Quotas des API gratuites** : cache agressif en base.
5. Quel LLM par défaut pour la V2 ? À décider quand on y arrive.
6. Design : voir carte 002 (direction chaleureuse/organique, micro-interactions seulement).
