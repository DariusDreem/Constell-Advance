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

**Vérification du JWT, à chaque requête** (`lib/supabase/jwt.ts`, appelé par `verifySession`
dans `lib/supabase/server.ts`), avec la bibliothèque `jose`. Elle s'applique au jeton Bearer de
l'API, au jeton du cookie du site et au proxy : le cookie n'est pas cru sur parole, `getSession()`
le lit (et le renouvelle s'il a expiré), puis il passe la même vérification.

| Contrôle                    | Règle                                                                                       |
| --------------------------- | ------------------------------------------------------------------------------------------- |
| Algorithme                  | `ES256` seul, celui de la clé ECC P-256 du projet (relevée dans le tableau de bord Supabase le 2026-12-11). `none`, `HS256`, `RS256` ou tout autre algorithme est refusé avant toute recherche de clé |
| Signature                   | Vérifiée avec la clé publique du projet que désigne `kid`, lue dans la JWKS `<URL du projet>/auth/v1/.well-known/jwks.json` |
| `iss`                       | Présent et égal à `<URL du projet>/auth/v1` : un jeton d'un autre projet Supabase est refusé |
| `aud`                       | Présent et égal à `authenticated` : la clé publique `anon` n'est pas un utilisateur          |
| `exp`                       | Présent et non dépassé                                                                      |
| `iat`                       | Présent, et pas plus d'une minute dans le futur (écart d'horloge toléré avec Supabase)      |
| Durée de vie                | `exp - iat` ne dépasse pas une heure : un jeton émis pour plus longtemps est refusé, même tout juste émis |
| `sub`, `role`, `session_id` | Présents ; `role` vaut `authenticated` (ni `anon` ni `service_role`)                        |

Un jeton qui échoue à l'un de ces contrôles donne **401** avec l'en-tête
`WWW-Authenticate: Bearer`, comme un jeton absent. Seuls `sub` (identifiant de l'utilisateur),
l'email et `session_id` sont lus ; l'API ne fait confiance à aucun identifiant d'utilisateur
envoyé dans le corps d'une requête.

- **Clés publiques** : lues une fois, puis gardées 10 minutes. Un `kid` inconnu les fait relire,
  au plus une fois toutes les 30 secondes, ce qui suit une rotation de clé. Si Supabase ne répond
  pas (5 secondes au plus), la réponse est **503** et non 401 : le jeton n'est pas en cause.
- **Révocation** : une clé révoquée dans Supabase peut encore être acceptée jusqu'à 20 minutes
  (10 minutes de cache chez Supabase, puis 10 minutes dans le serveur). Pour une révocation
  urgente, redéployer l'application vide le cache du serveur.
- **Durée de vie courte, imposée par le serveur** : un JWT se vérifie par sa signature, sans
  consulter la base ; une fois émis, il ne se retire pas. C'est sa courte durée de vie qui limite
  l'usage d'un jeton volé. Supabase la fixe (réglage *Access token expiry* du projet, 3 600
  secondes par défaut) ; le serveur refuse tout jeton émis pour plus d'une heure
  (`MAX_TOKEN_LIFETIME`), si bien qu'un réglage relevé par erreur ne rallonge pas la vie des
  jetons : ils seraient tous refusés, ce qui se voit tout de suite. Le réglage peut être abaissé
  (15 minutes, par exemple) sans rien changer au code.
- **Fermer une session** : `POST /api/v1/auth/logout` ferme la session Supabase du jeton (ou du
  cookie) : son jeton de rafraîchissement ne donne plus de nouveau jeton, et la session s'arrête
  au plus tard à l'expiration du jeton d'accès, une heure au plus. Seule cette session est
  fermée : les autres appareils de l'utilisateur restent connectés. Le jeton d'accès déjà émis,
  lui, reste accepté jusqu'à son `exp` : le refuser tout de suite demanderait de vérifier à chaque
  requête que sa session existe encore dans `auth.sessions`, donc une fonction SQL de plus
  (migration non écrite à ce jour).
- **Sur Vercel** : une requête dont le jeton Bearer est un JWT non signé (`alg: none`) est refusée
  par la plateforme avant d'atteindre l'API (403 « Forbidden » en texte brut, constaté en
  production le 2026-12-11). Le serveur le refuse aussi (401) quand la requête l'atteint, en local
  ou ailleurs.
- **Pourquoi pas `getClaims()`** : la fonction de Supabase vérifie la signature et l'expiration,
  mais ni `iss` ni `aud`, et elle suit l'algorithme annoncé par le jeton (pour `HS256`, elle
  interroge le serveur Auth). La vérification est donc faite ici, avec des règles écrites.

`tests/security/jwt.test.ts` signe de vrais jetons avec de vraies clés P-256 et vérifie chaque
règle : chaque refus est attribué au contrôle attendu (algorithme, signature, `iss`, `aud`,
`exp`, `iat`, durée de vie…).

**Deuxième vérification, dans la base.** Le même jeton est transmis à PostgREST : PostgreSQL relit
`auth.uid()` (le `sub`) dans le JWT et applique la row level security. Même si le code de l'API
oubliait un contrôle, la base ne rendrait ni ne modifierait les lignes d'un autre utilisateur.

Le jeton n'est jamais écrit dans le journal (section 9), ni stocké côté serveur.

### Mots de passe

Le site ne stocke aucun mot de passe. Il les transmet à Supabase Auth (connexion et inscription
sur le site, `POST /api/v1/auth/token`) sans les garder ni les écrire dans le journal.

