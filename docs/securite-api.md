# Sécurité de l'API et du site

Ce document décrit comment Constellation authentifie ses utilisateurs, ce que chacun a le droit de
faire, comment le contrat de l'API est vérifié, et ce que le navigateur et le serveur font pour
limiter les attaques. Chaque affirmation renvoie au code ou au test qui la porte. Ce qui n'a pas pu
être vérifié automatiquement est marqué **À exécuter**. L'analyse des risques de l'OWASP Top 10
(2025), qui s'appuie sur ce document, est dans [owasp-top-10.md](owasp-top-10.md).

## Sommaire

- [1. Contrat de l'API : publié, vérifié, respecté](#1-contrat-de-lapi--publié-vérifié-respecté)
- [2. Jetons et JWT](#2-jetons-et-jwt)
- [3. OAuth 2.0](#3-oauth-20)
- [4. OpenID Connect : non retenu](#4-openid-connect--non-retenu)
- [5. Schémas de sécurité du contrat (securitySchemes)](#5-schémas-de-sécurité-du-contrat-securityschemes)
- [6. Rôles et droits](#6-rôles-et-droits)
- [7. Requêtes venues d'un autre site (CSRF)](#7-requêtes-venues-dun-autre-site-csrf)
- [8. Content-Security-Policy et en-têtes de sécurité](#8-content-security-policy-et-en-têtes-de-sécurité)
- [9. Journal des événements de sécurité](#9-journal-des-événements-de-sécurité)
- [10. Vérifications](#10-vérifications)

## 1. Contrat de l'API : publié, vérifié, respecté

| Étape        | Comment                                                                                         | Où                                                     |
| ------------ | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Écrit        | Généré depuis les schémas Zod qui valident les requêtes : il ne peut pas décrire d'autres règles | `lib/api/openapi.ts`, `lib/api/schemas.ts`             |
| Publié       | Servi par l'API, lisible dans Swagger UI, et versionné dans le dépôt                            | `/api/v1/openapi.json`, `/api/docs`, `docs/openapi.json` |
| Vérifié      | Redocly CLI, règles `recommended-strict` (tout avertissement est une erreur), à chaque PR       | `npm run lint:openapi`, `redocly.yaml`, job `quality`  |
| À jour       | Un test compare le document généré à `docs/openapi.json` ; il échoue si on oublie de le régénérer | `tests/openapi.test.ts`                                |
| Complet      | Un test vérifie que chaque route de `app/api/v1/` est décrite, avec ses méthodes                 | `tests/openapi.test.ts`                                |
| Respecté     | Des tests de contrat valident les réponses réelles contre le document (voir ci-dessous)          | `tests/contract.test.ts`                               |

Deux règles de Redocly sont écartées, chacune à un seul endroit et avec sa raison
(`.redocly.lint-ignore.yaml`) : la licence (le propriétaire du projet n'en a pas encore choisi) et
l'absence de réponse 4xx sur `GET /openapi.json` (document statique : aucune erreur client possible).

**Tests de contrat.** Les routes tournent avec les vrais services métier et la vraie lecture du
ciel ; seule la base est remplacée par la base simulée en mémoire, qui applique la row level
security. Pour chaque réponse, le test vérifie dans `docs/openapi.json` que :

1. le statut HTTP est documenté pour cette opération ;
2. le type de contenu est celui documenté pour ce statut (`application/json`,
   `application/problem+json`) ;
3. les en-têtes documentés sont présents (par exemple `Location` après une création) ;
4. le corps est valide contre le schéma documenté (JSON Schema 2020-12, validé par ajv, en mode
   strict, propriétés inconnues refusées) ; une réponse 204 n'a pas de corps.

Points d'entrée couverts : `GET /sky`, `GET /stars`, `POST /stars`, `GET /stars/{id}`,
`PUT /stars/{id}`, `GET /hubs`, `GET /domains/{id}`, `DELETE /domains/{id}` et `POST /auth/token`,
en succès comme en erreur (400 champ par champ, 401, 404 pour le palier d'un autre utilisateur,
409 de la règle métier). Le test a été vérifié par mutation : un champ ajouté à la représentation
d'un palier fait échouer trois tests.

Après une modification de l'API : `npm run openapi:update` régénère `docs/openapi.json`, puis
`npm run lint:openapi` le valide.

## 2. Jetons et JWT

L'authentification est confiée à **Supabase Auth**. Après connexion, Supabase émet deux jetons :

- un **jeton d'accès**, un JWT signé, de courte durée (`expires_in`, en secondes) ;
- un **jeton de rafraîchissement**, opaque, qui sert une seule fois à obtenir une nouvelle paire.

Le site garde la session dans un cookie (géré par `@supabase/ssr`) ; les applis et scripts
envoient le jeton d'accès dans l'en-tête `Authorization: Bearer <jeton>`.

**Vérification du JWT, à chaque requête** (`lib/supabase/server.ts`, `getSessionUser`) :
`supabase.auth.getClaims()` vérifie la **signature** (avec les clés publiques du projet, JWKS,
quand le projet signe en asymétrique ; sinon en interrogeant Supabase Auth) et l'**expiration**.
Un jeton altéré, expiré ou absent donne `401` avec l'en-tête `WWW-Authenticate: Bearer`. Seul le
claim `sub` (identifiant de l'utilisateur) et l'email sont lus ; l'API ne fait confiance à aucun
identifiant d'utilisateur envoyé dans le corps d'une requête.

**Deuxième vérification, dans la base.** Le même jeton est transmis à PostgREST : PostgreSQL relit
`auth.uid()` (le `sub`) dans le JWT et applique la row level security. Même si le code de l'API
oubliait un contrôle, la base ne rendrait ni ne modifierait les lignes d'un autre utilisateur.

Le jeton n'est jamais écrit dans le journal (section 9), ni stocké côté serveur.

## 3. OAuth 2.0

`POST /api/v1/auth/token` suit la RFC 6749 :

| Élément                  | Ce que fait l'API                                                                              |
| ------------------------ | ---------------------------------------------------------------------------------------------- |
| Grant `password`         | §4.3 : `username` (email) et `password`, en formulaire ou en JSON                              |
| Grant `refresh_token`    | §6 : nouvelle paire de jetons, émise par Supabase Auth, qui renouvelle aussi le jeton de rafraîchissement |
| Réponse                  | §5.1 : `access_token`, `token_type: "bearer"`, `expires_in`, `refresh_token`, avec `Cache-Control: no-store` et `Pragma: no-cache` |
| Erreurs                  | §5.2 : `invalid_request`, `invalid_grant`, `unsupported_grant_type`, `temporarily_unavailable` |
| Trop de tentatives       | Supabase Auth limite les connexions ; l'API répond `429` et journalise l'événement             |

Un même message d'erreur pour un email inconnu et un mauvais mot de passe : l'API ne révèle pas
quels comptes existent.

**Pourquoi le grant `password`.** La RFC 9700 (bonnes pratiques de sécurité OAuth 2.0, 2025)
interdit ce grant, parce qu'il fait passer le mot de passe par le client. Il est gardé ici en
connaissance de cause, avec ces limites :

- les seuls clients sont ceux de l'utilisateur lui-même (ses scripts, la documentation Swagger) :
  il n'y a pas d'application tierce à qui l'on confierait son mot de passe ;
- la connexion par code d'autorisation avec PKCE demanderait un serveur d'autorisation avec écran
  de consentement et redirections, sans client tiers pour en profiter ;
- le site, lui, n'utilise pas ce grant : il se connecte par Server Action, et la confirmation
  d'email utilise le flux **PKCE** de Supabase (`app/auth/callback/route.ts` échange le code contre
  une session).

**Évolution prévue** : dès qu'une application tierce devra accéder à l'API, remplacer le grant
`password` par le code d'autorisation avec PKCE (RFC 7636), et ne plus accepter le mot de passe à
cet endroit.

## 4. OpenID Connect : non retenu

OpenID Connect ajoute à OAuth 2.0 une couche d'**identité** : un *ID token* qui dit qui est
l'utilisateur à une application tierce, un point `userinfo`, et un document de découverte
(`/.well-known/openid-configuration`). Il sert surtout à **déléguer la connexion** (« Se connecter
avec Google ») ou à **fournir une identité** à d'autres applications.

**Décision : non retenu.** Constellation n'en a aucun des deux besoins aujourd'hui :

- une seule application, qui gère elle-même ses comptes (email et mot de passe dans Supabase Auth) ;
- aucune application tierce ne demande l'identité de nos utilisateurs ;
- l'API n'a besoin que d'**autoriser** (qui peut toucher à quel ciel), ce que fait le jeton
  d'accès : son `sub` suffit.

Le jeton d'accès est un JWT qui contient des informations d'identité (`sub`, `email`), mais ce
n'est pas un ID token au sens d'OpenID Connect, et l'API ne publie pas de découverte OIDC.

**À reconsidérer si** : on ajoute la connexion par un fournisseur d'identité (Google, Apple,
Microsoft Entra ID…) — Supabase Auth sait déléguer la connexion à ces fournisseurs, ce qui
changerait la configuration d'authentification et non le contrôle des droits de l'API —, ou si une
autre application doit connaître l'identité de nos utilisateurs.

## 5. Schémas de sécurité du contrat (securitySchemes)

Le document OpenAPI déclare trois façons de s'authentifier (`components.securitySchemes`) ; chaque
opération en exige **une au choix** (exigence globale `security`) :

| Schéma       | Type OpenAPI                           | Usage                                                                   |
| ------------ | -------------------------------------- | ----------------------------------------------------------------------- |
| `bearerAuth` | `http`, `scheme: bearer`, `bearerFormat: JWT` | Jeton d'accès dans `Authorization: Bearer <jeton>`                |
| `password`   | `oauth2`, flux `password`, `tokenUrl` et `refreshUrl` = `/api/v1/auth/token` | Le même jeton, obtenu par le bouton *Authorize* de Swagger |
| `cookieAuth` | `apiKey` dans le cookie `sb-<projet>-auth-token` | Session du site ; écritures acceptées depuis le site seulement |

Deux opérations sont publiques (`security: []`) : `POST /auth/token` (on n'a pas encore de jeton)
et `GET /openapi.json`. Un test vérifie que ce sont les seules (`tests/openapi.test.ts`).

## 6. Rôles et droits

### Rôles

| Rôle                         | Qui                                              | Comment il est reconnu                                    |
| ---------------------------- | ------------------------------------------------ | --------------------------------------------------------- |
| **Visiteur**                 | Quelqu'un sans compte, ou pas connecté           | Ni jeton ni session valide                                |
| **Propriétaire**             | L'utilisateur connecté, pour **son** ciel        | `sub` du JWT = `user_id` de la ligne                      |
| **Autre utilisateur**        | Un utilisateur connecté, face au ciel d'un autre | `sub` du JWT ≠ `user_id` de la ligne                      |
| **Administrateur du projet** | Le propriétaire du projet Supabase               | Tableau de bord Supabase (rôle `service_role`), **hors application** |

Il n'y a pas de rôle « administrateur » dans l'application : chaque ciel est personnel, personne
n'a à lire ou modifier celui d'un autre. L'application n'utilise que la clé publique de Supabase,
jamais la clé `service_role`, qui contournerait la row level security.

### Matrice rôles × objets × opérations

L = lire, C = créer, M = modifier, S = supprimer. ✓ = autorisé ; les autres cases donnent la
réponse HTTP de l'API.

| Objet (table)                                  | Opérations de l'API                                      | Visiteur | Propriétaire        | Autre utilisateur          |
| ---------------------------------------------- | -------------------------------------------------------- | -------- | ------------------- | -------------------------- |
| Ciel (lecture agrégée)                         | L : `GET /sky`                                           | 401      | ✓ (le sien)         | ne voit que son propre ciel |
| Centre (`hubs`)                                | L, C, M, S : `/hubs`, `/hubs/{id}`                       | 401      | ✓ L C M S           | 404 (invisible)            |
| Placement des centres (`hubs`, `sky_settings`) | M, S : `PUT` et `DELETE /hubs/placement`                 | 401      | ✓ M S               | ne touche que ses centres  |
| Domaine (`domains`)                            | L, C, M, S : `/domains`, `/domains/{id}`                 | 401      | ✓ L C M S           | 404 (invisible)            |
| Ordre des domaines (`domains.position`)        | M : `PUT /domains/order`                                 | 401      | ✓ M                 | ne range que ses domaines  |
| Palier (`stars`)                               | L, C, M, S : `/stars`, `/stars/{id}`                     | 401      | ✓ L C M S, sous les règles métier (409) | 404 (invisible) |
| Prérequis (`star_prerequisites`)               | via le palier : champ `prerequisiteIds`                  | 401      | ✓ entre ses paliers | 400 (référence refusée)    |
| Jeton                                          | C : `POST /auth/token`                                   | ✓        | ✓                   | ✓ (pour son propre compte) |
| Contrat                                        | L : `GET /openapi.json`, `/api/docs`                     | ✓        | ✓                   | ✓                          |

- **404 plutôt que 403** pour l'objet d'un autre : l'API ne confirme pas qu'il existe.
- **400** quand une écriture référence l'objet d'un autre (un palier rangé dans le domaine d'un
  autre, un prérequis pris dans un autre ciel) : les clés étrangères composites `(id, user_id)`
  de la base le refusent.
- **409** pour les règles métier du propriétaire : valider un palier verrouillé, créer une boucle
  de prérequis, annuler un palier dont d'autres dépendent.
- **403** pour une écriture envoyée avec le cookie depuis un autre site (section 7).
- Sur le site, le visiteur voit un **ciel de démonstration** : tout reste dans son navigateur,
  rien n'est écrit dans la base.

### Où chaque droit est appliqué (défense en profondeur)

| Couche              | Contrôle                                                                 | Code                                         |
| ------------------- | ------------------------------------------------------------------------ | -------------------------------------------- |
| Route de l'API      | Jeton ou session valides (401), origine des écritures par cookie (403)   | `lib/api/handler.ts`                         |
| Services métier     | Validation des données (400), règles des paliers (409)                   | `lib/services/`, `lib/validation.ts`         |
| Base de données     | Row level security `auth.uid() = user_id` sur les 5 tables, en lecture et en écriture ; droits accordés au seul rôle `authenticated` ; clés étrangères composites | `supabase/migrations/*.sql` |

Les tests de `tests/services/` utilisent une base simulée qui applique la même row level security
(`tests/helpers/fake-supabase.ts`) : Alice n'y lit ni ne modifie jamais le ciel de Bob.

## 7. Requêtes venues d'un autre site (CSRF)

Un autre site peut faire envoyer au navigateur une requête vers l'API, avec le cookie de session.
Trois protections :

1. **Origine** : une écriture (`POST`, `PUT`, `DELETE`) authentifiée par cookie n'est acceptée que
   si son en-tête `Origin` est celui du site ; sinon **403**, journalisé
   (`api.cross_site_refused`). Un jeton Bearer n'est pas concerné : un autre site ne peut pas le
   connaître.
2. **Type de contenu** : l'API n'accepte que du JSON (sinon 415). Un formulaire d'un autre site ne
   peut pas envoyer de JSON sans demande préalable CORS, que l'API n'autorise pas.
3. **Cookie** `SameSite=Lax` (réglage par défaut de `@supabase/ssr`).

Les Server Actions du site sont protégées par Next.js, qui compare lui aussi l'en-tête `Origin` à
l'hôte du site et refuse les écarts (documentation de `serverActions.allowedOrigins`).

## 8. Content-Security-Policy et en-têtes de sécurité

### Content-Security-Policy

La politique dit au navigateur ce qu'une page a le droit de charger et d'exécuter. Si un attaquant
parvenait à glisser du HTML dans une page (XSS), son script serait refusé par le navigateur.

| Réponses              | Politique                                                                                   | Envoyée par                |
| --------------------- | ------------------------------------------------------------------------------------------- | -------------------------- |
| Pages du site         | Scripts : uniquement ceux qui portent le **nonce** de la requête (`'strict-dynamic'`) ; ni script inline, ni `eval` en production ; styles du site ou portant le nonce ; tout le reste depuis le site seulement ; pas de cadre, de plugin ni de `<base>` | `proxy.ts`, `lib/security/csp.ts` |
| JSON de l'API         | `default-src 'none'; frame-ancestors 'none'` : rien à charger, jamais dans un cadre         | `proxy.ts`                 |
| Swagger (`/api/docs`) | Ses deux fichiers du CDN, épinglés à une version et vérifiés par leur empreinte (SRI), et son unique script inline, autorisé par son **hash** SHA-256 | `app/api/docs/route.ts` |

**Le nonce.** `proxy.ts` tire 128 bits aléatoires à chaque requête, les place dans la politique de
la réponse et dans celle de la requête ; Next.js les y lit et les ajoute à ses propres scripts.
Seuls les scripts écrits par le serveur pour cette réponse s'exécutent.

**Ce que cela change au rendu.** Un nonce n'existe qu'au moment de la requête : une page construite
à l'avance n'en porterait pas, et ses scripts seraient bloqués. Toutes les pages sont donc rendues
à chaque requête : `app/layout.tsx` attend la requête (`connection()`) et exporte `instant = false`,
ce qui supprime la coquille statique que servait le rendu partiel (`/`, `/login` et `/register`
étaient servis en partie ou entièrement en statique). Ce coût est accepté : les pages sont légères
et l'accueil lisait déjà la session à chaque visite. L'alternative documentée par Next.js, des
empreintes (SRI) calculées à la compilation qui gardent les pages statiques, est encore
expérimentale : la sécurité du site ne repose pas dessus.

**Choix et limites.**

- Les **attributs** `style` restent permis (`style-src-attr 'unsafe-inline'`) : React y écrit les
  couleurs et positions du ciel, et un attribut de style ne peut pas exécuter de code.
- **Zod** essaie `new Function` pour accélérer ses vérifications ; même interceptée, la tentative
  est signalée par le navigateur. `lib/validation.ts` l'en empêche (`jitless`).
- En **développement** seulement, `'unsafe-eval'` (piles d'erreurs de React) et les styles inline
  (rechargement à chaud) sont permis.
- Les violations sont envoyées à `/api/csp-report` (`report-uri` et `report-to`), qui les écrit dans
  le journal (section 9), sans la query string des adresses.

### Autres en-têtes

| En-tête                     | Valeur                                         | Rôle                                                     |
| --------------------------- | ---------------------------------------------- | -------------------------------------------------------- |
| `X-Frame-Options`           | `DENY`                                         | Pas d'affichage dans un cadre (anciens navigateurs)      |
| `X-Content-Type-Options`    | `nosniff`                                      | Le navigateur respecte le type annoncé                   |
| `Referrer-Policy`           | `strict-origin-when-cross-origin`              | Pas d'adresse complète envoyée aux autres sites          |
| `Permissions-Policy`        | `camera=(), microphone=(), geolocation=()`     | Capteurs refusés                                         |
| `Cache-Control` (API)       | `no-store`                                     | Les données d'un utilisateur ne restent dans aucun cache |
| `Reporting-Endpoints`       | `csp="/api/csp-report"`                        | Adresse des rapports de violation                        |

Les quatre premiers sont fixés dans `next.config.ts` pour toutes les réponses ; HTTPS et HSTS sont
assurés par l'hébergeur (Vercel).

## 9. Journal des événements de sécurité

`lib/security/log.ts` écrit **une ligne JSON par événement** sur la sortie du serveur, que Vercel
conserve et permet de filtrer (onglet *Logs*, rechercher `"type":"security"`). Exemple :

```json
{"type":"security","level":"warn","event":"auth.token.refused","time":"2026-12-10T14:31:42.537Z","method":"POST","path":"/api/v1/auth/token","ip":"203.0.113.7","grant":"password","reason":"invalid_credentials"}
```

| Événement                 | Niveau | Quand                                                                   | Détails                        |
| ------------------------- | ------ | ----------------------------------------------------------------------- | ------------------------------ |
| `auth.login.succeeded`    | info   | Connexion réussie sur le site                                            | `userId`                       |
| `auth.login.refused`      | warn   | Connexion refusée sur le site                                            | `reason`                       |
| `auth.token.issued`       | info   | Jeton émis par `POST /auth/token`                                        | `grant`, `userId`              |
| `auth.token.refused`      | warn   | Identifiants faux, jeton de rafraîchissement invalide, requête mal formée | `grant`, `reason`              |
| `auth.token.rate_limited` | warn   | Trop de tentatives (429 de Supabase Auth)                                | `grant`                        |
| `api.unauthenticated`     | warn   | Requête sans jeton ni session valides (401)                              | `reason` : `no_session`, `invalid_token`, `malformed_authorization` |
| `api.cross_site_refused`  | warn   | Écriture par cookie venue d'un autre site (403)                          | `origin`                       |
| `csp.violation`           | warn   | Le navigateur a bloqué un contenu interdit par la politique              | `document`, `directive`, `blocked`, `disposition` |

Chaque ligne porte aussi `time`, `method`, `path` (sans query string) et `ip` (première adresse
de `X-Forwarded-For`, fixée par Vercel).

**Jamais écrit** : mot de passe, jeton, cookie, email. Une valeur ne peut pas fabriquer une fausse
ligne : tout passe par `JSON.stringify`, qui échappe les retours à la ligne (injection de journal),
et chaque valeur est coupée à 200 caractères. Le point de rapport CSP n'écrit que 10 violations
par requête et refuse les corps de plus de 16 ko.

**Données personnelles.** L'adresse IP et l'identifiant d'utilisateur sont des données
personnelles, traitées pour la sécurité du service (intérêt légitime). La durée de conservation
est celle des journaux de l'hébergeur ; la CNIL recommande de 6 mois à 1 an pour des journaux de
sécurité. **À fixer** par le propriétaire du projet selon son offre Vercel.

**Limites.** L'application ne limite pas elle-même le nombre de requêtes : elle s'appuie sur les
limites de Supabase Auth pour la connexion et l'émission de jetons, et journalise leurs refus. Le
journal permet de repérer une attaque par force brute (nombreux `auth.*.refused` depuis une même
adresse) mais ne la bloque pas.

## 10. Vérifications

| Vérification                                                         | Où                                   | Résultat            |
| -------------------------------------------------------------------- | ------------------------------------ | ------------------- |
| Contrat OpenAPI valide (Redocly `recommended-strict`)                | `npm run lint:openapi`, CI           | Automatique         |
| Contrat à jour et complet                                            | `tests/openapi.test.ts`              | Automatique         |
| Réponses conformes au contrat (9 opérations, succès et erreurs)      | `tests/contract.test.ts`             | Automatique         |
| Politiques CSP, nonce, hash de la page Swagger                       | `tests/security/csp.test.ts`         | Automatique         |
| Proxy : nonce par requête, politique par type de réponse, session    | `tests/security/proxy.test.ts`       | Automatique         |
| Journal : format, niveaux, absence de secrets, injection             | `tests/security/log.test.ts`, `tests/api.test.ts`, `tests/actions/auth.test.ts` | Automatique |
| Point de rapport CSP : deux formats, limites                         | `tests/security/csp-report.test.ts`  | Automatique         |
| Pages et Swagger sans violation dans Chromium ; script inline et image tierce bloqués | `e2e/securite.spec.ts` (build de production) | Automatique (job `e2e`) |
| Rapports de violation envoyés par un vrai navigateur jusqu'au journal Vercel | Preview Vercel : provoquer une violation, lire *Logs* | **À exécuter** |
| Événements `auth.*` et `api.*` visibles dans les journaux Vercel avec un vrai compte | Preview Vercel avec Supabase | **À exécuter** |
| Temps de réponse des pages depuis le passage au rendu à la requête   | Preview Vercel, avant / après        | **À exécuter**      |

Le navigateur intégré utilisé pendant le développement a bien bloqué les violations provoquées,
mais n'a livré aucun rapport par la Reporting API en 70 secondes : la livraison des rapports par
un navigateur reste à constater sur la preview. Le point de rapport lui-même a été vérifié en lui
envoyant un rapport : la ligne `csp.violation` est apparue dans le journal du serveur, sans la
query string.
