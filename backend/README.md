# CaddieMagic — backend

Django 5.2 + Django Ninja. Un foyer par instance, ou plusieurs avec `MULTI_HOUSEHOLD=true`.

Déploiement (Dokploy), Mailpit et tâches planifiées : voir [`docs/DEPLOIEMENT.md`](../docs/DEPLOIEMENT.md).

## Démarrer

```bash
cd backend
python -m venv .venv
.venv/Scripts/pip install -r requirements.txt -r requirements-dev.txt   # Windows ; .venv/bin/pip sous Linux/macOS
cp .env.example .env            # puis exporter les variables, ou les définir dans l'environnement
DJANGO_DEBUG=true python manage.py migrate
DJANGO_DEBUG=true python manage.py runserver
```

- API : http://127.0.0.1:8000/api/ · documentation interactive : `/api/docs` · administration : `/admin/`
- Frontend : `cd frontend && npm run dev` (le proxy Vite envoie `/api` vers Django, donc cookies et CSRF fonctionnent sans CORS).

## Tests et qualité

```bash
python -m pytest        # 21 tests (comptes, foyer, invitations, CSRF réel)
python -m ruff check .
```

## Règles de l'instance

**Un seul foyer** (par défaut) :
- **Le premier compte** créé devient admin et crée le foyer.
- Ensuite, on n'entre que par **invitation** (jeton à usage unique, valable 7 jours, lié à l'e-mail, stocké haché).
  `ALLOW_OPEN_SIGNUP=true` ouvre l'inscription à tous (désactivé par défaut).

**Multi-foyer** (`MULTI_HOUSEHOLD=true`) :
- L'inscription est libre ; le compte crée ensuite son foyer (il en devient admin) ou demande à en rejoindre un avec
  le **code du foyer** (Réglages › Foyer) : un admin accepte ou refuse, chacun est prévenu par e-mail et notification.
- Une invitation par e-mail fait toujours entrer directement dans le foyer.
- Retirer la variable plus tard ne supprime rien : les foyers existants restent, on n'en crée simplement plus.

**Données** : listes, stock, tickets, dépenses, planning, recettes personnelles, habitudes, intégrations et réglages
d'aliments sont **privés au foyer** (`request.household`, toutes les routes l'exigent). Produits, aliments, magasins,
rayons, prix relevés et recettes importées forment une **base commune** à tous les foyers ; « mes magasins », favoris et
ustensiles possédés restent propres à chaque foyer.

- Le foyer doit toujours avoir au moins un admin.
- Connexion : 5 échecs par e-mail → blocage de 15 minutes.

## Authentification

Session par cookie + CSRF (l'interface est servie sur la même origine que l'API).
Le client appelle `GET /api/auth/csrf` (pose le cookie `csrftoken`), puis envoie sa valeur dans l'en-tête `X-CSRFToken`
pour toute requête d'écriture, y compris la connexion et l'inscription.

## Points d'attention

- Le verrouillage de connexion utilise le cache par défaut (mémoire locale) : avec plusieurs workers gunicorn, le compteur est
  par processus. Pour un foyer c'est acceptable ; à passer sur un cache partagé si besoin.
- Production : `DJANGO_SECRET_KEY` est obligatoire, les cookies passent en `Secure`, HSTS activé.

## Lecture des tickets

La lecture des photos utilise Tesseract, à installer sur la machine avec les langues `fra` et `eng`.
Sous Windows : `winget install UB-Mannheim.TesseractOCR`, puis ajouter la langue française et renseigner
`TESSERACT_CMD` si l'exécutable n'est pas dans le `PATH`. Sans Tesseract, l'application reste utilisable :
elle l'explique et propose de saisir le ticket à la main.

## Accès externes

- **MCP** : `POST /api/mcp`, avec `Authorization: Bearer <jeton>`, à activer dans Réglages › Intégrations.
- **n8n entrant** : `POST /api/hooks/list-items` avec le même jeton, corps `{"label": "Pain"}`.
- **n8n sortant** : événements `low_stock` et `trip_planned`, envoyés à l'adresse du webhook.
- **Calendrier** : adresse privée `/api/calendar.ics?token=…`, affichée une fois le flux activé.

## Aliments

`python manage.py import_foods` importe les aliments de la taxonomie d'Open Food Facts (licence ODbL), puis rattache
les produits, ingrédients et articles de liste. La commande se relance sans risque : elle conserve vos choix.
Sans import, l'application crée les aliments au fil de l'eau, sans traduction anglais-français.

## Recettes et IA

- `python manage.py import_recipes` copie le catalogue TheMealDB en local, sans IA. La commande se relance sans risque.
- `python manage.py enrich_recipes --limit 20` traduit et étiquette les recettes avec le modèle configuré dans `backend/.env`
  (`LLM_API_KEY`). Le résultat reste en base : une recette traitée n'est jamais renvoyée au modèle. La commande affiche le coût
  réel et s'arrête au premier refus de la clé.
- Sans clé, tout fonctionne : les recettes restent en anglais et leurs étiquettes viennent de règles simples.

Pour OVHcloud, la clé se génère dans l'espace Public Cloud, rubrique AI Endpoints, onglet des clés d'API.
