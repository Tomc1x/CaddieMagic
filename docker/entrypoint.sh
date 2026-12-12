#!/bin/sh
# Au démarrage du conteneur : migrations, puis aliments d'Open Food Facts (une seule fois, sans bloquer si le réseau manque).
set -e
python manage.py migrate --noinput
python manage.py import_foods --if-empty || echo "Import des aliments reporté (réseau indisponible ?)"
python manage.py load_house_recipes || echo "Recettes maison non chargées"
exec "$@"
