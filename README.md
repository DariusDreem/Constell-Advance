# Constellation

1. **Le projet** : un suivi de progression personnel en forme de constellation, où chaque objectif est une étoile qui se débloque quand ses prérequis sont atteints.
2. **Qui appelle l'API** : le site web Next.js (Server Actions) et, par l'API REST `/api/v1` décrite en OpenAPI, une appli mobile ou des scripts. Ni objets connectés, ni partenaires.
3. **Les 3 actions principales** : créer un domaine, ajouter un palier (étoile) avec ses prérequis, marquer un palier comme atteint.
4. **Les données principales** : utilisateur, centre, domaine, palier (étoile), prérequis.
5. **Règle métier** : un palier ne peut pas être marqué atteint tant que tous ses prérequis ne le sont pas (refus : « Ce palier est verrouillé : atteins d'abord ses prérequis. »).

Suivi de progression personnel présenté comme une constellation : toi au centre, une branche par
domaine (créatif, sportif, financier…), une étoile par palier. Une étoile se débloque quand ses
prérequis sont atteints, comme dans un arbre de compétences.

## Sommaire

- [Documentation](#documentation)
- [Lancer le site](#lancer-le-site)
- [Activer les comptes (Supabase)](#activer-les-comptes-supabase)
- [Commandes](#commandes)
- [API REST](#api-rest)
  - [Documentation et authentification](#documentation-et-authentification)
  - [Inventaire des ressources](#inventaire-des-ressources)
  - [Attributs des représentations](#attributs-des-représentations)
  - [Arbre des URI](#arbre-des-uri)
  - [Table des points d'entrée](#table-des-points-dentrée)
  - [Erreurs](#erreurs)
  - [Règles métier](#règles-métier)
  - [Exemple complet](#exemple-complet)
  - [Sécurité](#sécurité)
- [Organisation du code](#organisation-du-code)
- [Règles de placement](#règles-de-placement)
- [Animations et mouvement réduit](#animations-et-mouvement-réduit)
- [Accessibilité](#accessibilité)

## Documentation

| Document | Contenu |
| -------- | ------- |
| [Architecture](docs/architecture.md) | Services, couches du code, trajet d'une requête, modèle de données, choix techniques (schémas Mermaid) |
| [Manuel de déploiement](docs/deploiement.md) | Base Supabase, réglages d'authentification, projet Vercel, vérifications, retour arrière |
| [Environnement de test local](docs/environnement-local.md) | Supabase dans Docker, pour jouer les parcours avec un compte sans toucher à la production |
| [Manuel d'utilisation](docs/manuel-utilisateur.md) | Le site pas à pas, le clavier, les messages, et l'API pour les développeurs |
| [Manuel de mise à jour](docs/mise-a-jour.md) | Livrer une modification, dépendances, Next.js, migrations, contrat de l'API, versions |
| [CI/CD](docs/ci-cd.md) | Jobs de la CI, règles qui protègent `main`, CodeQL, Dependabot, déploiement par Vercel |
| [Sécurité de l'API et du site](docs/securite-api.md) | Contrat, jetons, OAuth 2.0, droits et scopes, CSP, journal de sécurité, données personnelles |
| [Analyse OWASP Top 10 (2025)](docs/owasp-top-10.md) | Les dix risques, les protections en place, ce qui reste |
| [Grille RGAA 4.1.2](docs/grille-rgaa.md) | Audit d'accessibilité critère par critère |
| [Tests de bout en bout](docs/tests-de-bout-en-bout.md) | Playwright et axe-core, parcours automatisés et manuels |
| [Cahier de recettes](docs/cahier-de-recettes.md) | Scénarios, résultats attendus, tests et résultats |
| [Plan de correction](docs/plan-de-correction.md) | Traitement d'une anomalie, registre, corrections planifiées |
| [Requêtes de refus](http/README.md) | Requêtes à lancer à la main contre l'API, et leurs résultats |
| [Contrat OpenAPI](docs/openapi.json) | Document OpenAPI 3.1 de l'API, aussi servi sur `/api/docs` |
| [Journal des modifications](CHANGELOG.md) | Ce qui a changé, version par version |

## Lancer le site

```bash
npm install
npm run dev
```

Puis ouvre http://localhost:3000. Sans configuration, le site affiche un **ciel de démonstration** :
tout fonctionne, mais rien n'est enregistré. La documentation de l'API est sur
http://localhost:3000/api/docs.

## Activer les comptes (Supabase)

Pour essayer les comptes sans projet Supabase, avec Docker : `npm run local:start`, puis
`npm run local:dev` ([environnement de test local](docs/environnement-local.md)). Pour relier le
site à un projet hébergé :

1. Crée un projet sur https://supabase.com (offre gratuite).
2. Dans le projet, ouvre **SQL Editor**, colle le contenu de
   [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql) et exécute-le, puis
   fais de même avec [`0002_hubs.sql`](supabase/migrations/0002_hubs.sql) (plusieurs centres)
   et [`0003_hub_positions.sql`](supabase/migrations/0003_hub_positions.sql) (centres déplaçables),
   puis [`0004_token_scopes.sql`](supabase/migrations/0004_token_scopes.sql) (scopes des jetons de
   l'API, vérifiés aussi par la base) et
   [`0005_delete_account.sql`](supabase/migrations/0005_delete_account.sql) (suppression de son
   compte par l'utilisateur).
   Sans ces migrations, le site fonctionne sans la fonctionnalité correspondante.
3. Copie `.env.example` vers `.env.local` et renseigne l'URL du projet et sa clé publique
   (**Project Settings → API**).
4. Dans **Authentication → URL Configuration**, ajoute `http://localhost:3000/auth/callback`
   aux URL de redirection.
5. Relance `npm run dev`.

Pour mettre le site en ligne (Vercel, réglages de l'authentification, vérifications), voir le
[manuel de déploiement](docs/deploiement.md).

L'API a besoin de Supabase : sans `.env.local`, ses routes répondent **503**. Il lui faut aussi les
migrations : un centre ne peut pas être créé tant que `0002` n'a pas été exécutée (**503**), ni un
jeton limité à la lecture tant que `0004` ne l'a pas été (**503**).

## Commandes

| Commande                | Rôle                                                          |
| ----------------------- | ------------------------------------------------------------- |
| `npm run dev`           | Serveur de développement                                      |
| `npm run build`         | Compilation de production                                     |
| `npm run lint`          | ESLint                                                        |
| `npm run typecheck`     | Vérification des types TypeScript                             |
| `npm test`              | Tests du code serveur et des composants React (Vitest)        |
| `npm run test:coverage` | Les mêmes tests avec la couverture (seuil : 80 % des lignes)  |
| `npm run test:e2e`      | Tests de bout en bout et audit axe, site compilé, en démonstration (Playwright) |
| `npm run lint:openapi`  | Valide le contrat `docs/openapi.json` (Redocly, règles strictes)              |
| `npm run openapi:update`| Régénère `docs/openapi.json` après une modification de l'API                  |
| `npm run local:start`   | Démarre un Supabase local dans Docker ; `local:stop` l'arrête, `local:reset` vide sa base |
| `npm run local:dev`     | Serveur de développement relié au Supabase local              |

Avant le premier `npm run test:e2e`, `npx playwright install chromium` télécharge le navigateur de
test. Ce que couvrent ces tests, et les parcours avec compte qui restent manuels :
[docs/tests-de-bout-en-bout.md](docs/tests-de-bout-en-bout.md).

La recette rassemble tous ces tests. Le [cahier de recettes](docs/cahier-de-recettes.md) liste
chaque scénario, son résultat attendu, le test qui le vérifie et son résultat. Le
[plan de correction](docs/plan-de-correction.md) décrit le traitement d'une anomalie et tient le
registre des anomalies corrigées et des corrections planifiées.

## API REST

L'API expose le même ciel que le site, avec les mêmes règles : elles sont écrites une seule fois,
dans `lib/services/`, et appelées par les Server Actions comme par les routes REST. Elle échange
du JSON en UTF-8 et sa version fait partie de l'URI (`/api/v1`). Chaque utilisateur ne voit et ne
modifie que son propre ciel (row level security de Supabase).

### Documentation et authentification

| Quoi                                      | Où                                                 |
| ----------------------------------------- | -------------------------------------------------- |
| Documentation interactive (Swagger UI)    | http://localhost:3000/api/docs                     |
| Document OpenAPI 3.1                      | http://localhost:3000/api/v1/openapi.json          |

Deux façons de s'authentifier :

- **Jeton** (applis, scripts) : `POST /api/v1/auth/token` avec un email et un mot de passe
  (flux OAuth 2.0 « password »), puis l'en-tête `Authorization: Bearer <access_token>` sur chaque
  requête. Le jeton expire (`expires_in`, en secondes, une heure au plus) ; le `refresh_token` en
  donne un nouveau (flux « refresh_token »). `POST /api/v1/auth/logout` ferme la session : le
  `refresh_token` ne sert plus. Le bouton *Authorize* de la documentation obtient le jeton pour toi.
- **Cookie du site** : connecté sur le site, la session est envoyée automatiquement. Les écritures
  ne sont alors acceptées que depuis le site lui-même (sinon **403**), pour qu'un autre site ne
  puisse pas agir avec ce cookie.

Deux **scopes** limitent ce qu'un jeton peut faire : `sky:read` (lire son ciel) et `sky:write`
(créer, modifier, supprimer ; donne aussi `sky:read`). Le paramètre `scope` de
`POST /api/v1/auth/token` les choisit ; sans lui, le jeton a les deux, comme la session du site. Un
jeton qui n'a pas le scope d'une opération reçoit **403** `insufficient_scope`, et la base de
données le refuse aussi : un jeton `sky:read` ne peut pas écrire, même en appelant Supabase
directement. Le détail est dans [docs/securite-api.md](docs/securite-api.md#scopes).

Les schémas du document OpenAPI sont générés à partir des schémas Zod qui valident les requêtes,
et un test vérifie que chaque route de `app/api/v1/` y est décrite, avec ses méthodes : le document
ne peut pas diverger du code. Le contrat est aussi versionné dans `docs/openapi.json`, validé par
Redocly en CI, et des tests de contrat vérifient que les réponses réelles de l'API respectent ses
schémas ([docs/securite-api.md](docs/securite-api.md#1-contrat-de-lapi--publié-vérifié-respecté)).

### Inventaire des ressources

URI relatives à `/api/v1`.

| Ressource              | Nature                               | URI                              | Représentation      | Opérations                     | Données (Supabase)                     |
| ---------------------- | ------------------------------------ | -------------------------------- | ------------------- | ------------------------------ | -------------------------------------- |
| Ciel                   | Vue agrégée, lecture seule           | `/sky`                           | `Sky`               | Lire                           | Toutes les tables de l'utilisateur     |
| Centres                | Collection                           | `/hubs`                          | `Hub[]`             | Lister, créer                  | `hubs`                                 |
| Centre                 | Élément                              | `/hubs/{id}`                     | `Hub`               | Lire, remplacer, supprimer     | `hubs`                                 |
| Placement des centres  | Sous-ressource unique                | `/hubs/placement`                | `HubPlacement`      | Remplacer, effacer             | `hubs.x`, `hubs.y`, `sky_settings`     |
| Domaines               | Collection                           | `/domains`                       | `Domain[]`          | Lister, créer                  | `domains`                              |
| Domaine                | Élément                              | `/domains/{id}`                  | `Domain`            | Lire, remplacer, supprimer     | `domains`                              |
| Ordre des domaines     | Sous-ressource unique                | `/domains/order`                 | `DomainOrder`       | Remplacer                      | `domains.position`, `domains.hub_id`   |
| Paliers                | Collection                           | `/stars`                         | `Star[]`            | Lister (filtres), créer        | `stars`, `star_prerequisites`          |
| Palier                 | Élément                              | `/stars/{id}`                    | `Star`              | Lire, remplacer, supprimer     | `stars`, `star_prerequisites`          |
| Prérequis              | Lien entre paliers, inclus au palier | champ `prerequisiteIds` du palier | Liste d'UUID       | Lus et écrits avec le palier   | `star_prerequisites`                   |
| Utilisateur            | Inclus, lecture seule                | champ `user` de `/sky` et du jeton | `User`            | Lire                           | `auth.users` (Supabase Auth)           |
| Jeton d'accès          | Action (contrôleur)                  | `/auth/token`                    | `Token`             | Émettre, renouveler            | Supabase Auth ; l'API n'enregistre que le scope d'un jeton limité (`token_scopes`) |
| Session                | Action (contrôleur)                  | `/auth/logout`                   | Aucune              | Fermer                         | Supabase Auth (`auth.sessions`)        |
| Description de l'API   | Document                             | `/openapi.json`                  | OpenAPI 3.1         | Lire                           | Généré à la compilation                |

### Attributs des représentations

« Écriture » dit ce que le client envoie dans `POST` et `PUT`. Un `PUT` remplace la ressource :
tous les champs obligatoires sont renvoyés, même ceux qui ne changent pas. L'`id` d'un `PUT` est
celui de l'URI (un `id` dans le corps est ignoré).

**`Hub`** (centre)

| Champ      | Type           | Contraintes                                                   | Écriture                                              |
| ---------- | -------------- | ------------------------------------------------------------- | ----------------------------------------------------- |
| `id`       | UUID           | Unique                                                        | Facultatif à la création (généré par le serveur sinon) |
| `name`     | texte          | 1 à 40 caractères, espaces retirés aux bords                  | Obligatoire                                           |
| `position` | entier         | 0 à 999, ordre des constellations dans le ciel                | Obligatoire                                           |
| `x`, `y`   | nombre ou null | Position placée à la main ; null quand le ciel se range seul  | Lecture seule (voir `/hubs/placement`)                |

**`Domain`** (domaine)

| Champ      | Type         | Contraintes                                                       | Écriture                                                  |
| ---------- | ------------ | ----------------------------------------------------------------- | --------------------------------------------------------- |
| `id`       | UUID         | Unique                                                            | Facultatif à la création                                  |
| `name`     | texte        | 1 à 40 caractères                                                 | Obligatoire                                               |
| `color`    | texte        | Couleur `#rrggbb`                                                 | Obligatoire                                               |
| `position` | entier       | 0 à 999, ordre autour du centre (sens horaire)                    | Obligatoire                                               |
| `hubId`    | UUID ou null | Centre existant de l'utilisateur ; null pour le centre principal  | Facultatif : omis, inchangé (centre principal à la création) |

**`Star`** (palier)

| Champ               | Type                      | Contraintes                                                                    | Écriture                          |
| ------------------- | ------------------------- | ------------------------------------------------------------------------------ | --------------------------------- |
| `id`                | UUID                      | Unique, absent de ses propres prérequis                                        | Facultatif à la création          |
| `domainId`          | UUID                      | Domaine existant de l'utilisateur                                              | Obligatoire                       |
| `secondaryDomainId` | UUID ou null              | Différent de `domainId` ; le palier fait le pont entre deux branches           | Obligatoire (null permis)         |
| `title`             | texte                     | 1 à 80 caractères                                                              | Obligatoire                       |
| `description`       | texte                     | 2 000 caractères au plus                                                       | Obligatoire (vide permis)         |
| `tier`              | `major` ou `minor`        | Palier majeur ou mineur                                                        | Obligatoire                       |
| `achievedAt`        | date ISO 8601 UTC ou null | Ex. `2026-12-08T10:00:00Z` ; null tant que le palier n'est pas atteint         | Obligatoire (null permis)         |
| `currentValue`      | nombre ou null            | 0 ou plus (objectif chiffré)                                                   | Obligatoire (null permis)         |
| `targetValue`       | nombre ou null            | Plus grand que 0                                                               | Obligatoire (null permis)         |
| `unit`              | texte ou null             | 12 caractères au plus (ex. `km`)                                               | Obligatoire (null permis)         |
| `prerequisiteIds`   | liste d'UUID              | 20 au plus, paliers existants, sans boucle                                     | Obligatoire (liste vide permise)  |
| `createdAt`         | date ISO 8601             | Fixée par le serveur à la création                                             | Lecture seule                     |
| `status`            | `achieved`, `available` ou `locked` | Calculé : atteint, accessible (tous ses prérequis sont atteints), verrouillé | Lecture seule               |

**`Sky`** (ciel), en lecture seule

| Champ          | Type                                | Contenu                                                            |
| -------------- | ----------------------------------- | ------------------------------------------------------------------ |
| `user`         | `User` : `id` (UUID), `email`       | L'utilisateur connecté                                             |
| `features`     | `hubs`, `positions` (booléens)      | Migrations `0002` et `0003` exécutées ou non                       |
| `mainPosition` | `{ x, y }` ou null                  | Position du centre principal s'il a été placé à la main            |
| `hubs`         | `Hub[]`                             | Les centres                                                        |
| `domains`      | `Domain[]`                          | Les domaines                                                       |
| `stars`        | `Star[]`                            | Les paliers, avec leur statut                                      |

**Corps des autres opérations**

| Représentation  | Contenu                                                                                                             |
| --------------- | ------------------------------------------------------------------------------------------------------------------- |
| `HubPlacement`  | Liste (100 au plus) de `{ hubId, x, y }` ; `hubId` est l'UUID d'un centre ou `"main"` (centre principal) ; `x` et `y` entre −1 000 000 et 1 000 000 |
| `DomainOrder`   | Liste (200 au plus) de `{ id, position, hubId }` ; `hubId` facultatif (omis : centre inchangé)                      |
| `TokenRequest`  | `grant_type=password` avec `username` (email) et `password` (8 caractères au moins, 72 octets au plus), ou `grant_type=refresh_token` avec `refresh_token` ; `scope` facultatif (`sky:read`, `sky:write`, séparés par une espace) ; en formulaire ou en JSON |
| `Token`         | `access_token`, `token_type` (`bearer`), `expires_in` (secondes), `refresh_token`, `scope` (scopes accordés), `user` |

### Arbre des URI

```text
/api
├── docs                     GET              documentation interactive (Swagger UI, HTML)
└── v1
    ├── openapi.json         GET              document OpenAPI 3.1
    ├── auth
    │   ├── token            POST             émettre ou renouveler un jeton
    │   └── logout           POST             fermer la session du jeton
    ├── sky                  GET              tout le ciel en une requête
    ├── hubs                 GET  POST        centres
    │   ├── placement        PUT  DELETE      positions placées à la main
    │   └── {id}             GET  PUT  DELETE un centre
    ├── domains              GET  POST        domaines
    │   ├── order            PUT              ordre des domaines
    │   └── {id}             GET  PUT  DELETE un domaine
    └── stars                GET  POST        paliers (?domainId= & ?status=)
        └── {id}             GET  PUT  DELETE un palier
```

Un segment nommé (`placement`, `order`) passe avant `{id}` : `/hubs/placement` n'est jamais lu
comme un centre d'identifiant « placement ». Tout autre chemin sous `/api/v1` répond **404** en
JSON.

### Table des points d'entrée

Accès : **Public** (sans authentification), **Connecté** (jeton ou cookie du site),
**Connecté, même site** (jeton, ou cookie seulement depuis le site lui-même), avec le scope exigé
(`sky:read` ou `sky:write`). La matrice des droits, rôle par rôle, est dans
[docs/securite-api.md](docs/securite-api.md#matrice-des-points-dentrée).

| N° | Méthode | URI | Action | Accès | Paramètres | Corps de la requête | Réponse en cas de succès | Erreurs possibles |
| -- | ------- | --- | ------ | ----- | ---------- | ------------------- | ------------------------ | ----------------- |
| 1 | GET | `/api/docs` | Afficher la documentation interactive | Public | Aucun | Aucun | 200, page HTML (Swagger UI) | Aucune : page statique |
| 2 | GET | `/api/v1/openapi.json` | Lire la description OpenAPI de l'API | Public | Aucun | Aucun | 200, document OpenAPI 3.1 (JSON) | Aucune : document statique |
| 3 | POST | `/api/v1/auth/token` | Obtenir un jeton (email et mot de passe) ou le renouveler | Public | Aucun | `TokenRequest`, en formulaire ou en JSON | 200, `Token` | 400 (identifiants refusés, requête incomplète, scope inconnu), 413, 415, 429, 500, 503 |
| 4 | POST | `/api/v1/auth/logout` | Fermer la session du jeton (ou du cookie) : son `refresh_token` ne sert plus ; le jeton d'accès vit jusqu'à son expiration | Connecté, `sky:read` | Aucun | Aucun | 204, sans corps | 401, 403, 500, 503 |
| 5 | GET | `/api/v1/sky` | Lire tout le ciel : centres, domaines, paliers et leur statut | Connecté, `sky:read` | Aucun | Aucun | 200, `Sky` | 401, 403, 500, 503 |
| 6 | GET | `/api/v1/hubs` | Lister les centres | Connecté, `sky:read` | Aucun | Aucun | 200, `Hub[]` | 401, 403, 500, 503 |
| 7 | POST | `/api/v1/hubs` | Créer un centre | Connecté, même site, `sky:write` | Aucun | `HubCreate` : `name`, `position`, `id` facultatif | 201, `Hub` et en-tête `Location` | 400, 401, 403, 409 (id déjà pris), 413, 415, 500, 503 |
| 8 | GET | `/api/v1/hubs/{id}` | Lire un centre | Connecté, `sky:read` | `id` (chemin, UUID) | Aucun | 200, `Hub` | 400, 401, 403, 404, 500, 503 |
| 9 | PUT | `/api/v1/hubs/{id}` | Remplacer un centre (nom, ordre) | Connecté, même site, `sky:write` | `id` (chemin, UUID) | `HubUpdate` : `name`, `position` | 200, `Hub` | 400, 401, 403, 404, 413, 415, 500, 503 |
| 10 | DELETE | `/api/v1/hubs/{id}` | Supprimer un centre ; ses domaines reviennent au centre principal | Connecté, même site, `sky:write` | `id` (chemin, UUID) | Aucun | 204, sans corps | 400, 401, 403, 404, 500, 503 |
| 11 | PUT | `/api/v1/hubs/placement` | Placer des centres à la main | Connecté, même site, `sky:write` | Aucun | `HubPlacement` : liste de `{ hubId, x, y }` | 204, sans corps | 400, 401, 403, 404, 413, 415, 500, 503 |
| 12 | DELETE | `/api/v1/hubs/placement` | Oublier les positions : retour au rangement automatique | Connecté, même site, `sky:write` | Aucun | Aucun | 204, sans corps | 401, 403, 500, 503 |
| 13 | GET | `/api/v1/domains` | Lister les domaines | Connecté, `sky:read` | Aucun | Aucun | 200, `Domain[]` | 401, 403, 500, 503 |
| 14 | POST | `/api/v1/domains` | Créer un domaine | Connecté, même site, `sky:write` | Aucun | `DomainCreate` : `name`, `color`, `position`, `hubId` et `id` facultatifs | 201, `Domain` et en-tête `Location` | 400 (dont centre inconnu), 401, 403, 409 (id déjà pris), 413, 415, 500, 503 |
| 15 | GET | `/api/v1/domains/{id}` | Lire un domaine | Connecté, `sky:read` | `id` (chemin, UUID) | Aucun | 200, `Domain` | 400, 401, 403, 404, 500, 503 |
| 16 | PUT | `/api/v1/domains/{id}` | Remplacer un domaine (nom, couleur, ordre, centre) | Connecté, même site, `sky:write` | `id` (chemin, UUID) | `DomainUpdate` : `name`, `color`, `position`, `hubId` facultatif | 200, `Domain` | 400 (dont centre inconnu), 401, 403, 404, 413, 415, 500, 503 |
| 17 | DELETE | `/api/v1/domains/{id}` | Supprimer un domaine et, en cascade, ses paliers | Connecté, même site, `sky:write` | `id` (chemin, UUID) | Aucun | 204, sans corps | 400, 401, 403, 404, 500, 503 |
| 18 | PUT | `/api/v1/domains/order` | Réordonner les domaines et changer leur centre | Connecté, même site, `sky:write` | Aucun | `DomainOrder` : liste de `{ id, position, hubId }` | 204, sans corps | 400, 401, 403, 404, 413, 415, 500, 503 |
| 19 | GET | `/api/v1/stars` | Lister les paliers avec leur statut | Connecté, `sky:read` | `domainId` (requête, UUID, facultatif), `status` (requête, `achieved`, `available` ou `locked`, facultatif) | Aucun | 200, `Star[]` | 400 (filtre invalide), 401, 403, 500, 503 |
| 20 | POST | `/api/v1/stars` | Créer un palier avec ses prérequis | Connecté, même site, `sky:write` | Aucun | `StarCreate` : tous les champs de `Star` sauf `createdAt` et `status`, `id` facultatif | 201, `Star` et en-tête `Location` | 400 (dont prérequis ou domaine inconnu), 401, 403, 409 (règle métier, id déjà pris), 413, 415, 500, 503 |
| 21 | GET | `/api/v1/stars/{id}` | Lire un palier | Connecté, `sky:read` | `id` (chemin, UUID) | Aucun | 200, `Star` | 400, 401, 403, 404, 500, 503 |
| 22 | PUT | `/api/v1/stars/{id}` | Remplacer un palier : le modifier, le marquer atteint (`achievedAt`) ou non | Connecté, même site, `sky:write` | `id` (chemin, UUID) | `StarUpdate` : tous les champs de `Star` sauf `id`, `createdAt` et `status` | 200, `Star` | 400, 401, 403, 404, 409 (règle métier), 413, 415, 500, 503 |
| 23 | DELETE | `/api/v1/stars/{id}` | Supprimer un palier et ses liens de prérequis | Connecté, même site, `sky:write` | `id` (chemin, UUID) | Aucun | 204, sans corps | 400, 401, 403, 404, 500, 503 |
| 24 | Toutes | `/api/v1/…` (tout autre chemin) | Signaler un chemin inconnu | Public | Aucun | Aucun | Aucune : toujours une erreur | 404 (JSON) |

Sur une URI existante, une méthode non listée reçoit **405** (sans corps) ; `OPTIONS` répond
automatiquement avec l'en-tête `Allow`. Les réponses qui portent des données de l'utilisateur
(tout sauf `/api/docs` et `openapi.json`) ont l'en-tête `Cache-Control: no-store`.

### Erreurs

Toutes les erreurs suivent le format *problem details* (RFC 9457, `application/problem+json`) :

```json
{
  "type": "about:blank",
  "title": "Conflit avec l'état actuel",
  "status": 409,
  "detail": "Ce palier est verrouillé : atteins d'abord ses prérequis.",
  "code": "conflict"
}
```

`detail` est fait pour être affiché (en français), `code` pour être testé par un programme.
Pour une erreur de validation, `errors` liste les champs refusés : `[{ "path": "title", "message": "Donne un titre au palier." }]`.

| Statut | `code`                   | Quand                                                                                       |
| ------ | ------------------------ | ------------------------------------------------------------------------------------------- |
| 400    | `invalid`                | Corps, paramètre ou filtre invalide ; domaine, centre ou prérequis cité qui n'existe pas    |
| 401    | `unauthenticated`        | Pas de jeton ni de session, jeton invalide ou expiré ; en-tête `WWW-Authenticate: Bearer`   |
| 403    | `forbidden`              | Écriture envoyée avec le cookie depuis un autre site                                        |
| 403    | `insufficient_scope`     | Le jeton n'a pas le scope de l'opération ; en-tête `WWW-Authenticate` avec le scope exigé   |
| 404    | `not_found`              | Aucune ressource de l'utilisateur ne porte cet identifiant, ou chemin inconnu               |
| 405    | aucun (pas de corps)     | Méthode non prise en charge sur cette URI                                                   |
| 409    | `conflict`               | Règle métier refusée, ou identifiant déjà utilisé à la création                             |
| 413    | `payload_too_large`      | Corps de plus de 64 ko                                                                      |
| 415    | `unsupported_media_type` | Corps qui n'est pas en `application/json` (ou en formulaire pour `/auth/token`)             |
| 500    | `failed`                 | Erreur inattendue ou base de données injoignable ; aucun détail technique n'est renvoyé     |
| 503    | `unavailable`            | Supabase n'est pas configuré, ou une migration n'a pas été exécutée                         |

`/auth/token` suit le format d'erreur d'OAuth 2.0 (RFC 6749) : `{ "error", "error_description" }`,
avec `error` parmi `invalid_request`, `invalid_grant` (identifiants ou jeton de rafraîchissement
refusés), `unsupported_grant_type`, `invalid_scope` (scope inconnu) et `temporarily_unavailable`
(**429** trop de tentatives, **503** service indisponible ou scope non enregistré).

### Règles métier

Vérifiées par le serveur pour chaque écriture, qu'elle vienne du site ou de l'API.

| Règle                                                                                              | Réponse si elle est enfreinte                                                  |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Un palier ne peut pas être marqué atteint tant qu'un de ses prérequis ne l'est pas                 | 409 « Ce palier est verrouillé : atteins d'abord ses prérequis. »              |
| Les prérequis ne forment jamais de boucle                                                          | 409 « Ces prérequis créeraient une boucle entre les paliers. »                 |
| Un palier ne redevient pas « non atteint » tant que des paliers atteints en dépendent              | 409 « Des paliers qui en dépendent sont atteints : annule-les d'abord. »       |
| Les prérequis cités existent                                                                       | 400 « Un des prérequis n'existe plus. »                                        |
| Un palier n'est pas son propre prérequis, et en a 20 au plus                                       | 400, avec le champ `prerequisiteIds` dans `errors`                             |
| Le second domaine d'un palier est différent du premier                                             | 400, avec le champ `secondaryDomainId` dans `errors`                           |
| Le domaine et le centre cités appartiennent à l'utilisateur                                        | 400 « Un centre ou un domaine cité n'existe pas. »                             |
| Un identifiant n'est créé qu'une fois                                                              | 409 « Cet identifiant est déjà utilisé. »                                      |
| Chacun ne voit et ne modifie que son ciel                                                          | 404 : la ressource d'un autre utilisateur est introuvable                      |

Supprimer un domaine supprime ses paliers ; supprimer un centre renvoie ses domaines autour du
centre principal ; supprimer un palier supprime les liens de prérequis qui le citent.

### Exemple complet

Le scénario de la règle métier, de la connexion au refus. Sous Windows, lance-le dans Git Bash
(ou essaie les mêmes requêtes dans la page Swagger).

```bash
API=http://localhost:3000/api/v1

# 1. Obtenir un jeton
curl -X POST $API/auth/token \
  -d grant_type=password -d username=moi@exemple.fr -d password=motdepasse
# → 200 {"access_token":"eyJ…","token_type":"bearer","expires_in":3600,"refresh_token":"…","user":{…}}
TOKEN="eyJ…"

# 2. Créer un domaine
curl -i -X POST $API/domains \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"name":"Sportif","color":"#7dd3fc","position":0}'
# → 201, Location: /api/v1/domains/<domaine>

# 3. Créer « Courir 5 km », puis « Courir 10 km » qui en dépend
curl -X POST $API/stars \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"domainId":"<domaine>","secondaryDomainId":null,"title":"Courir 5 km","description":"",
       "tier":"minor","achievedAt":null,"currentValue":null,"targetValue":null,"unit":null,
       "prerequisiteIds":[]}'
# → 201 {"id":"<5km>", …, "status":"available"}
curl -X POST $API/stars \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"domainId":"<domaine>","secondaryDomainId":null,"title":"Courir 10 km","description":"",
       "tier":"major","achievedAt":null,"currentValue":4,"targetValue":10,"unit":"km",
       "prerequisiteIds":["<5km>"]}'
# → 201 {"id":"<10km>", …, "status":"locked"}

# 4. Marquer « Courir 10 km » atteint : refusé, son prérequis ne l'est pas
curl -X PUT $API/stars/<10km> \
  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"domainId":"<domaine>","secondaryDomainId":null,"title":"Courir 10 km","description":"",
       "tier":"major","achievedAt":"2026-12-08T10:00:00Z","currentValue":10,"targetValue":10,
       "unit":"km","prerequisiteIds":["<5km>"]}'
# → 409 {"status":409,"code":"conflict","detail":"Ce palier est verrouillé : atteins d'abord ses prérequis.",…}

# 5. Lister ce qui reste accessible
curl "$API/stars?status=available" -H "Authorization: Bearer $TOKEN"
```

### Sécurité

L'analyse des dix risques de l'OWASP Top 10 (2025), avec les corrections proposées, est dans
[docs/owasp-top-10.md](docs/owasp-top-10.md).

Le détail des mécanismes est dans [docs/securite-api.md](docs/securite-api.md) : validation des JWT, flux OAuth 2.0
(et pourquoi OpenID Connect n'est pas retenu), matrice des droits par point d'entrée et par rôle,
Content-Security-Policy et journal des événements de sécurité. En bref :

- chaque jeton est vérifié à chaque requête : algorithme `ES256` imposé, signature avec la clé
  publique du projet, `iss`, `aud` et `exp` ; un jeton émis pour plus d'une heure est refusé ;
- le site ne stocke aucun mot de passe : Supabase Auth les hache avec bcrypt, et le site refuse
  ceux de plus de 72 octets, que bcrypt couperait ;
- les refus (sans jeton, mauvais rôle, objet d'un autre) sont enregistrés comme requêtes dans
  [http/](http/README.md), pour être rejoués à la main sur la preview ;
- chaque utilisateur ne voit et ne modifie que son ciel ; l'objet d'un autre répond **404**. La
  propriété est vérifiée deux fois : par le serveur, qui filtre chaque requête sur l'utilisateur,
  et par la row level security de la base ;
- les pages n'exécutent que les scripts portant le nonce de leur requête ; les pages sont donc
  rendues à chaque requête ;
- les refus d'authentification, les jetons émis et les violations de la politique sont écrits en
  JSON dans les journaux du serveur (`"type":"security"`), sans mot de passe, jeton ni email.

## Organisation du code

- `lib/constellation/layout.ts` : placement des étoiles d'une constellation. Fonction pure et
  déterministe : les mêmes données donnent toujours le même ciel.
- `lib/constellation/sky.ts` : le ciel complet, une constellation par centre, rangées côte à côte
  ou placées à la main, avec les fils entre centres.
- `lib/constellation/status.ts` : états (atteinte, accessible, verrouillée), progression chiffrée,
  détection des boucles de prérequis.
- `components/constellation/` : rendu SVG, fiche d'une étoile, formulaire.
- `components/sidebar/` : panneau latéral, bouton trou noir ↔ étoile, domaines, compte.
- `components/account/` : page « Mon compte », avec l'export des données (`lib/export.ts`) et la
  suppression du compte.
- `app/confidentialite/` : page de confidentialité ; le responsable et les durées des hébergeurs
  sont dans `lib/privacy.ts`.
- `lib/data.ts` : lecture du ciel dans Supabase, pour le site comme pour l'API.
- `lib/services/` : règles métier et écritures dans Supabase, partagées par le site et l'API.
- `lib/actions/` : Server Actions du site, de simples appels à `lib/services/`.
- `lib/api/` : l'API REST : authentification (`handler.ts`), réponses et erreurs (`http.ts`),
  schémas (`schemas.ts`), document OpenAPI (`openapi.ts`), routes communes aux ressources
  (`resources.ts`).
- `app/api/v1/` : une route par ressource ; `app/api/docs/` : la documentation interactive.
- `proxy.ts` : avant chaque page et route de l'API, envoie la Content-Security-Policy avec un nonce
  neuf et rafraîchit la session Supabase (le « middleware » de Next.js 16).
- `lib/security/` : la Content-Security-Policy (`csp.ts`), le journal des événements de sécurité
  (`log.ts`) et les scopes de l'API (`scopes.ts`) ; `app/api/csp-report/` reçoit les violations
  signalées par les navigateurs.
- `lib/supabase/` : les clients Supabase (`server.ts`), leur configuration (`env.ts`), les
  attributs des cookies de session (`cookies.ts`) et la vérification des jetons (`jwt.ts`).
- `http/` : les requêtes de refus à lancer à la main avec VS Code et REST Client (sans jeton,
  mauvais rôle, objet d'un autre) ; voir [http/README.md](http/README.md).
- `components/motion/` : la préférence « réduire les animations » du visiteur
  (`usePrefersReducedMotion`), le bouton de pause (`AnimationToggle`, `useAnimationsPaused`) et
  `MotionProvider`, qui applique l'un ou l'autre à toutes les animations `motion`.
- `components/storedChoice.ts` : un choix du visiteur retenu dans le navigateur (pause des
  animations, ciel ou liste), partagé entre les onglets.
- `lib/constellation/describe.ts` : le ciel en mots, pour les lecteurs d'écran et la vue en
  liste (`components/constellation/SkyList.tsx`).
- `lib/constellation/palette.ts` : couleurs des domaines et opacités du ciel, dont le contraste
  est vérifié par `tests/contrast.test.ts`.
- `tests/` : placement et états (`arrange`, `constellation`, `sky`), routes de l'API (`api`),
  accord entre le document OpenAPI et les routes (`openapi`), règles métier de `lib/services`
  (`services/`), avec une base Supabase simulée en mémoire qui applique la row level security
  (`helpers/fake-supabase.ts`), Server Actions du site (`actions/`), lecture du ciel (`data`),
  formats (`format`), schémas de validation (`validation`) et ciel de démonstration (`demo`).
  Les composants React (`components/`, fichiers `*.test.tsx`) sont rendus dans un navigateur
  simulé (jsdom) avec Testing Library et pilotés comme un utilisateur, souris et clavier ; ce
  qui manque à jsdom (taille du ciel, canvas, capture du pointeur) est simulé dans
  `helpers/browser.ts` et `setup/dom.ts`. `styles.test.ts` vérifie que chaque animation de la
  feuille de style s'arrête quand le visiteur demande moins de mouvement ou met en pause, et
  que l'anneau de focus est bien défini ; `contrast.test.ts` calcule les contrastes des textes et
  des formes sur le ciel.
- `e2e/` : tests de bout en bout (Playwright) : parcours d'un visiteur sur le site compilé
  (`parcours.spec.ts`), audit axe de chaque page (`accessibilite.spec.ts`) et
  Content-Security-Policy dans un vrai navigateur (`securite.spec.ts`) ; réglages dans
  `playwright.config.ts`.

## Règles de placement

- Le ciel peut avoir plusieurs **centres**, chacun avec ses domaines autour de lui. Les domaines
  sans centre restent autour du centre **Principal**, qui disparaît quand il n'en a plus.
  Les constellations se rangent automatiquement, sans se chevaucher ; un clic sur un centre
  (dans le ciel ou dans le panneau) zoome dessus. Supprimer un centre renvoie ses domaines
  autour du centre principal.
- Un centre se déplace en faisant glisser son cœur dans le ciel, ou au clavier avec les flèches
  une fois son cœur sélectionné avec Tab (la place est enregistrée au relâchement de la touche).
  Dès le premier déplacement,
  toutes les constellations gardent leur place ; un nouveau centre s'ajoute à droite. Si deux
  constellations se chevauchent (déposée trop près, ou qui a grandi), la plus récente est
  poussée juste à côté. Le bouton « Ranger automatiquement » du panneau revient au rangement
  automatique.
- Un prérequis rangé sous un autre centre est relié par un fil courbe entre les constellations.
- Chaque domaine occupe un secteur ; le premier pointe vers le haut, les autres suivent dans le
  sens horaire. L'ordre se change en faisant glisser les domaines dans le panneau, ou avec les
  boutons « Monter le domaine » et « Descendre le domaine » de son formulaire (bouton crayon).
- Une étoile est placée plus loin du centre que ses prérequis.
- Une étoile liée à deux domaines **voisins** se place sur leur frontière.
- Si les deux domaines ne sont **pas voisins**, l'étoile reste dans sa branche et un fil courbe en
  pointillés, qui passe par l'extérieur, la relie à son prérequis de l'autre branche.

## Animations et mouvement réduit

Le ciel s'anime : étoiles qui scintillent, halos qui respirent, fils qui défilent, zooms qui
glissent. Quand le visiteur a demandé à son système de réduire les animations
(`prefers-reduced-motion: reduce`, critère WCAG 2.3.3), le site suit ce réglage, y compris s'il
change pendant la visite :

| Ce qui bouge                                            | Avec le mouvement réduit                          | Où                                         |
| ------------------------------------------------------- | ------------------------------------------------- | ------------------------------------------ |
| Fond étoilé qui scintille                               | Ciel immobile, dessiné une fois                   | `components/cosmos/Starfield.tsx`          |
| Zoom, recentrage, zoom sur un centre                    | Le nouveau cadrage apparaît d'un coup             | `components/constellation/Constellation.tsx` |
| Halos, fils entre constellations, anneaux qui tournent  | Arrêtés                                           | `app/globals.css`                          |
| Panneau qui se replie, étoile qui grossit au survol     | Changement instantané                             | `app/globals.css`                          |
| Bouton trou noir ↔ étoile, fenêtre d'un palier, glisser-déposer des domaines | Mouvements instantanés (`MotionConfig reducedMotion="user"`) | `components/motion/MotionProvider.tsx`, `components/sidebar/CollapseToggle.tsx` |

Les fondus (apparition du ciel, domaine mis en avant) sont conservés : ils ne déplacent rien.

Le critère RGAA 13.8 (WCAG 2.2.2) demande aussi que tout visiteur puisse arrêter un contenu qui
bouge plus de 5 secondes, sans passer par les réglages de son système. Le bouton rond
« Mettre les animations en pause » (icône pause, en haut à droite du ciel et sur les pages de
connexion) produit le même effet que le réglage système ; un second clic relance les
animations. Le choix est retenu dans le navigateur (`localStorage`, clé
`constellation:animations`) et vaut pour tous les onglets ouverts. En pause, l'attribut
`data-animations="paused"` de `<html>` arrête les animations CSS, et `MotionProvider` passe
`motion` en `reducedMotion="always"`.

Limite : un élément `motion` déjà affiché garde son comportement jusqu'à son prochain affichage
(la bibliothèque lit le réglage à l'apparition de chaque élément) ; cela ne concerne que des
mouvements déclenchés par le visiteur, jamais une animation continue.

Pour essayer : Windows, Paramètres › Accessibilité › Effets visuels › Effets d'animation ;
macOS, Réglages › Accessibilité › Affichage › Réduire les animations ; ou, dans les outils de
développement de Chrome, Rendering › « Emulate CSS media feature prefers-reduced-motion ».

## Accessibilité

Le site vise le RGAA 4.1.2, qui reprend les critères A et AA du WCAG 2.1 ; l'audit automatique
vérifie le WCAG 2.2 A et AA, qui les contient. La grille critère par critère, avec les défauts
relevés, est dans [docs/grille-rgaa.md](docs/grille-rgaa.md). Ce qui est en place, et où :

**Clavier**

- Deux liens d'évitement apparaissent à la première pression sur Tab : « Aller au contenu »
  (`app/layout.tsx`, vers `<main id="contenu">`) et, sur le ciel, « Aller à la liste des
  paliers », qui ouvre la vue en liste et place le focus sur son titre (`components/Workspace.tsx`).
- Tout contrôle atteint au clavier porte un anneau violet clair (`#c4b5fd`, 8,5:1 sur le ciel,
  règle `:focus-visible` de `app/globals.css`). Les étoiles et les centres du ciel dessinent
  leur propre cercle (`.focus-ring`), qui prend la couleur système en mode contraste élevé.
- Chaque action à la souris a son équivalent clavier : ouvrir un palier (Entrée), déplacer un
  centre (flèches), changer l'ordre des domaines (« Monter » / « Descendre »), et les boutons
  « Modifier » des lignes du panneau, visibles au survol comme au focus.
- Les fenêtres gardent le focus : le formulaire d'un palier retient Tab en son sein
  (`components/useModalFocus.ts`) ; la fenêtre d'un palier prend le focus à l'ouverture ; à la
  fermeture (Échap, « Fermer », « Annuler »), le focus revient au bouton ou à l'étoile d'origine.

**Lecteurs d'écran**

- Vue en liste (bouton « Liste » en haut du ciel, choix retenu dans le navigateur) : les mêmes
  informations que le dessin, sous forme de titres (centre, domaine) et de boutons (paliers),
  avec le statut dans le nom et le détail (importance, objectif chiffré, prérequis) en
  description. C'est la version accessible du ciel, pour ce que le dessin ne dit qu'avec des
  formes, des couleurs ou des lignes.
- Dans le ciel, chaque étoile est un bouton nommé « titre, statut » et décrit par le même
  détail (`<desc>` SVG) ; le ciel lui-même est décrit par son mode d'emploi au clavier.
- Après chaque modification d'un palier, une région `role="status"` annonce ce que les couleurs
  montrent : « « 10 km » atteint. 1 palier débloqué : Semi-marathon. »
  (`describeChange` dans `lib/constellation/describe.ts`). Les erreurs sont des `role="alert"`.
- Les formulaires nomment chaque champ par son étiquette, et les groupes (importance,
  prérequis) par leur légende (`<fieldset>`) ; les consignes et erreurs sont reliées au champ
  par `aria-describedby`.

**Contrastes**

`tests/contrast.test.ts` calcule, à l'endroit le plus clair du ciel, le contraste de chaque
texte et de chaque forme porteuse d'information : 4,5:1 pour les textes (WCAG 1.4.3), 3:1 pour
les bords de champs, l'anneau de focus et les étoiles (WCAG 1.4.11). Il lit les constantes de
`lib/constellation/palette.ts`, les règles de `app/globals.css` et les classes `text-white/NN`
des composants : un texte trop pâle ajouté plus tard fait échouer la CI. Les choix désactivés
en sont exemptés, comme le permet le WCAG.

**Limites connues**

- Quand un domaine est mis en avant (survol dans le panneau), les autres sont estompés sous le
  seuil de contraste, le temps du survol ; la vue en liste donne ces informations en contraste
  conforme.
- Les lignes entre paliers sont discrètes ; ce qu'elles montrent (les prérequis) est dit dans
  la description de chaque étoile et dans la vue en liste.
- Ces vérifications sont automatiques, y compris l'audit axe des pages (WCAG 2.2 A et AA, voir
  [docs/tests-de-bout-en-bout.md](docs/tests-de-bout-en-bout.md)). La grille RGAA
  ([docs/grille-rgaa.md](docs/grille-rgaa.md)) relevait 5 défauts (affichage à 320 px, liens
  repérés par la couleur seule, fermeture du formulaire à l'appui, champs du panneau sans
  étiquette visible, page 404), corrigés depuis, chacun avec son test
  ([docs/plan-de-correction.md](docs/plan-de-correction.md#3-registre-des-anomalies)). La
  restitution par lecteur d'écran, la validation HTML et le zoom réel à 200 % restent à
  exécuter.
