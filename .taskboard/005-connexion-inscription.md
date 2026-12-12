---
id: '005'
status: done
priority: haute
estimate: ''
order: 50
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
# Page — Connexion et inscription

## Description
**Phase** : MVP · **Route** : `/login · /signup`

Formulaires de connexion et de création de compte, mot de passe oublié, choix de la langue.

### Fonctionnalités à brancher (étape 2, après l'interface)
- Auth Django (sessions), validation, réinitialisation du mot de passe

## Checklist
### Interface (étape 1)
- [x] Maquette mobile et ordinateur, états, i18n EN/FR
### Branchement (étape 2)
- [x] Connexion (e-mail + mot de passe), erreurs serveur affichées, blocage après 5 échecs (429)
- [x] Inscription : amorçage de l'instance, sur invitation (e-mail verrouillé), inscription ouverte si activée
- [x] Retour à la page demandée (`?next=`, protégé contre les redirections vers un autre site)
- [x] Tests : 77 frontend + 34 backend, vérifié dans Chrome contre le vrai serveur
- [x] Mot de passe oublié : lien généré par l'admin (valable 24 h, usage unique) et, si un SMTP est configuré, lien court par e-mail (1 h)

## Commentaires

**Assistant IA** — 2026-11-04 21:00
Branché sur l'API Django. Vérifié de bout en bout dans Chrome (parcours admin + invité dans deux contextes isolés). Deux défauts n'étaient visibles qu'avec le vrai serveur et ont été corrigés avec leurs tests : vérification d'origine CSRF derrière le proxy (`X-Forwarded-Host`), et message d'erreur mélangeant deux langues.
**Reste** : « mot de passe oublié » — le lien a été retiré de l'écran de connexion car il n'y a pas d'envoi d'e-mail. À décider : SMTP (gratuit via un compte existant) ou réinitialisation par l'admin.

**Assistant IA** — 2026-11-05 00:30
Décision prise avec toi : réinitialisation par l'admin ET par e-mail. Livré avec 21 tests backend et 14 tests interface ; vérifié dans Chrome (lien à usage unique, ancien mot de passe refusé, nouveau accepté, sessions ouvertes fermées). Sans SMTP, la page « Mot de passe oublié » renvoie vers l'admin ; sans fuite d'information sur l'existence d'un compte, et limité à 3 demandes par heure et par adresse.