| Élément             | Ce qui est fait                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------- |
| Algorithme          | **bcrypt**, choisi par Supabase Auth et non réglable ; un sel aléatoire par mot de passe ; empreinte dans `auth.users.encrypted_password` |
| Coût                | 10 (`bcrypt.DefaultCost` dans le code de Supabase Auth ; les empreintes commencent par `$2a$10$`), le minimum que l'OWASP demande pour bcrypt |
| Limite de 72 octets | bcrypt ne lit que les 72 premiers octets : deux mots de passe identiques jusque-là auraient la même empreinte. Le site refuse un mot de passe plus long, compté en octets UTF-8 (une lettre accentuée en compte deux), avant d'appeler Supabase : `passwordSchema` dans `lib/validation.ts`, utilisé à l'inscription, à la connexion et par `POST /auth/token` |
| Longueur minimale   | 8 caractères, vérifiés par le site                                                                |

**Pourquoi bcrypt et pas Argon2id** (décision du 2026-12-11). L'OWASP recommande Argon2id en
premier choix, et accepte bcrypt avec un coût d'au moins 10 et la limite de 72 octets. Supabase
Auth hache toujours les nouveaux mots de passe avec bcrypt. Pour obtenir Argon2id, il faudrait
hacher dans le serveur, puis importer l'empreinte par l'API d'administration de Supabase
(`password_hash`, qui accepte Argon2id) :

- le serveur aurait besoin de la clé `service_role`, qui contourne la row level security : sa
  fuite exposerait le ciel de tous les utilisateurs ;
- le mot de passe en clair passerait par notre code, et Supabase ne pourrait plus appliquer ses
  règles de robustesse ni sa détection des mots de passe fuités ;
- un mot de passe changé directement auprès de Supabase repasserait en bcrypt.

Le gain d'Argon2id ne compte que si la table des comptes de Supabase fuitait et qu'un attaquant
cherchait à casser les empreintes hors ligne. Il pèse moins que ces risques.

**Réglages du projet Supabase, À vérifier dans le tableau de bord** : la protection contre les
mots de passe fuités (HaveIBeenPwned, offre Pro et au-delà), la longueur minimale et les
caractères exigés (le NIST demande 15 caractères quand le mot de passe est le seul facteur), et
l'option *Secure password change*.

