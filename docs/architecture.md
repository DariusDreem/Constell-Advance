# Architecture

Ce document décrit comment Constellation est construit : les services qui le composent, les
couches du code, le trajet d'une requête et le modèle de données. Les schémas sont écrits en
Mermaid ; GitHub les affiche directement.

Documents liés : [déploiement](deploiement.md), [CI/CD](ci-cd.md),
[mise à jour](mise-a-jour.md), [sécurité de l'API et du site](securite-api.md).

## Sommaire

- [1. Vue d'ensemble](#1-vue-densemble)
- [2. Couches du code](#2-couches-du-code)
- [3. Trajet d'une requête](#3-trajet-dune-requête)
  - [Afficher le ciel](#afficher-le-ciel)
  - [Valider un palier sur le site](#valider-un-palier-sur-le-site)
  - [Modifier un palier par l'API](#modifier-un-palier-par-lapi)
- [4. Modèle de données](#4-modèle-de-données)
- [5. Mode démonstration](#5-mode-démonstration)
- [6. Choix techniques](#6-choix-techniques)

## 1. Vue d'ensemble

```mermaid
flowchart TB
  visiteur["Visiteur<br/>navigateur"]
  client["Appli ou script<br/>client de l'API"]
  subgraph vercel["Vercel"]
    proxy["proxy.ts<br/>CSP à nonce, session"]
    app["Next.js 16<br/>pages, Server Actions, routes /api"]
    logs["Journaux<br/>événements de sécurité"]
  end
  subgraph supabase["Supabase"]
    auth["Auth<br/>comptes, jetons ES256"]
    db[("PostgreSQL<br/>row level security")]
  end
  github["GitHub<br/>code, CI, Dependabot"]

  visiteur -->|"HTTPS : pages, Server Actions"| proxy
  client -->|"HTTPS : /api/v1, jeton Bearer"| proxy
  proxy --> app
  app -->|"connexion, jetons, clés publiques"| auth
  app -->|"lectures et écritures au nom de l'utilisateur"| db
  app -.->|"une ligne JSON par événement"| logs
  github -->|"déploie chaque push"| vercel
```

| Élément | Rôle | Où le voir |
| ------- | ---- | ---------- |
| Navigateur | Affiche le ciel, envoie les modifications par des Server Actions | `components/`, `app/page.tsx` |
| Client de l'API | Appli mobile ou script : lit et modifie le ciel par l'API REST, avec un jeton | `app/api/v1/`, [README, API REST](../README.md#api-rest) |
| Vercel | Héberge le site, fournit HTTPS (et l'en-tête HSTS), garde les journaux, crée une preview par pull request | [deploiement.md](deploiement.md) |
| `proxy.ts` | Avant chaque page et route : nonce de la Content-Security-Policy, session rafraîchie, renvoi des connectés hors de `/login` et des visiteurs hors de `/compte` | `proxy.ts` |
| Next.js | Rend les pages à la requête, exécute les Server Actions et les routes de l'API | `app/`, `next.config.ts` |
| Supabase Auth | Comptes, mots de passe (bcrypt), émission des jetons signés en ES256 | `lib/supabase/`, `lib/services/session.ts` |
| Supabase PostgreSQL | Les données ; chaque table ne laisse voir et modifier que les lignes de l'utilisateur connecté | `supabase/migrations/` |
| GitHub | Dépôt, intégration continue, Dependabot, CodeQL, règles qui protègent `main` | [ci-cd.md](ci-cd.md) |

Le serveur ne détient **aucune clé d'administration** de Supabase : il n'utilise que la clé
publiable et le jeton de l'utilisateur. La base applique donc elle-même les droits, même si le
serveur se trompait (voir [securite-api.md §6](securite-api.md#où-chaque-droit-est-appliqué-défense-en-profondeur)).

## 2. Couches du code

```mermaid
flowchart TB
  subgraph entree["Points d'entrée : app/"]
    pages["Pages<br/>app/page.tsx, login, register,<br/>compte, confidentialite"]
    routes["Routes REST<br/>app/api/v1/"]
  end
  ui["Composants React<br/>components/"]
  actions["Server Actions<br/>lib/actions/"]
  api["Couche API<br/>lib/api/ : jeton, scope, erreurs, OpenAPI"]
  services["Règles métier<br/>lib/services/"]
  data["Lecture du ciel<br/>lib/data.ts"]
  calc["Calculs purs<br/>lib/constellation/ : statuts, placement"]
  supa["Clients Supabase et jetons<br/>lib/supabase/"]
  sec["Sécurité<br/>lib/security/ : CSP, journal, scopes"]
  db[("Supabase")]

  pages --> ui
  pages --> data
  ui --> actions
  ui --> calc
  routes --> api
  api --> services
  api --> data
  api --> sec
  actions --> services
  services --> calc
  services --> supa
  data --> supa
  supa --> db
```

Le principe : **une règle métier est écrite une seule fois**, dans `lib/services/`. Le site
(Server Actions) et l'API REST l'appellent tous les deux. Par exemple, la règle « un palier ne
peut pas être atteint tant que ses prérequis ne le sont pas » se trouve dans
`lib/services/stars.ts` :

```ts
if (blocking.length > 0) {
  return fail("conflict", "Ce palier est verrouillé : atteins d'abord ses prérequis.");
}
```

Le site affiche ce message tel quel ; l'API le renvoie dans une réponse **409** au format
`application/problem+json`.

Les couches d'entrée restent minces. Une Server Action se limite à un appel
(`lib/actions/stars.ts`) :

```ts
export async function saveStar(input: unknown): Promise<ActionResult> {
  return runAction((session) => stars.saveStar(session, input));
}
```

et une route REST à une déclaration (`app/api/v1/stars/[id]/route.ts`) :

```ts
export const GET = getRoute("stars");
export const PUT = updateRoute("stars");
export const DELETE = deleteRoute("stars");
```

| Dossier | Contenu | Testé par |
| ------- | ------- | --------- |
| `lib/constellation/` | Fonctions pures : statuts des paliers, détection des boucles, placement des étoiles et des constellations, ciel décrit en mots | `tests/constellation.test.ts`, `tests/sky.test.ts`, `tests/arrange.test.ts` |
| `lib/services/` | Règles métier et écritures : paliers, domaines, centres, session et scopes, suppression du compte | `tests/services/`, `tests/security/` |
| `lib/actions/` | Server Actions du site : session, scope `sky:write`, message à afficher | `tests/actions/` |
| `lib/api/` | Authentification des requêtes, codes d'erreur, schémas Zod, document OpenAPI | `tests/api.test.ts`, `tests/contract.test.ts`, `tests/openapi.test.ts` |
| `lib/supabase/` | Configuration (`env.ts`), clients (`server.ts`), attributs des cookies de session (`cookies.ts`), vérification des jetons (`jwt.ts`) | `tests/security/jwt.test.ts`, `tests/security/session-cookies.test.ts` |
| `lib/security/` | Content-Security-Policy, journal des événements, scopes | `tests/security/` |
| `components/` | Ciel SVG, vue en liste, formulaires, panneau latéral, page du compte, animations | `tests/components/` |
| `app/` | Pages, routes de l'API, page Swagger, point de rapport CSP | `tests/api.test.ts`, `e2e/` |

Le détail fichier par fichier est dans le [README, Organisation du code](../README.md#organisation-du-code).

## 3. Trajet d'une requête

### Afficher le ciel

Toutes les pages sont rendues **à la requête** (`await connection()` dans `app/layout.tsx`) :
leurs scripts portent le nonce de la Content-Security-Policy, qui change à chaque requête.

```mermaid
sequenceDiagram
  autonumber
  participant N as Navigateur
  participant P as proxy.ts
  participant L as app/layout.tsx, app/page.tsx
  participant D as lib/data.ts
  participant S as Supabase
  N->>P: GET /
  P->>P: nonce neuf, politique de la page (lib/security/csp.ts)
  P->>S: rafraîchit la session du cookie si elle a expiré
  P->>P: vérifie le jeton de la session (lib/supabase/jwt.ts)
  P->>L: requête avec la politique et le cookie à jour
  L-->>N: début de la page et « Le ciel se lève… » (Suspense)
  L->>D: loadConstellation()
  D->>S: centres, domaines, paliers et prérequis
  S-->>D: les lignes du compte connecté, et elles seules
  D-->>L: le ciel du compte, ou le ciel de démonstration
  L-->>N: suite de la page, scripts marqués du nonce
```

### Valider un palier sur le site

Le site affiche le changement **avant** la réponse du serveur (mise à jour optimiste), puis
l'annule si l'enregistrement échoue (`persist` dans `components/Workspace.tsx`).

```mermaid
sequenceDiagram
  autonumber
  participant U as Visiteur
  participant W as components/Workspace.tsx
  participant A as lib/actions/stars.ts
  participant S as lib/services/stars.ts
  participant DB as Supabase PostgreSQL
  U->>W: clic sur « Valider ce palier »
  W->>U: palier atteint à l'écran, annonce au lecteur d'écran
  W->>A: Server Action, même origine
  A->>A: runAction : session vérifiée, scope sky:write
  A->>S: saveStar(session, palier)
  S->>DB: lecture des prérequis, puis écriture
  alt refus ou réseau coupé
    A-->>W: échec et message
    W->>U: retour à l'état d'avant, message, rechargement du ciel
  else enregistré
    A-->>W: succès
  end
```

### Modifier un palier par l'API

```mermaid
sequenceDiagram
  autonumber
  participant C as Client de l'API
  participant P as proxy.ts
  participant H as lib/api/handler.ts
  participant S as lib/services/stars.ts
  participant DB as Supabase PostgreSQL
  C->>P: PUT /api/v1/stars/ID avec Authorization Bearer
  P->>H: politique fermée des réponses JSON
  H->>H: jeton vérifié : ES256, iss, aud, exp, une heure au plus
  alt jeton absent ou invalide
    H-->>C: 401, événement api.unauthenticated au journal
  else scope sky:write absent
    H-->>C: 403 insufficient_scope
  else jeton valable
    H->>S: saveStar(session, corps validé par Zod)
    S->>DB: lectures filtrées sur user_id
    alt palier d'un autre utilisateur
      S-->>C: 404
    else prérequis non atteint
      S-->>C: 409 « Ce palier est verrouillé… »
    else accepté
      S->>DB: écriture, revérifiée par la row level security
      S-->>C: 200 et le palier en JSON
    end
  end
```

Les droits sont vérifiés à trois endroits : le jeton et son scope dans `lib/api/handler.ts`, la
propriété dans `lib/services/`, puis à nouveau par la base. Le tableau complet est dans
[securite-api.md, matrice des points d'entrée](securite-api.md#matrice-des-points-dentrée).

## 4. Modèle de données

Les tables sont créées par les migrations de `supabase/migrations/`, à exécuter dans l'ordre
(voir [deploiement.md](deploiement.md#2-préparer-la-base-supabase)). `USERS` est la table
`auth.users` gérée par Supabase Auth.

```mermaid
erDiagram
  USERS ||--o{ HUBS : "possède"
  USERS ||--o{ DOMAINS : "possède"
  USERS ||--o{ STARS : "possède"
  USERS ||--o| SKY_SETTINGS : "place du centre principal"
  USERS ||--o{ TOKEN_SCOPES : "sessions limitées"
  HUBS |o--o{ DOMAINS : "regroupe"
  DOMAINS ||--o{ STARS : "domaine principal"
  DOMAINS |o--o{ STARS : "second domaine"
  STARS ||--o{ STAR_PREREQUISITES : "dépend de"
  STARS ||--o{ STAR_PREREQUISITES : "est prérequis de"

  USERS {
    uuid id PK
  }
  HUBS {
    uuid id PK
    uuid user_id FK
    text name
    int position
    float x
    float y
  }
  DOMAINS {
    uuid id PK
    uuid user_id FK
    uuid hub_id FK
    text name
    text color
    int position
  }
  STARS {
    uuid id PK
    uuid user_id FK
    uuid domain_id FK
    uuid secondary_domain_id FK
    text title
    text description
    text tier
    timestamptz achieved_at
    float current_value
    float target_value
    text unit
  }
  STAR_PREREQUISITES {
    uuid star_id PK
    uuid prerequisite_id PK
    uuid user_id FK
  }
  SKY_SETTINGS {
    uuid user_id PK
    float main_x
    float main_y
  }
  TOKEN_SCOPES {
    uuid session_id PK
    uuid user_id FK
    array scopes
  }
```

| Migration | Ce qu'elle ajoute |
| --------- | ----------------- |
| `0001_init.sql` | Domaines, paliers, prérequis ; row level security sur chaque table |
| `0002_hubs.sql` | Centres (`hubs`) et rattachement d'un domaine à un centre |
| `0003_hub_positions.sql` | Position des centres placés à la main (`x`, `y`) et du centre principal (`sky_settings`) |
| `0004_token_scopes.sql` | Scopes des jetons de l'API (`token_scopes`) ; politiques séparées en lecture et en écriture |
| `0005_delete_account.sql` | Fonction `delete_account()` : un utilisateur supprime son propre compte |

Trois choix du schéma protègent les données :

- **Clés composées** `(id, user_id)` : un palier ne peut pointer que vers un domaine du même
  utilisateur, et un prérequis relier que deux paliers du même utilisateur. Extrait de
  `0001_init.sql` :

  ```sql
  foreign key (domain_id, user_id)
    references public.domains (id, user_id) on delete cascade,
  ```

- **Row level security** sur chaque table : `(select auth.uid()) = user_id`, plus le scope de la
  session depuis `0004` (`public.session_has_scope`).
- **Contrôles en base** : longueur des noms et titres, couleur au format `#rrggbb`, palier qui
  ne peut pas être son propre prérequis. Les boucles plus longues sont refusées par
  `lib/services/stars.ts`.

Supprimer un compte supprime toutes ses lignes (`on delete cascade`) ; son utilisateur le fait
depuis `/compte` ([securite-api.md §6](securite-api.md#suppression-dun-compte)). Supprimer un centre
renvoie ses domaines au centre principal (`on delete set null (hub_id)`).

## 5. Mode démonstration

Sans les variables Supabase, `getSupabaseEnv()` (`lib/supabase/env.ts`) renvoie `null` :

- le site affiche le ciel de `lib/demo.ts`, et tout y fonctionne sans rien enregistrer
  (`live` vaut `false` dans `components/Workspace.tsx`) ;
- les pages de connexion et du compte affichent que les comptes ne sont pas configurés ;
- l'API répond **503** : rien n'est ouvert par défaut.

C'est ce mode que lancent les tests de bout en bout (`playwright.config.ts` vide les variables).
Ils n'ont donc besoin d'aucun secret ni d'aucune base.

## 6. Choix techniques

| Choix | Pourquoi | Conséquence à connaître |
| ----- | -------- | ----------------------- |
| Next.js 16, App Router, `cacheComponents` | Pages, Server Actions et API dans un seul projet, un seul déploiement | Toutes les pages sont rendues à la requête, pour le nonce de la CSP |
| Server Actions pour le site, API REST pour les autres clients | Le site n'a pas à gérer de jeton ; l'API suit HTTP et OpenAPI pour une appli ou un script | Les deux passent par `lib/services/`, donc mêmes règles et mêmes messages |
| Supabase (Auth et PostgreSQL) | Comptes, mots de passe et base hébergés, offre gratuite ; la row level security protège les données même en cas d'erreur du serveur | Les migrations s'exécutent à la main dans l'éditeur SQL de Supabase |
| Jetons vérifiés par le serveur avec `jose` | Algorithme imposé (ES256), émetteur, audience, expiration et durée de vie contrôlés, au lieu de faire confiance au jeton | Les clés publiques du projet doivent être joignables (sinon **503**) |
| Vercel | Déploiement à chaque push, preview par pull request, HTTPS et journaux fournis | Région des fonctions dans `vercel.json` (Paris) ; les autres réglages ne sont pas dans le dépôt |
| Zod 4 | Un schéma valide les entrées du site et de l'API, et alimente le document OpenAPI | `lib/validation.ts`, `lib/api/schemas.ts` |
| SVG, d3-zoom et `motion` | Un ciel zoomable, lisible par les lecteurs d'écran, avec des animations qui respectent « réduire les animations » | Une vue en liste double le ciel pour le clavier et les lecteurs d'écran |
| Vitest, Testing Library, Playwright, axe-core | Tests rapides de la logique et des composants ; tests du site compilé dans un vrai navigateur | Voir [cahier-de-recettes.md](cahier-de-recettes.md#2-stratégie-de-test) |
