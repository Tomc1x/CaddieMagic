# Déploiement — environnement de test (Dokploy)

Environnement **de test**, pas de production. Aucun e-mail ne sort : tout est attrapé par Mailpit.

## Adresses

| Service | Adresse | Accès |
|---|---|---|
| Application | https://caddiemagic.caraibinf.fr | comptes de l'application |
| Mailpit (e-mails attrapés) | https://mail.caddiemagic.caraibinf.fr | utilisateur `caddie`, mot de passe dans Dokploy → CaddieMagic › test › mailpit › Environment (`MP_UI_AUTH`) |

Les domaines sont modifiables dans Dokploy (onglet *Domains* de chaque service). En cas de changement du domaine de
l'application, mettre à jour aussi `DJANGO_ALLOWED_HOSTS`, `DJANGO_CSRF_TRUSTED_ORIGINS`, `PUBLIC_URL` et `VAPID_SUBJECT`.

## Projet Dokploy « CaddieMagic », environnement `test`

| Service | Type | Rôle |
|---|---|---|
| `app` | application (Dockerfile du dépôt) | Django + interface compilée, Tesseract pour les tickets |
| `postgres` | PostgreSQL 17 géré par Dokploy | base de données (volume persistant) |
| `redis` | Redis 7 géré par Dokploy | cache partagé (verrouillage des connexions) |
| `mailpit` | application (image `axllent/mailpit`) | attrape tous les e-mails |

Volume `caddiemagic-media` monté sur `/app/backend/media` : photos des produits et des recettes.

Au démarrage du conteneur : migrations, puis import des aliments d'Open Food Facts (une seule fois).

### Tâches planifiées (onglet *Schedules* de `app`)

- **Alertes du jour** — `python manage.py send_alerts`, tous les jours à 7 h : notifications de péremption, stock bas, courses prévues, prix (une seule fois chacune).
- **Catalogue de recettes** — `python manage.py import_recipes`, le dimanche à 4 h : nouvelles recettes de TheMealDB (le déjà importé est ignoré).

## Variables d'environnement de `app`

| Variable | Valeur en test |
|---|---|
| `MULTI_HOUSEHOLD` | `true` : chacun crée son foyer ou demande à en rejoindre un |
| `DATABASE_URL`, `REDIS_URL` | services internes Dokploy |
| `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USE_TLS` | Mailpit (`1025`, sans TLS) |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | notifications Web Push (`python manage.py vapid_keys` pour en générer) |
| `DJANGO_SECRET_KEY`, `DJANGO_ALLOWED_HOSTS`, `DJANGO_CSRF_TRUSTED_ORIGINS`, `DJANGO_USE_X_FORWARDED_HOST`, `PUBLIC_URL` | derrière Traefik |

Liste complète et commentée : `backend/.env.example`.

## Déploiement automatique

Un webhook GitHub (événement *push*) appelle Dokploy, qui reconstruit l'application **si la branche poussée est celle
suivie par le service `app`**.

- Aujourd'hui, la branche suivie est `feature/multi-foyer` (la pull request #2 n'est pas encore fusionnée).
- **Après la fusion dans `main`** : Dokploy → `app` → *General* → *Provider* : branche `main`. Dès lors, chaque push sur
  `main` redéploie l'environnement de test.

### CI GitHub Actions (prête, à activer)

`deploy/github-ci.yml` lance ruff, les migrations, pytest, la compilation et les tests de l'interface, et la construction
de l'image. Pour l'activer :

```bash
gh auth refresh -s workflow           # le jeton gh actuel n'a pas le droit « workflow »
mkdir -p .github/workflows && git mv deploy/github-ci.yml .github/workflows/ci.yml
```

Pour que le déploiement n'ait lieu qu'après des tests verts, remplacer alors le webhook GitHub par le secret
`DOKPLOY_DEPLOY_WEBHOOK` (adresse de déploiement du service `app` dans Dokploy, onglet *Deployments* › *Webhook URL*) :
la CI l'appelle à la fin des tests sur `main`.

## Développement local

```powershell
.\dev.ps1                                        # migrations, Django (8000) et Vite (5173)
docker compose -f docker-compose.dev.yml up -d   # Mailpit : http://localhost:8025
```

Dans `backend/.env` : `EMAIL_HOST=localhost`, `EMAIL_PORT=1025`, `EMAIL_USE_TLS=false`, et `MULTI_HOUSEHOLD=true` pour
essayer le multi-foyer.

## IA (facultative)

Les variables `LLM_*` sont déjà présentes dans l'environnement du service `app` sur Dokploy. Pour activer l'IA :
coller la clé OVHcloud AI Endpoints dans `LLM_API_KEY`, enregistrer, puis redéployer. Clé vide : l'IA reste désactivée
et rien d'autre n'en dépend. `LLM_PRICE_INPUT` / `LLM_PRICE_OUTPUT` (€ par million de jetons) servent au suivi des coûts.

## Recettes maison

Au démarrage, `load_house_recipes` ajoute les recettes françaises du quotidien livrées avec l'application
(`backend/apps/recipes/data/maison.json`). Une recette déjà présente est ignorée.