Sources : [Supabase, Password security](https://supabase.com/docs/guides/auth/password-security),
[code de Supabase Auth, `internal/crypto/password.go`](https://github.com/supabase/auth/blob/master/internal/crypto/password.go),
[OWASP, Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).

## 3. OAuth 2.0

`POST /api/v1/auth/token` suit la RFC 6749 :

| Élément                  | Ce que fait l'API                                                                              |
| ------------------------ | ---------------------------------------------------------------------------------------------- |
| Grant `password`         | §4.3 : `username` (email) et `password`, en formulaire ou en JSON                              |
| Grant `refresh_token`    | §6 : nouvelle paire de jetons, émise par Supabase Auth, qui renouvelle aussi le jeton de rafraîchissement |
| Scope                    | §3.3 : paramètre `scope` (`sky:read`, `sky:write`, séparés par une espace) ; tous les scopes s'il est absent. Au renouvellement, le jeton garde le scope de sa session (section 6, « Scopes ») |
| Réponse                  | §5.1 : `access_token`, `token_type: "bearer"`, `expires_in`, `refresh_token`, `scope` (scopes accordés), avec `Cache-Control: no-store` et `Pragma: no-cache` |
| Erreurs                  | §5.2 : `invalid_request`, `invalid_grant`, `unsupported_grant_type`, `invalid_scope`, `temporarily_unavailable` |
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
opération en exige **une au choix**, avec un scope : `sky:read` dans l'exigence globale `security`
(toutes les lectures en héritent), `sky:write` sur chaque écriture, qui remplace l'exigence globale :

| Schéma       | Type OpenAPI                           | Usage                                                                   |
| ------------ | -------------------------------------- | ----------------------------------------------------------------------- |
| `bearerAuth` | `http`, `scheme: bearer`, `bearerFormat: JWT` | Jeton d'accès dans `Authorization: Bearer <jeton>`                |
| `password`   | `oauth2`, flux `password`, `tokenUrl` et `refreshUrl` = `/api/v1/auth/token` | Le même jeton, obtenu par le bouton *Authorize* de Swagger |
| `cookieAuth` | `apiKey` dans le cookie `sb-<projet>-auth-token` | Session du site ; écritures acceptées depuis le site seulement |

Deux opérations sont publiques (`security: []`) : `POST /auth/token` (on n'a pas encore de jeton)
et `GET /openapi.json`.

Les deux scopes sont déclarés, avec leur description, dans le flux `password` du schéma `oauth2` ;
OpenAPI 3.1 permet de nommer les mêmes scopes sur `bearerAuth` et `cookieAuth`. Chaque opération
protégée décrit **401** (jeton absent, invalide ou expiré) et **403** (scope insuffisant, ou
écriture par cookie venue d'un autre site). `tests/openapi.test.ts` vérifie ces points (seules
deux opérations publiques, scope de chaque opération, 401 et 403 partout), et Redocly valide le
document (`npm run lint:openapi`).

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

### Scopes

Le rôle dit à qui est le ciel ; le scope dit ce qu'un jeton a le droit d'y faire. Le propriétaire
peut ainsi donner à un script un jeton qui ne fait que lire son ciel.

| Scope       | Donne                                                               | Exigé par                                                    |
| ----------- | ------------------------------------------------------------------- | ------------------------------------------------------------ |
| `sky:read`  | Lire son ciel                                                       | Chaque `GET` de l'API                                        |
| `sky:write` | Créer, modifier et supprimer dans son ciel ; donne aussi `sky:read` | Chaque `POST`, `PUT` et `DELETE` de l'API ; les Server Actions qui écrivent |

- **Émission** : `POST /api/v1/auth/token` lit le paramètre `scope`. Sans lui, le jeton a les deux
  scopes. `sky:write` donne aussi `sky:read` : pour écrire, le serveur relit le ciel (règles des
  paliers), et PostgreSQL doit voir une ligne pour la modifier. Un scope inconnu reçoit
  `400 invalid_scope`, avant tout appel à Supabase.
- **Enregistrement** : un jeton limité a une ligne dans la table `token_scopes` (migration
  `0004_token_scopes.sql`), à la clé de sa session Supabase (claim `session_id` du JWT). Elle est
  écrite une seule fois, à l'émission, avant l'envoi du jeton ; la base n'accorde ni modification
  ni suppression, et refuse une ligne pour une autre session que celle du jeton : le jeton ne peut
  pas élargir son scope. Si la ligne ne peut pas être écrite, les jetons ne sont pas envoyés, leur
  session est fermée, et l'API répond **503**.
- **Renouvellement** : un jeton renouvelé reste dans la même session, donc garde son scope.
  Demander plus au renouvellement ne donne rien de plus ; la réponse donne le scope réel
  (RFC 6749 §3.3).
- **Session sans ligne** : la session du site et un jeton demandé avec tous les scopes n'ont pas
  de ligne ; ils ont les deux scopes, comme avant la migration. Seul un jeton limité a besoin d'une
  ligne.
- **Contrôle par l'API** : `authed` (`lib/api/handler.ts`) vérifie le scope de chaque opération
  avant de lire le corps ou le ciel. Sans lui : **403** `insufficient_scope`, avec l'en-tête
  `WWW-Authenticate: Bearer error="insufficient_scope", scope="sky:write"` (RFC 6750 §3.1), et
  l'événement `api.scope_refused` au journal. Les Server Actions exigent `sky:write`
  (`lib/actions/run.ts`).
- **Contrôle par la base** : les politiques des cinq tables du ciel exigent `sky:read` pour lire et
  `sky:write` pour écrire (fonction `session_has_scope`). Un jeton `sky:read` ne peut donc pas
  écrire, même en appelant Supabase directement avec la clé publique.

**Limite.** Le scope protège le ciel, pas le compte. Un jeton Supabase, quel que soit son scope,
peut appeler Supabase Auth pour son propre compte, par exemple pour changer le mot de passe, puis
ouvrir une session complète. Un jeton `sky:read` se garde donc comme un mot de passe. L'option
*Secure password change* de Supabase Auth réduit ce risque : elle demande de se réauthentifier
pour changer le mot de passe d'une session ouverte depuis plus de 24 heures. Ce réglage du projet
est **À vérifier** dans le tableau de bord Supabase.

**Migration.** Tant que `0004_token_scopes.sql` n'est pas exécutée, demander `scope=sky:read`
répond **503**, et tout le reste fonctionne comme avant : aucune session ne peut encore être
limitée. Elle est en place sur le projet réel : la suppression d'un compte, qui appelle sa fonction
`session_has_scope()`, y a réussi le 29 décembre 2026, d'après le propriétaire.

### Règle de propriété

Une ligne de la base appartient au compte dont l'identifiant est dans sa colonne `user_id` :
c'est le `sub` du JWT, que PostgreSQL lit avec `auth.uid()`. Le propriétaire peut lire, créer,
modifier et supprimer ses lignes ; aucun autre compte ne peut rien en faire.

- `user_id` est posé par le serveur à partir du jeton vérifié, jamais lu dans le corps d'une
  requête ; la base le vérifie encore (`with check ((select auth.uid()) = user_id)`).
- Lecture, modification et suppression passent par la row level security : la ligne d'un autre
  compte est invisible, comme si elle n'existait pas.
- Le serveur vérifie aussi la propriété lui-même, sans compter sur la base : chaque requête de
  `lib/data.ts` et de `lib/services/` filtre sur `user_id` = l'utilisateur du jeton vérifié. Une
  politique supprimée ou élargie par erreur, ou un client qui contournerait les politiques,
  n'ouvrirait donc pas le ciel d'un autre.
- Les écritures groupées (`PUT /hubs/placement`, `PUT /domains/order`) vérifient d'abord que
  chaque identifiant est à l'utilisateur (`checkOwned`, `lib/services/rows.ts`) : un seul
  identifiant d'un autre, ou inconnu, refuse toute la requête (**404**) et rien n'est écrit.
- Les liens entre lignes (domaine → centre, palier → domaine, prérequis → palier) passent par des
  clés étrangères composites `(id, user_id)` : on ne peut relier que ses propres lignes.
- Le visiteur n'a ni jeton ni session : pour la base, il est le rôle `anon`, à qui aucune
  politique n'ouvre une ligne. Le propriétaire et l'autre utilisateur ont le rôle `authenticated`.

### Matrice des points d'entrée

Une ligne par point d'entrée, pour chacun des trois rôles de l'application. **Connecté** veut dire
un jeton d'accès (`Authorization: Bearer`) ou le cookie de session du site, vérifiés à chaque
requête (section 2). **Scope** : celui que l'opération exige ; un jeton qui ne l'a pas reçoit
**403** `insufficient_scope` avant toute lecture du ciel (« — » : aucun scope). Les colonnes de
rôle donnent la réponse obtenue avec le scope exigé : pour l'autre utilisateur, celle qu'il reçoit
quand il vise l'objet du propriétaire.

`tests/security/matrice.test.ts` relit ce tableau et le compare au code : une route, une page ou
une Server Action ajoutée sans sa ligne fait échouer la CI, comme une ligne qui ne correspond plus
à rien, un accès ou un scope différents de ceux du contrat OpenAPI, ou une Server Action qui écrit
sans exiger `sky:write`.

#### API REST (`/api/v1`)

Toute écriture envoyée avec le cookie depuis un autre site reçoit **403** avant d'être lue
(section 7). Un `{id}` qui n'est pas un UUID reçoit **400**.

| Méthode | Point d'entrée | Accès | Scope | Règle de propriété | Visiteur | Propriétaire | Autre utilisateur |
| ------- | -------------- | ----- | ----- | ------------------ | -------- | ------------ | ----------------- |
| `GET` | `/api/v1/sky` | Connecté | `sky:read` | Les cinq tables, filtrées par la row level security | 401 | 200, son ciel | 200, son propre ciel seulement |
| `GET` | `/api/v1/hubs` | Connecté | `sky:read` | Row level security sur `hubs` | 401 | 200, ses centres | 200, ses propres centres seulement |
| `POST` | `/api/v1/hubs` | Connecté | `sky:write` | `user_id` = `sub` | 401 | 201 | 409 s'il reprend l'`id` du centre d'un autre (identifiant déjà pris) |
| `GET` | `/api/v1/hubs/{id}` | Connecté | `sky:read` | Row level security | 401 | 200 | 404 |
| `PUT` | `/api/v1/hubs/{id}` | Connecté | `sky:write` | Row level security ; l'`id` du chemin l'emporte sur le corps | 401 | 200 | 404 |
| `DELETE` | `/api/v1/hubs/{id}` | Connecté | `sky:write` | Row level security ; ses domaines reviennent au centre principal | 401 | 204 | 404 |
| `PUT` | `/api/v1/hubs/placement` | Connecté | `sky:write` | Chaque `hubId` vérifié avant d'écrire ; row level security sur `hubs` ; `sky_settings` écrit avec `user_id` = `sub` | 401 | 204 | 404, aucune position enregistrée |
| `DELETE` | `/api/v1/hubs/placement` | Connecté | `sky:write` | Row level security : ne remet à zéro que ses centres et ses réglages | 401 | 204 | 204, sans effet sur le ciel d'un autre |
| `GET` | `/api/v1/domains` | Connecté | `sky:read` | Row level security sur `domains` | 401 | 200, ses domaines | 200, ses propres domaines seulement |
| `POST` | `/api/v1/domains` | Connecté | `sky:write` | `user_id` = `sub` ; clé composite vers le centre | 401 | 201 | 409 s'il reprend l'`id` d'un autre ; 400 si `hubId` est le centre d'un autre |
| `GET` | `/api/v1/domains/{id}` | Connecté | `sky:read` | Row level security | 401 | 200 | 404 |
| `PUT` | `/api/v1/domains/{id}` | Connecté | `sky:write` | Row level security ; clé composite vers le centre | 401 | 200 | 404 ; 400 si `hubId` est le centre d'un autre |
| `DELETE` | `/api/v1/domains/{id}` | Connecté | `sky:write` | Row level security ; ses paliers sont supprimés avec lui | 401 | 204 | 404 |
| `PUT` | `/api/v1/domains/order` | Connecté | `sky:write` | Chaque `id` vérifié avant d'écrire ; row level security ; clé composite vers le centre | 401 | 204 | 404, aucun domaine déplacé ; 400 si `hubId` est le centre d'un autre |
| `GET` | `/api/v1/stars` | Connecté | `sky:read` | Row level security sur `stars` | 401 | 200, ses paliers | 200, ses propres paliers seulement |
| `POST` | `/api/v1/stars` | Connecté | `sky:write` | `user_id` = `sub` ; clés composites vers les domaines et les prérequis | 401 | 201 ; 409 si une règle métier l'interdit | 409 s'il reprend l'`id` d'un autre ; 400 si le domaine ou un prérequis est à un autre |
| `GET` | `/api/v1/stars/{id}` | Connecté | `sky:read` | Row level security | 401 | 200 | 404 |
| `PUT` | `/api/v1/stars/{id}` | Connecté | `sky:write` | Row level security ; clés composites | 401 | 200 ; 409 si une règle métier l'interdit | 404 |
| `DELETE` | `/api/v1/stars/{id}` | Connecté | `sky:write` | Row level security ; ses liens de prérequis partent avec lui | 401 | 204 | 404 |
| `POST` | `/api/v1/auth/token` | Public | — | Supabase Auth vérifie les identifiants ou le jeton de rafraîchissement ; le jeton émis ne vaut que pour ce compte | 200 avec de bons identifiants, sinon 400 `invalid_grant` ; 400 `invalid_scope` pour un scope inconnu ; 429 après trop d'essais | idem | idem : il n'obtient qu'un jeton pour son propre compte |
| `POST` | `/api/v1/auth/logout` | Connecté | `sky:read` | Ferme seulement la session du jeton ou du cookie qui appelle : aucun paramètre ne désigne une autre session | 401 | 204 : le jeton de rafraîchissement de cette session ne sert plus | 204 pour sa propre session ; il ne peut pas viser celle d'un autre |
| `GET` | `/api/v1/openapi.json` | Public | — | Aucune donnée d'utilisateur | 200 | 200 | 200 |
| `GET`, `POST`, `PUT`, `PATCH`, `DELETE` | `/api/v1/{autre chemin}` | Public | — | Aucune donnée d'utilisateur | 404 | 404 | 404 |

#### Autres routes du serveur

| Méthode | Point d'entrée | Accès | Scope | Règle de propriété | Visiteur | Propriétaire | Autre utilisateur |
| ------- | -------------- | ----- | ----- | ------------------ | -------- | ------------ | ----------------- |
| `GET` | `/api/docs` | Public | — | Page Swagger, aucune donnée d'utilisateur | 200 | 200 | 200 |
| `POST` | `/api/csp-report` | Public | — | N'écrit que dans le journal (16 ko et 10 rapports au plus) | 204 | 204 | 204 |
| `GET` | `/auth/callback` | Public | — | Échange le code du lien de confirmation (PKCE) contre la session du compte confirmé | Redirigé vers `/` si le code est valide, sinon vers `/login` | idem | idem |

#### Pages du site

| Méthode | Point d'entrée | Accès | Scope | Règle de propriété | Visiteur | Propriétaire | Autre utilisateur |
| ------- | -------------- | ----- | ----- | ------------------ | -------- | ------------ | ----------------- |
| `GET` | `/` | Public | `sky:read`, vérifié par la base | Visiteur : ciel de démonstration, rien n'est lu dans la base ; connecté : son ciel, lu sous la row level security | 200, démonstration | 200, son ciel | 200, son propre ciel seulement |
| `GET` | `/login` | Public | — | Aucune donnée d'utilisateur | 200 | Redirigé vers `/` | Redirigé vers `/` |
| `GET` | `/register` | Public | — | Aucune donnée d'utilisateur | 200 | Redirigé vers `/` | Redirigé vers `/` |
| `GET` | `/confidentialite` | Public | — | Aucune donnée d'utilisateur : la même page pour tous | 200 | 200 | 200 |
| `GET` | `/compte` | Session | — | Ne montre que l'email du compte de la session ; l'export passe par `GET /api/v1/sky` | Redirigé vers `/login` | 200, son compte | 200, son propre compte seulement |
| `GET` | `/compte/supprime` | Public | — | Aucune donnée d'utilisateur : confirme une suppression déjà faite | 200 | Redirigé vers `/compte` | Redirigé vers `/compte` |

#### Server Actions du site

Le site écrit par des Server Actions : des `POST` vers la page, dont Next.js vérifie l'origine.
Elles passent par les mêmes services et la même base que l'API, et répondent toujours 200 : un
refus est un message affiché, pas un code HTTP. « Session » veut dire le cookie de session du site.
La session du site a tous les scopes ; une session sans `sky:write` (un jeton de l'API placé à la
main dans le cookie) reçoit « Cette session ne permet que la lecture… » et rien n'est écrit.

| Méthode | Point d'entrée | Accès | Scope | Règle de propriété | Visiteur | Propriétaire | Autre utilisateur |
| ------- | -------------- | ----- | ----- | ------------------ | -------- | ------------ | ----------------- |
| Action | `signIn` | Public | — | Supabase Auth ; même message pour un email inconnu et un mauvais mot de passe | Session ouverte avec de bons identifiants, sinon « Email ou mot de passe incorrect. » | idem | N'ouvre une session que sur un compte dont il a le mot de passe |
| Action | `signUp` | Public | — | Supabase Auth ; le compte ne s'ouvre qu'après confirmation de l'email | Compte créé, à confirmer par email ; sinon la raison du refus. « Regarde tes emails… » que l'adresse soit nouvelle ou déjà prise | idem (un autre compte) | Avec l'email d'un compte existant : même réponse, aucun accès à ce compte (si la confirmation d'email est active dans Supabase) |
| Action | `signOut` | Session | — | Révoque les jetons de rafraîchissement de ce compte | Sans effet, retour à l'accueil | Session fermée | Ne ferme que sa propre session |
| Action | `deleteAccount` | Session | `sky:write` | Mot de passe du compte vérifié par Supabase Auth ; la fonction SQL `delete_account()` ne prend aucun paramètre et supprime le compte du jeton (`auth.uid()`) | « Ta session a expiré : reconnecte-toi. » | Compte et ciel supprimés, puis redirigé vers `/compte/supprime` ; « Mot de passe incorrect : rien n'a été supprimé. » sinon | Ne peut supprimer que son propre compte |
| Action | `saveHub` | Session | `sky:write` | Comme `POST` et `PUT /hubs` | « Ta session a expiré : reconnecte-toi. » | Enregistré | Refusé par la base, rien n'est écrit |
| Action | `deleteHub` | Session | `sky:write` | Comme `DELETE /hubs/{id}` | « Ta session a expiré : reconnecte-toi. » | Supprimé | Répond « succès » (suppression idempotente), mais rien n'est supprimé |
| Action | `placeHubs` | Session | `sky:write` | Comme `PUT /hubs/placement` | « Ta session a expiré : reconnecte-toi. » | Enregistré | « Un de ces centres n'existe pas. », rien n'est enregistré |
| Action | `resetHubPlacement` | Session | `sky:write` | Comme `DELETE /hubs/placement` | « Ta session a expiré : reconnecte-toi. » | Remis à zéro | Sans effet sur le ciel d'un autre |
| Action | `saveDomain` | Session | `sky:write` | Comme `POST` et `PUT /domains` | « Ta session a expiré : reconnecte-toi. » | Enregistré | Refusé par la base, rien n'est écrit |
| Action | `deleteDomain` | Session | `sky:write` | Comme `DELETE /domains/{id}` | « Ta session a expiré : reconnecte-toi. » | Supprimé | Répond « succès » (suppression idempotente), mais rien n'est supprimé |
| Action | `arrangeDomains` | Session | `sky:write` | Comme `PUT /domains/order` | « Ta session a expiré : reconnecte-toi. » | Enregistré | « Un de ces domaines n'existe pas. », rien n'est déplacé ; refusé si le centre est à un autre |
| Action | `saveStar` | Session | `sky:write` | Comme `POST` et `PUT /stars`, règles métier revérifiées | « Ta session a expiré : reconnecte-toi. » | Enregistré | Refusé, rien n'est écrit |
| Action | `deleteStar` | Session | `sky:write` | Comme `DELETE /stars/{id}` | « Ta session a expiré : reconnecte-toi. » | Supprimé | Répond « succès » (suppression idempotente), mais rien n'est supprimé |

### Codes de refus

- **404 plutôt que 403** pour l'objet d'un autre : l'API ne confirme pas qu'il existe.
- **409 sur un `POST` qui reprend l'`id` d'un autre** : les identifiants sont uniques pour toute
  la base, la création est donc refusée. La réponse confirme qu'un objet porte cet identifiant,
  sans rien en dire d'autre ; un UUID tiré au hasard ne se devine pas.
- **400** quand une écriture relie l'objet d'un autre (un palier rangé dans le domaine d'un autre,
  un prérequis pris dans un autre ciel) : les clés étrangères composites le refusent.
- **409** pour les règles métier du propriétaire : valider un palier verrouillé, créer une boucle
  de prérequis, annuler un palier dont d'autres dépendent.
- **403** `insufficient_scope` pour un jeton qui n'a pas le scope de l'opération (« Scopes »).
- **403** pour une écriture envoyée avec le cookie depuis un autre site (section 7).
- Sur le site, le visiteur voit un **ciel de démonstration** : tout reste dans son navigateur,
  rien n'est écrit dans la base.

### Où chaque droit est appliqué (défense en profondeur)

| Couche              | Contrôle                                                                 | Code                                         |
| ------------------- | ------------------------------------------------------------------------ | -------------------------------------------- |
| Route de l'API      | Jeton ou session valides (401), scope de l'opération (403), origine des écritures par cookie (403) | `lib/api/handler.ts` |
| Server Actions      | Session valide, scope `sky:write`                                        | `lib/actions/run.ts`                         |
| Services métier     | Propriété : filtre `user_id` sur chaque requête, identifiants des écritures groupées vérifiés avant d'écrire (404) ; validation des données (400) ; règles des paliers (409) | `lib/services/`, `lib/data.ts`, `lib/validation.ts` |
| Base de données     | Row level security `auth.uid() = user_id` et scope de la session (`session_has_scope`) sur les 5 tables, en lecture et en écriture ; droits accordés au seul rôle `authenticated` ; clés étrangères composites | `supabase/migrations/*.sql` |

Les tests de `tests/services/` utilisent une base simulée qui applique la même row level security,
scopes compris (`tests/helpers/fake-supabase.ts`) : Alice n'y lit ni ne modifie jamais le ciel de
Bob, et une session `sky:read` n'y écrit rien. Deux tests vérifient chaque couche séparément :

- `tests/security/access.test.ts` prend la liste des 20 opérations protégées dans le contrat et
  les appelle toutes de trois façons : sans jeton valide (**401**, rien n'est lu), avec un jeton
  `sky:read` (**403** sur chaque écriture, rien n'est écrit) et sur l'objet de Bob (refus de la
  matrice, ciel de Bob intact et absent de la réponse). Une opération ajoutée au contrat sans ces
  cas fait échouer le test.
- `tests/security/ownership.test.ts` coupe la row level security de la base simulée, comme si les
  politiques avaient disparu : Alice ne lit ni ne modifie toujours rien du ciel de Bob, et chaque
  requête envoyée par les services nomme son `user_id`. Retirer un seul de ces filtres du code
  fait échouer le test (vérifié pour chacun des 14 filtres).

### Suppression d'un compte

Le serveur n'a que la clé publiable de Supabase : il ne peut pas supprimer un compte avec l'API
d'administration, et lui donner la clé `service_role` ouvrirait toute la base. La migration
`0005_delete_account.sql` ajoute donc une fonction SQL, `public.delete_account()`, qui a les droits
de son propriétaire (`security definer`). Elle est la seule de ce genre, et tient en peu :

- elle ne prend aucun paramètre et supprime le compte du jeton (`auth.uid()`) : l'appel ne peut
  pas en désigner un autre ;
- elle exige `sky:write` : un jeton `sky:read` est refusé (`42501`) ;
- seul le rôle `authenticated` peut l'appeler, et son `search_path` est vide.

Supprimer la ligne de `auth.users` supprime le reste en cascade : centres, domaines, paliers,
prérequis, réglages, scopes, et les sessions de Supabase Auth.

Avant de l'appeler, `lib/services/account.ts` demande à Supabase Auth de vérifier le mot de passe :
une session laissée ouverte sur un poste partagé ne suffit pas. Un jeton d'accès déjà émis reste
valable jusqu'à son expiration, une heure au plus, mais il ne lit plus rien et ne peut plus rien
écrire : ses lignes n'existent plus, et les clés étrangères refusent un compte absent.

**Limite.** Le mot de passe est demandé par le site, pas par la base. Un jeton `sky:write` volé
peut appeler `delete_account()` directement, comme il peut déjà effacer tout le ciel.

**Migration.** Tant que `0005_delete_account.sql` n'est pas exécutée, le bouton répond « Cette
fonctionnalité demande une migration Supabase… » et rien n'est supprimé. Le propriétaire l'a
exécutée, puis a supprimé un compte de test en production le 29 décembre 2026 (REC-26).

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
| `auth.signup.refused`     | warn   | Inscription refusée, par le site ou par Supabase Auth                    | `reason` : `invalid_input` ou le code d'erreur de Supabase |
| `auth.token.issued`       | info   | Jeton émis par `POST /auth/token`                                        | `grant`, `userId`, `scope`     |
| `auth.token.refused`      | warn   | Identifiants faux, jeton de rafraîchissement invalide, requête mal formée | `grant`, `reason`              |
| `auth.token.rate_limited` | warn   | Trop de tentatives (429 de Supabase Auth)                                | `grant`                        |
| `auth.logout`             | info   | Session fermée par `POST /auth/logout`                                   | `userId`, `via` : `token` ou `cookie` |
| `api.unauthenticated`     | warn   | Requête sans jeton ni session valides (401)                              | `reason` : `no_session`, `invalid_token`, `malformed_authorization` |
| `api.cross_site_refused`  | warn   | Écriture par cookie venue d'un autre site (403)                          | `origin`                       |
| `api.scope_refused`       | warn   | Jeton ou session sans le scope de l'opération (403)                      | `userId`, `required`, `granted` |
| `account.deleted`         | info   | Compte supprimé par son utilisateur                                      | `userId`                       |
| `account.delete_refused`  | warn   | Suppression refusée ou échouée                                           | `userId`, `reason` : `forbidden` (mot de passe), `unavailable`, `failed` |
| `csp.violation`           | warn   | Le navigateur a bloqué un contenu interdit par la politique              | `document`, `directive`, `blocked`, `disposition` |

Chaque ligne porte aussi `time`, `method`, `path` (sans query string) et `ip` (première adresse
de `X-Forwarded-For`, fixée par Vercel).

**Jamais écrit** : mot de passe, jeton, cookie, email. Une valeur ne peut pas fabriquer une fausse
ligne : tout passe par `JSON.stringify`, qui échappe les retours à la ligne (injection de journal),
et chaque valeur est coupée à 200 caractères. Le point de rapport CSP n'écrit que 10 violations
par requête et refuse les corps de plus de 16 ko.

**Données personnelles.** L'adresse IP et l'identifiant d'utilisateur sont des données
personnelles, traitées pour la sécurité du service (intérêt légitime). La durée de conservation
est celle des journaux de l'hébergeur : **1 heure** avec l'offre gratuite de Vercel (Hobby), celle
du projet. C'est peu pour enquêter après une attaque : la CNIL recommande de 6 mois à 1 an pour des
journaux de sécurité. Les garder plus longtemps demande une autre offre ou un *log drain* (P-03 du
[plan de correction](plan-de-correction.md#4-corrections-planifiées)).

**Limites.** L'application ne limite pas elle-même le nombre de requêtes : elle s'appuie sur les
limites de Supabase Auth pour la connexion et l'émission de jetons, et journalise leurs refus. Le
journal permet de repérer une attaque par force brute (nombreux `auth.*.refused` depuis une même
adresse) mais ne la bloque pas.

### Données personnelles et RGPD

La page publique `/confidentialite` dit aux utilisateurs ce qui est gardé, où, combien de temps, et
leurs droits. Ce qu'elle tient de l'extérieur du code (responsable, durées des hébergeurs) est
dans `lib/privacy.ts` : une seule modification met la page à jour.

| Droit | Comment l'exercer | Code |
| ----- | ----------------- | ---- |
| Information (articles 13 et 14) | `/confidentialite`, liée depuis le panneau, la connexion et l'inscription | `app/confidentialite/page.tsx` |
| Accès et portabilité (15 et 20) | `/compte`, « Exporter mes données » : la réponse de `GET /api/v1/sky` dans un fichier JSON | `components/account/ExportData.tsx`, `lib/export.ts` |
| Effacement (17) | `/compte`, « Supprimer mon compte », confirmé par le mot de passe | `lib/services/account.ts`, `0005_delete_account.sql` |
| Rectification (16), limitation (18), opposition (21) | Le ciel se modifie dans le site ; le reste par email au responsable | — |

| Sous-traitant | Ce qu'il garde | Où | Durée |
| ------------- | -------------- | -- | ----- |
| Supabase (offre Free) | Comptes, sessions, ciels ; journaux de l'API et de la base | Paris | Jusqu'à la suppression du compte ; journaux : 1 jour. Pas de sauvegarde automatique |
| Vercel (offre Hobby) | Journal de sécurité et journaux du site | Fonctions à Paris (`cdg1`, `vercel.json`) ; `proxy.ts` peut tourner dans une autre région | 1 heure |
| Google (compte Gmail créé pour le site) | Copie des emails de confirmation, avec l'adresse des inscrits | Google Ireland Limited ; traitement possible hors de l'Union européenne | 30 jours au plus : le responsable vide à la main les messages envoyés et la corbeille |

**Point ouvert.** L'accord de sous-traitance de Vercel (DPA, article 28 du RGPD) dit s'appliquer aux
offres Pro et Enterprise ; l'offre Hobby n'y est pas citée (lu le 26 décembre 2026 sur
https://vercel.com/legal/dpa). Le propriétaire du projet doit choisir : changer d'offre, obtenir
une réponse écrite de Vercel, ou héberger ailleurs
([deploiement.md §9](deploiement.md#9-héberger-ailleurs-que-sur-vercel)).

La même question se pose pour Gmail : c'est un service grand public, dont Google se dit responsable
du traitement (lu le 29 décembre 2026 sur https://policies.google.com/privacy?hl=fr), et non un
sous-traitant lié par un contrat. Un service d'envoi professionnel, avec un nom de domaine, le réglerait.

## 10. Vérifications

| Vérification                                                         | Où                                   | Résultat            |
| -------------------------------------------------------------------- | ------------------------------------ | ------------------- |
| Contrat OpenAPI valide (Redocly `recommended-strict`)                | `npm run lint:openapi`, CI           | Automatique         |
| Contrat à jour et complet                                            | `tests/openapi.test.ts`              | Automatique         |
| Réponses conformes au contrat (9 opérations, succès et erreurs)      | `tests/contract.test.ts`             | Automatique         |
| Politiques CSP, nonce, hash de la page Swagger                       | `tests/security/csp.test.ts`         | Automatique         |
| Proxy : nonce par requête, politique par type de réponse, session    | `tests/security/proxy.test.ts`       | Automatique         |
| Matrice : chaque route, page et Server Action a sa ligne, avec les trois rôles ; accès et scope identiques au contrat | `tests/security/matrice.test.ts` | Automatique |
| Contrat : scope de chaque opération, 401 et 403 décrits sur chaque opération protégée | `tests/openapi.test.ts` | Automatique |
| Jeton : algorithme `ES256` imposé, signature, `iss`, `aud`, `exp`, `iat`, durée de vie d'une heure au plus, `sub`, `role`, `session_id` ; clés indisponibles → 503 ; cookie vérifié comme le jeton Bearer | `tests/security/jwt.test.ts`, `tests/services/session.test.ts`, `tests/security/proxy.test.ts` | Automatique |
| Mot de passe : 8 caractères au moins, 72 octets au plus (accents et émojis comptés en octets), refusé avant d'appeler Supabase | `tests/validation.test.ts`, `tests/actions/auth.test.ts`, `tests/api.test.ts` | Automatique |
| Réglages de mot de passe du projet Supabase (mots de passe fuités, longueur, caractères) | Tableau de bord Supabase | **À vérifier** |
| *Access token expiry* du projet Supabase : 3 600 secondes au plus, sinon tous les jetons sont refusés | Production, « Exporter mes données » : `GET /api/v1/sky` vérifie la durée du jeton de la session (`lib/supabase/jwt.ts`) | Déduit de l'export déclaré réussi par le propriétaire le 2026-12-29 ; valeur exacte **à relever** |
| Fermeture de session : 204, jeton de rafraîchissement refusé ensuite, session d'un autre impossible à viser, Supabase injoignable → 503 | `tests/security/logout.test.ts`, `tests/security/access.test.ts`, `tests/security/http-requests.test.ts` | Automatique |
| Après `POST /auth/logout` en production, le jeton de rafraîchissement est refusé (`invalid_grant`) | [`http/3-objet-d-un-autre.http`](../http/3-objet-d-un-autre.http) (3.28 à 3.30) | **À exécuter** |
| Refus sans compte en production : sans jeton, en-tête mal formé, jeton `HS256`, jeton d'une clé inconnue → 401 ; JWT non signé → 403 de Vercel avant l'API ; la JWKS du projet est joignable depuis Vercel | Production, [`http/1-sans-jeton.http`](../http/1-sans-jeton.http) (1.1 à 1.6, 1.10 à 1.12) | Constaté le 2026-12-11 ([résultats](../http/README.md#résultats)) |
| Un vrai jeton du projet est accepté : l'`iss` émis par Supabase correspond à l'URL configurée | Production : se connecter sur le site (son ciel s'affiche, pas la démonstration), puis [`http/1-sans-jeton.http`](../http/1-sans-jeton.http) 1.7 à 1.9 | Jeton du cookie : accepté, d'après la connexion et l'export déclarés réussis par le propriétaire le 2026-12-29 ; en-tête `Authorization: Bearer` : **À exécuter** |
| Chaque opération protégée du contrat : 401 sans jeton, 403 en écriture avec `sky:read`, objet d'un autre refusé et intact | `tests/security/access.test.ts` | Automatique |
| Propriété vérifiée par le serveur même sans row level security ; chaque requête filtre sur `user_id` | `tests/security/ownership.test.ts` | Automatique |
| Scopes : 403 `insufficient_scope` avant toute lecture, émission, renouvellement, enregistrement unique, refus par la base simulée | `tests/api.test.ts`, `tests/services/session.test.ts`, `tests/security/scopes.test.ts`, `tests/actions/run.test.ts` | Automatique |
| Migration `0004_token_scopes.sql` exécutée | Projet Supabase : `delete_account()` appelle `session_has_scope()`, que crée cette migration | Déduit de la suppression d'un compte déclarée réussie par le propriétaire le 2026-12-29 |
| Un jeton `sky:read` refusé en écriture par l'API, puis par Supabase appelé directement | Production, [`http/2-mauvais-role.http`](../http/2-mauvais-role.http) (2.3 et 2.10) | **À exécuter** |
| Refus à la main en production : sans jeton, mauvais rôle ou scope, objet d'un autre (deux comptes de test) | [`http/`](../http/README.md), VS Code et REST Client | **À exécuter** |
| Les requêtes enregistrées dans `http/` obtiennent le résultat qu'elles annoncent ; le fichier 3 vise chaque opération protégée | `tests/security/http-requests.test.ts` | Automatique |
| Suppression d'un compte : mot de passe vérifié, seul le compte du jeton supprimé, jeton `sky:read` refusé, migration absente → message et rien de supprimé, cookies effacés, événements sans email ni mot de passe | `tests/services/account.test.ts`, `tests/actions/account.test.ts` (base simulée) | Automatique |
| Fonction `delete_account()` : anonyme et jeton `sky:read` refusés, lignes du compte effacées dans les 8 tables, compte voisin intact | Les 5 migrations jouées sur un PostgreSQL local (PGlite) avec une copie réduite du schéma `auth` | Constaté le 2026-12-26 ; ce n'est pas le Supabase du projet |
| Migration `0005_delete_account.sql` exécutée ; un compte de test supprimé depuis `/compte`, absent ensuite de *Authentication → Users* et des tables | Projet Supabase, REC-26 du [cahier de recettes](cahier-de-recettes.md#43-comptes) | Suppression déclarée par le propriétaire, le 29 décembre 2026 après 17 h 18 ; absence dans les tables **à vérifier** |
| Export : même contenu que `GET /api/v1/sky`, fichier incomplet signalé | `tests/export.test.ts`, `tests/components/Account.test.tsx` | Automatique |
| Option *Secure password change* de Supabase Auth | Tableau de bord Supabase | **À vérifier** |
| Journal : format, niveaux, absence de secrets, injection             | `tests/security/log.test.ts`, `tests/api.test.ts`, `tests/actions/auth.test.ts` | Automatique |
| Point de rapport CSP : deux formats, limites                         | `tests/security/csp-report.test.ts`  | Automatique         |
| Pages et Swagger sans violation dans Chromium ; script inline et image tierce bloqués | `e2e/securite.spec.ts` (build de production) | Automatique (job `e2e`) |
| Rapports de violation envoyés par un vrai navigateur jusqu'au journal Vercel | Production : provoquer une violation, lire *Logs* dans l'heure | **À exécuter** |
| Événements `auth.*` et `api.*` visibles dans les journaux Vercel avec un vrai compte | Production : se connecter, lire *Logs* dans l'heure (les previews n'ont pas de Supabase) | **À exécuter** |
| Temps de réponse des pages depuis le passage au rendu à la requête   | Preview Vercel, avant / après        | **À exécuter**      |

Le navigateur intégré utilisé pendant le développement a bien bloqué les violations provoquées,
mais n'a livré aucun rapport par la Reporting API en 70 secondes : la livraison des rapports par
un navigateur reste à constater en production. Le point de rapport lui-même a été vérifié en lui
envoyant un rapport : la ligne `csp.violation` est apparue dans le journal du serveur, sans la
query string.
