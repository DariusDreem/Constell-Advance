# Analyse OWASP Top 10 (2025)

Ce document passe Constellation au crible de l'[OWASP Top 10:2025](https://top10.owasp.org/2025/),
risque par risque : le risque s'applique-t-il, quelles protections sont en place, où elles sont
dans le code, quel test les vérifie, et ce qui reste à faire. Le détail des mécanismes (JWT,
OAuth 2.0, matrice des droits, CSP, journal) est dans [securite-api.md](securite-api.md) ; ce
document s'y réfère au lieu de le répéter.

- **Périmètre** : le site Next.js (pages, Server Actions, `proxy.ts`), l'API REST `/api/v1`, la
  base et l'authentification Supabase (migrations de `supabase/migrations`), la CI GitHub et
  l'hébergement Vercel.
- **Version analysée** : branche `main` au commit `2e9db75`, le 10 décembre 2026.
- **Méthode** : lecture du code, tests automatiques (Vitest, Playwright), `npm audit`, lecture
  du code de `@supabase/ssr` pour les cookies. Rien n'a été testé contre un vrai projet Supabase
  ni contre la production.
- **Légende** : **Couvert** (protection en place et testée), **Partiel** (protection en place,
  mais un point reste ouvert), **À exécuter** (vérification manuelle à faire, résultat non
  constaté), **Recommandation** (amélioration proposée, non faite dans ce lot).

## Sommaire

- [Correspondance avec l'édition 2021](#correspondance-avec-lédition-2021)
- [Synthèse](#synthèse)
- [A01 Contrôle d'accès défaillant](#a01--contrôle-daccès-défaillant-broken-access-control)
- [A02 Mauvaise configuration de sécurité](#a02--mauvaise-configuration-de-sécurité-security-misconfiguration)
- [A03 Chaîne d'approvisionnement logicielle](#a03--défaillances-de-la-chaîne-dapprovisionnement-logicielle-software-supply-chain-failures)
- [A04 Défaillances cryptographiques](#a04--défaillances-cryptographiques-cryptographic-failures)
- [A05 Injection](#a05--injection)
- [A06 Conception non sécurisée](#a06--conception-non-sécurisée-insecure-design)
- [A07 Défaillances d'authentification](#a07--défaillances-dauthentification-authentication-failures)
- [A08 Intégrité des logiciels et des données](#a08--défaillances-dintégrité-des-logiciels-et-des-données-software-or-data-integrity-failures)
- [A09 Journalisation et alertes](#a09--défaillances-de-journalisation-et-dalerte-security-logging-and-alerting-failures)
- [A10 Conditions exceptionnelles](#a10--mauvaise-gestion-des-conditions-exceptionnelles-mishandling-of-exceptional-conditions)
- [Corrections proposées pour le lot 9](#corrections-proposées-pour-le-lot-9)

## Correspondance avec l'édition 2021

| 2025 | Ce qui change par rapport à 2021 |
| ---- | -------------------------------- |
| A01 Broken Access Control | Absorbe la falsification de requête côté serveur (SSRF, A10:2021). |
| A02 Security Misconfiguration | Monte de la 5ᵉ à la 2ᵉ place. |
| A03 Software Supply Chain Failures | Élargit « Vulnerable and Outdated Components » (A06:2021) à toute la chaîne : dépendances, CI, build, distribution. |
| A04 Cryptographic Failures | Descend de la 2ᵉ à la 4ᵉ place. |
| A05 Injection | Inclut toujours le XSS. |
| A06 Insecure Design | Inchangé sur le fond. |
| A07 Authentication Failures | Nouveau nom de « Identification and Authentication Failures ». |
| A08 Software or Data Integrity Failures | Inchangé sur le fond. |
| A09 Security Logging and Alerting Failures | « Monitoring » devient « Alerting » : journaliser ne suffit pas, il faut être prévenu. |
| A10 Mishandling of Exceptional Conditions | Nouveau : erreurs mal gérées, états incohérents, systèmes qui « échouent ouverts ». |

## Synthèse

| Risque | S'applique | Couverture | Ce qui reste |
| ------ | ---------- | ---------- | ------------ |
| A01 Contrôle d'accès | Oui | Couvert | Pas de limitation de débit propre à l'API ; isolement de deux vrais comptes en production **À exécuter** (E2E-C08) |
| A02 Mauvaise configuration | Oui | Partiel | HSTS envoyé par Vercel (constaté en production) ; réglages du projet Supabase : **À exécuter** |
| A03 Chaîne d'approvisionnement | Oui | Partiel | Actions GitHub épinglées par étiquette et non par SHA ; pas de SBOM ni de `npm audit` en CI |
| A04 Cryptographie | Oui | Partiel | Jeton réel du projet accepté en production par le cookie ; par l'en-tête `Authorization` **À exécuter** |
| A05 Injection | Oui | Couvert | — |
| A06 Conception non sécurisée | Oui | Partiel | Pas de quota de ressources par compte ; pas de modèle de menaces écrit |
| A07 Authentification | Oui | Partiel | Pas de MFA ; politique de mot de passe Supabase **À exécuter** |
| A08 Intégrité | Oui | Couvert | Épinglage des actions par SHA (voir A03) |
| A09 Journalisation et alertes | Oui | Partiel | Aucune alerte configurée ; journaux gardés 1 heure ; déconnexions du site non journalisées |
| A10 Conditions exceptionnelles | Oui | Partiel | Erreurs 500 absentes du journal de sécurité ; la page 404 par défaut est remplacée (lot 9) |

Aucun risque n'est sans objet : Constellation est une application multi-utilisateur exposée sur
internet, avec une API, une base de données et une chaîne de build. Seule la partie SSRF de A01
est sans objet (voir plus bas).

---

## A01 : Contrôle d'accès défaillant (Broken Access Control)

**S'applique : oui.** Chaque utilisateur a son propre ciel (domaines, centres, paliers) et l'API
expose toutes les opérations d'écriture. Un défaut ici livrerait les données d'un compte à un
autre.

**Protections en place**

| Protection | Où |
| ---------- | -- |
| Refus par défaut : sans session ni jeton, l'API répond 401 avant de lire quoi que ce soit | `lib/api/handler.ts` (`authed`) |
| Chaque ligne appartient à un compte ; la base n'en montre et n'en modifie pas d'autre (row level security `auth.uid() = user_id` sur les 5 tables) | `supabase/migrations/0001_init.sql`, `0002_hubs.sql`, `0003_hub_positions.sql` |
| Clés étrangères composites `(id, user_id)` : un palier ne peut pas pointer vers le domaine ou le prérequis d'un autre compte | mêmes migrations |
| Politiques réservées au rôle `authenticated` : sans session (rôle `anon`), aucune ligne n'est lisible ni modifiable, même si les privilèges par défaut de Supabase lui ouvrent les tables | mêmes migrations (`for all to authenticated`) |
| L'objet d'un autre compte répond **404**, comme un objet inexistant : pas d'énumération | `lib/services/*`, matrice de [securite-api.md §6](securite-api.md#6-rôles-et-droits) |
| Propriété vérifiée deux fois : chaque requête du serveur filtre sur `user_id`, en plus de la row level security ; une écriture groupée qui cite l'objet d'un autre est refusée en entier (404) | `lib/services/rows.ts`, `lib/data.ts` |
| L'identifiant de l'URL fait foi, quel que soit le corps envoyé | `app/api/v1/stars/[id]/route.ts` |
| Scopes `sky:read` et `sky:write` : un jeton limité à la lecture reçoit **403** `insufficient_scope` sur chaque écriture, et la base refuse aussi ses écritures quand Supabase est appelé directement ; le jeton ne peut pas élargir son scope | `lib/api/handler.ts`, `lib/actions/run.ts`, `supabase/migrations/0004_token_scopes.sql`, [securite-api.md §6](securite-api.md#scopes) |
| Écritures par cookie venues d'un autre site refusées (contrôle de `Origin`) ; Server Actions protégées par Next.js ; cookies `SameSite=Lax` | `lib/api/handler.ts`, [securite-api.md §7](securite-api.md#7-requêtes-venues-dun-autre-site-csrf) |
| Aucun en-tête CORS : un autre site ne peut pas lire les réponses de l'API depuis un navigateur | absence volontaire (vérifiée dans `next.config.ts`, `proxy.ts`, `app/api`) |
| Pages de connexion et d'inscription inaccessibles une fois connecté | `proxy.ts` |
| SSRF sans objet : le serveur n'appelle aucune URL fournie par l'utilisateur, seulement l'URL Supabase de la configuration | `lib/supabase/server.ts` |

**Tests** : `tests/api.test.ts` (« answers 401… », « refuses a write sent with the cookie from
another site », « answers 404 for a star that does not exist », « updates the star named in the
path, whatever the body says »), `tests/contract.test.ts`, `tests/services/*.test.ts` (règles de
propriété dans les services), `tests/security/access.test.ts` (chaque opération protégée : sans
jeton, avec un scope insuffisant, sur l'objet d'un autre), `tests/security/ownership.test.ts`
(propriété tenue même sans row level security), `tests/security/proxy.test.ts`.

**Ce qui reste**

- **À exécuter** : isolement de deux vrais comptes en production (cas E2E-C08 de
  [tests-de-bout-en-bout.md](tests-de-bout-en-bout.md), réussi sur le Supabase local le
  29 décembre 2026, et requêtes enregistrées dans
  [`http/3-objet-d-un-autre.http`](../http/3-objet-d-un-autre.http)) ; les tests simulent
  Supabase, ils ne prouvent pas que les politiques SQL sont actives sur le projet réel.
- **Recommandation** : l'OWASP conseille de limiter le débit des appels à l'API. Seuls les
  points d'authentification sont limités, par Supabase (l'événement `auth.token.rate_limited`
  est journalisé). Les routes `/api/v1/*` ne le sont pas (voir A06).
- **Limite connue** : à la déconnexion, `signOut()` révoque les jetons de rafraîchissement de
  toutes les sessions (portée `global` par défaut), mais un JWT d'accès déjà émis reste valable
  jusqu'à son expiration. Le serveur refuse tout JWT émis pour plus d'une heure
  (`lib/supabase/jwt.ts`), quel que soit le réglage du projet Supabase. Ce réglage ne dépasse pas
  une heure : au-dessus, tous les jetons seraient refusés, or la connexion et l'export ont réussi
  en production le 29 décembre 2026, d'après le propriétaire. Un client de l'API ferme sa session
  par `POST /api/v1/auth/logout` (portée `local`).

## A02 : Mauvaise configuration de sécurité (Security Misconfiguration)

**S'applique : oui.** En-têtes HTTP, politique de contenu, messages d'erreur, variables
d'environnement et réglages des services hébergés.

**Protections en place**

| Protection | Où |
| ---------- | -- |
| Content-Security-Policy à nonce sur chaque page, politique fermée (`default-src 'none'`) sur les réponses JSON, politique par hash pour Swagger | `lib/security/csp.ts`, `proxy.ts`, [securite-api.md §8](securite-api.md#8-content-security-policy-et-en-têtes-de-sécurité) |
| `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (caméra, micro, géolocalisation coupés) | `next.config.ts` |
| En-tête `X-Powered-By` retiré | `next.config.ts` (`poweredByHeader: false`) |
| Erreur inattendue → 500 au format problem+json, sans pile ni message interne | `lib/api/handler.ts` (`handle`) |
| Secrets hors du dépôt : `.env*` ignorés (sauf `.env.example`) ; le site n'utilise que la clé publiable de Supabase, jamais `service_role` | `.gitignore`, `lib/supabase/*.ts` |
| Sans Supabase configuré, le site passe en démonstration et l'API répond 503 : rien n'est ouvert par défaut | `lib/supabase/server.ts`, `lib/api/http.ts` |
| Point de rapport CSP qui borne la taille et le type des rapports | `app/api/csp-report/route.ts` |

**Tests** : `tests/security/csp.test.ts`, `tests/security/proxy.test.ts`,
`tests/security/csp-report.test.ts`, `tests/api.test.ts` (« hides an unexpected error behind a
500 problem »), `e2e/securite.spec.ts` (pages et Swagger sans violation, script inline et image
tierce bloqués).

**Ce qui reste**

- **Constaté** le 16 décembre 2026 en production (`curl -I https://constell-advance.vercel.app/`) :
  `Strict-Transport-Security` n'est pas envoyé par l'application, mais Vercel l'ajoute
  (`max-age=63072000; includeSubDomains; preload`). Hors de Vercel, il faudra l'ajouter dans
  `next.config.ts` ([deploiement.md §9](deploiement.md#9-héberger-ailleurs-que-sur-vercel)).
- **À exécuter** : relire les réglages du projet Supabase, que le dépôt ne contient pas :
  confirmation de l'email obligatoire, longueur minimale du mot de passe, liste des URL de
  redirection autorisées (utilisée par `signUp` et `/auth/callback`), durée de vie des JWT.
- La documentation Swagger et le contrat (`/api/docs`, `/api/v1/openapi.json`) sont publics :
  c'est voulu, ils ne contiennent aucun secret.

## A03 : Défaillances de la chaîne d'approvisionnement logicielle (Software Supply Chain Failures)

**S'applique : oui.** Le site dépend de 35 paquets directs (12 de production, 23 de
développement) et de leurs dépendances, de fichiers servis par un CDN pour Swagger, d'actions
GitHub et du build Vercel.

**Protections en place**

| Protection | Où |
| ---------- | -- |
| Versions figées par `package-lock.json` ; installation reproductible par `npm ci` en CI | `package-lock.json`, `.github/workflows/ci.yml` |
| Dependabot chaque lundi pour npm (mises à jour mineures et correctifs groupés) et pour les actions GitHub | `.github/dependabot.yml` |
| Analyse CodeQL de chaque pull request (JavaScript/TypeScript et workflows) | configuration par défaut du dépôt GitHub |
| `npm audit` et `npm audit --omit=dev` : **0 vulnérabilité** le 10 décembre 2026 et le 1er janvier 2027 (voir aussi les limites de ce contrôle, plus bas) | constat local, voir ci-dessous |
| `swagger-ui-dist` chargé depuis jsDelivr en version figée (5.36.0) avec Subresource Integrity | `app/api/docs/route.ts` |
| Télémétrie de Redocly coupée en CI | `redocly.yaml` |
| `main` protégée par un ensemble de règles du dépôt : pull request obligatoire, suppression et réécriture d'historique (*force push*) interdites, contrôles « Lint, types et tests » et « Vercel » obligatoires, alertes CodeQL de sévérité élevée ou plus bloquantes | réglages GitHub, voir ci-dessous |

**Tests** : la CI (lint, types, tests, contrat OpenAPI) bloque toute pull request, puisque ce
contrôle est obligatoire pour fusionner dans `main` ;
`tests/security/csp.test.ts` vérifie les attributs `integrity` de la page Swagger.

**Ce qui reste**

- **Recommandation** : les actions de `ci.yml` sont épinglées par étiquette (`actions/checkout@v7`)
  et non par SHA de commit. Une étiquette peut être déplacée ; un SHA ne le peut pas. Dependabot
  sait tenir à jour des SHA.
- **Recommandation** : produire une nomenclature logicielle (SBOM) à chaque build, par exemple
  `npm sbom --sbom-format cyclonedx`, conservée en artefact de CI.
- **Recommandation** : ajouter `npm audit --omit=dev --audit-level=high` à la CI, pour qu'une
  faille connue bloque la pull request sans attendre Dependabot.
- **Constaté** le 11 décembre 2026 par l'API publique de GitHub (`/repos/…/rules/branches/main`) :
  les règles de `main` sont celles du tableau, plus des fils de discussion résolus avant fusion
  et une couverture de 40 % au moins, sans baisse de plus de 2 points. Aucune approbation n'est
  exigée (0 relecture), ce qui convient à un projet mené seul. Le job `e2e` n'est pas un contrôle
  obligatoire, choix fait quand il a été créé.
- **Constaté** le 1er janvier 2027 avec un accès administrateur : aucun compte ne peut contourner
  ces règles, propriétaire compris (`bypass_actors` vide, `current_user_can_bypass: never`), et les
  alertes Dependabot sont actives (aucune ouverte, après la mise à jour de minimatch, PR #40).
- **Constaté** le 1er janvier 2027 : Next.js 16.5.0, alors en production, était touché par 8 failles
  publiées le 15 décembre 2026 et corrigées en 16.5.2, dont 5 élevées
  ([notes de la version](https://github.com/vercel/next.js/releases/tag/v16.5.2)). Ni les alertes
  Dependabot ni `npm audit` ne les signalaient : ces avis n'étaient pas dans la base de GitHub. Leur
  exploitation sur ce site n'a pas été étudiée. Le site est passé en 16.5.3 le jour même (PR #32).
  Leçon : lire aussi les notes de version de Next.js
  ([mise-a-jour.md §3](mise-a-jour.md#3-mettre-à-jour-nextjs)).

## A04 : Défaillances cryptographiques (Cryptographic Failures)

**S'applique : oui**, pour le transport, les mots de passe, les jetons et le nonce de la CSP.

**Protections en place**

| Protection | Où |
| ---------- | -- |
| HTTPS de bout en bout (Vercel, Supabase) | hébergement |
| Mots de passe jamais stockés ni journalisés par le site : Supabase Auth les hache avec bcrypt (coût 10, sel aléatoire) ; Argon2id écarté, car il demanderait la clé `service_role` dans le serveur | `lib/actions/auth.ts`, `lib/security/log.ts`, [securite-api.md §2](securite-api.md#mots-de-passe) |
| JWT signés par Supabase avec une clé ECC P-256 et vérifiés à chaque requête : algorithme `ES256` imposé, signature (JWKS du projet), `iss`, `aud`, `exp` | `lib/supabase/jwt.ts`, [securite-api.md §2](securite-api.md#2-jetons-et-jwt) |
| Cookies de session envoyés en HTTPS seulement (`Secure`) en production | `lib/supabase/cookies.ts` |
| Nonce de 128 bits tiré par `crypto.getRandomValues`, nouveau à chaque requête | `lib/security/csp.ts` |
| Journal sans mot de passe, jeton, email ni query string | `lib/security/log.ts` |

**Tests** : `tests/security/csp.test.ts` (nonce de 16 octets, différent à chaque appel),
`tests/security/jwt.test.ts` (jetons signés avec un autre algorithme, une autre clé, un autre
`iss` ou `aud`, expirés : tous refusés), `tests/security/session-cookies.test.ts` (`Secure` en
production, absent en développement), `tests/security/log.test.ts`, `tests/api.test.ts`
(« logs the tokens issued, with the user but without the secrets »).

**Ce qui reste**

- **Corrigé le 2026-12-25** (P-01, voir aussi A07) : les cookies de session posés par
  `@supabase/ssr` n'avaient pas d'attribut `Secure` explicite (le paquet ne pose que `path`,
  `sameSite: lax`, `httpOnly: false` et `maxAge` de 400 jours). Ils sont en `secure: true` en
  production, via `cookieOptions` de `createServerClient`. En développement, `secure` reste à
  `false` : certains navigateurs refusent un tel cookie sur `http://localhost`.
- **Relevé le 2026-12-11** : le projet signe ses JWT avec une clé asymétrique ECC P-256 ; le
  serveur n'accepte donc que `ES256` et vérifie localement avec la clé publique.
- **Constaté le 2026-12-11 en production** : un jeton `HS256` ou d'une clé inconnue est refusé
  (401), et le serveur lit bien les clés publiques du projet depuis Vercel. Un JWT non signé est
  refusé par Vercel avant l'API (403).
- **Constaté en production**, d'après le propriétaire, le 29 décembre 2026 : un vrai jeton du projet
  est accepté, puisque la connexion et l'export ont réussi (l'`iss` émis par Supabase est donc l'URL
  configurée suivie de `/auth/v1`). L'essai avec l'en-tête `Authorization: Bearer` reste
  **À exécuter** (REC-40).

## A05 : Injection

**S'applique : oui** : SQL, XSS (inclus dans A05 depuis 2021) et injection dans les journaux.

**Protections en place**

| Protection | Où |
| ---------- | -- |
| Aucune requête SQL écrite à la main : le client Supabase (PostgREST) passe les valeurs en paramètres | `lib/services/*` |
| Chaque entrée validée par un schéma Zod : types, longueurs (nom 40, titre 80, description 2 000, unité 12), listes bornées (20 prérequis, 100 et 200 éléments), coordonnées à ± 1 000 000 | `lib/validation.ts` |
| Corps JSON limité à 64 ko, `Content-Type` JSON exigé | `lib/api/http.ts` |
| React échappe tout texte affiché ; ni `dangerouslySetInnerHTML`, ni `innerHTML`, ni `eval` dans le code | recherche dans `app`, `components`, `lib` |
| Seconde barrière contre le XSS : CSP à nonce avec `'strict-dynamic'`, sans `'unsafe-inline'` pour les scripts ; Zod en mode `jitless` pour se passer de `new Function` | `lib/security/csp.ts`, `lib/validation.ts` |
| Journal en une ligne JSON par événement, valeurs coupées à 200 caractères : un retour à la ligne ne peut pas forger une fausse ligne | `lib/security/log.ts` |

**Tests** : `tests/validation.test.ts`, `tests/api.test.ts` (« returns the fields refused by
validation », « refuses broken JSON… », « refuses bodies larger than the limit »),
`tests/security/log.test.ts` (« garde une seule ligne quand une valeur contient des retours à la
ligne »), `e2e/securite.spec.ts` (gestionnaire inline bloqué), CodeQL.

**Ce qui reste** : rien d'identifié.

## A06 : Conception non sécurisée (Insecure Design)

**S'applique : oui.** Il s'agit des choix de conception, pas de leur mise en œuvre.

**Protections en place**

- La propriété des données est portée par la base (row level security), pas seulement par le
  code : une erreur dans un service ne suffit pas à exposer un autre compte.
- Les règles métier (prérequis du même compte, pas de cycle, statut calculé) sont appliquées
  côté serveur, dans `lib/services`, quel que soit le client (site, API, autre outil).
- Les identifiants et dates de création sont fabriqués par le serveur, jamais acceptés du
  client.
- Le mode démonstration n'enregistre rien et ne parle pas à la base.
- L'API est versionnée (`/api/v1`) et décrite par un contrat vérifié en CI.

**Tests** : `tests/services/*.test.ts` (cycles, prérequis d'un autre domaine, statuts),
`tests/api.test.ts` (« creates a star: 201, Location, server-made id and date », « turns a
refused business rule into a 409 »).

**Ce qui reste**

- **Recommandation** : aucun quota par compte. Un utilisateur connecté peut créer autant de
  domaines, centres et paliers qu'il veut, et appeler l'API sans limite de débit. Fixer un
  plafond (par exemple 500 paliers par compte, vérifié par une contrainte SQL ou dans les
  services) et une limite de débit sur `/api/v1` (Vercel Firewall ou middleware).
- **Recommandation** : écrire un modèle de menaces court (acteurs, actifs, flux, STRIDE) pour
  garder la trace des choix faits dans ce document et dans [securite-api.md](securite-api.md).

## A07 : Défaillances d'authentification (Authentication Failures)

**S'applique : oui** : inscription, connexion, jetons de l'API et sessions par cookie.

**Protections en place**

| Protection | Où |
| ---------- | -- |
| Authentification déléguée à Supabase Auth (hachage, confirmation de l'email, flux PKCE au retour du lien) | `lib/actions/auth.ts`, `app/auth/callback/route.ts`, [securite-api.md §3](securite-api.md#3-oauth-20) |
| Mot de passe de 8 caractères au moins et 72 octets au plus en UTF-8 (limite de bcrypt), vérifié côté serveur à l'inscription, à la connexion et sur `POST /auth/token` | `lib/validation.ts` (`passwordSchema`) |
| Même message pour un email inconnu et un mauvais mot de passe : pas d'énumération des comptes | `lib/actions/auth.ts` |
| Tentatives trop nombreuses limitées par Supabase et journalisées (`auth.token.rate_limited`) | `app/api/v1/auth/token/route.ts` |
| Retour du lien de confirmation sans paramètre de redirection : pas de redirection ouverte | `app/auth/callback/route.ts` |
| JWT vérifié à chaque requête, session rafraîchie par le proxy | `proxy.ts`, `lib/supabase/server.ts` |
| Cookies de session illisibles par JavaScript (`HttpOnly`) : un XSS ne peut pas voler le jeton de rafraîchissement | `lib/supabase/cookies.ts`, utilisé par `lib/supabase/server.ts` et `proxy.ts` |
| Échecs et succès de connexion, inscriptions refusées journalisés, sans email | `lib/security/log.ts` |
| Inscription avec une adresse déjà prise : même réponse que pour une adresse nouvelle, pas d'énumération des comptes | `lib/actions/auth.ts` |

**Tests** : `tests/actions/auth.test.ts`, `tests/security/session-cookies.test.ts` (attributs
`Set-Cookie` à la connexion, à l'inscription, au rafraîchissement et à la déconnexion),
`tests/api.test.ts` (« token endpoint », « logs the attempts refused for being too many »),
`tests/validation.test.ts`, `e2e/parcours.spec.ts` (consigne du mot de passe).

**Ce qui reste**

- **Corrigé le 2026-12-25** (P-01 du [plan de correction](plan-de-correction.md#4-corrections-planifiées)) :
  les cookies de session étaient lisibles par JavaScript
  (`httpOnly: false`, réglage par défaut de `@supabase/ssr`, prévu pour le client navigateur).
  Le site n'utilise jamais de client Supabase dans le navigateur : toutes les lectures passent
  par le serveur. Les cookies sont donc en `httpOnly: true` (et `secure: true` en production) :
  un XSS ne peut plus voler le jeton de rafraîchissement. La CSP rendait ce vol déjà difficile,
  mais les deux barrières sont indépendantes.
- **Déclaré par le propriétaire le 2026-12-29 à 12 h 10** : connexion puis déconnexion faites à la
  main en production, avec ces cookies en ligne (REC-21 du
  [cahier de recettes](cahier-de-recettes.md)).
- **Recommandation** : pas d'authentification multifacteur. Supabase propose TOTP ; à envisager
  si des données plus sensibles sont stockées un jour.
- **À exécuter** : relever dans Supabase la politique de mot de passe (longueur, caractères
  exigés, protection contre les mots de passe divulgués) et les limites de tentatives de
  connexion.
- La durée de vie du JWT après déconnexion est traitée en A01.

## A08 : Défaillances d'intégrité des logiciels et des données (Software or Data Integrity Failures)

**S'applique : oui** : fichiers tiers chargés par la page Swagger, build et déploiement, données
reçues du client.

**Protections en place**

- Subresource Integrity (`sha384`) sur les fichiers de Swagger UI chargés depuis le CDN, et hash
  du script inline dans la politique de la page : un fichier modifié n'est pas exécuté
  (`app/api/docs/route.ts`).
- Empreintes `integrity` de chaque paquet dans `package-lock.json`, vérifiées par `npm ci`.
- Aucune désérialisation d'objets : les corps sont du JSON lu par `JSON.parse` puis validé par Zod.
- Build et déploiement depuis le dépôt Git (Vercel) ; rien n'arrive dans `main` sans pull request
  ni sans CI verte (règles de `main`, voir A03).
- Les identifiants des Server Actions sont générés par Next.js à chaque build, non devinables.

**Tests** : `tests/security/csp.test.ts` (hash et `integrity` de la page Swagger),
`e2e/securite.spec.ts` (« la documentation Swagger fonctionne sous sa propre politique »).

**Ce qui reste** : épinglage des actions GitHub par SHA, traité en A03.

## A09 : Défaillances de journalisation et d'alerte (Security Logging and Alerting Failures)

**S'applique : oui.**

**Protections en place**

- Journal des événements de sécurité en JSON, une ligne par événement, `"type":"security"` :
  connexions réussies et refusées, inscriptions refusées, jetons émis, refusés ou limités, requêtes sans session,
  écritures venues d'un autre site, comptes supprimés, violations de la CSP (`lib/security/log.ts`, détail dans
  [securite-api.md §9](securite-api.md#9-journal-des-événements-de-sécurité)).
- Format exploitable par un outil (JSON), valeurs encodées et coupées, sans secret.
- Refus en niveau `warn`, succès en `info` : un filtre sur le niveau isole les incidents.

**Tests** : `tests/security/log.test.ts`, `tests/security/csp-report.test.ts`, `tests/api.test.ts`
(bloc « security log »), `tests/actions/auth.test.ts`.

**Ce qui reste**

- **Recommandation** : aucune alerte. Les lignes arrivent dans les journaux Vercel, mais
  personne n'est prévenu d'une rafale de `auth.login.refused` ou de `csp.violation`. Brancher un
  *log drain* Vercel vers un outil d'alerte, ou une alerte Vercel sur le volume de `warn`.
- **Recommandation** : allonger la durée de conservation. L'offre gratuite de Vercel garde les
  journaux 1 heure ; la CNIL recommande de six mois à un an pour des journaux de sécurité.
- **Recommandation** : la fermeture de session par l'API (`POST /api/v1/auth/logout`) écrit
  l'événement `auth.logout` ; la déconnexion du site (`signOut()`) ne l'écrit pas encore.
- **À exécuter** : constater les événements `auth.*` et `csp.violation` dans les journaux de la
  production, dans l'heure qui suit (déjà listé dans [securite-api.md §10](securite-api.md#10-vérifications)).

## A10 : Mauvaise gestion des conditions exceptionnelles (Mishandling of Exceptional Conditions)

**S'applique : oui.** Base indisponible, corps invalides, erreurs inattendues, perte de réseau
pendant une écriture.

**Protections en place**

| Situation | Comportement | Où |
| --------- | ------------ | -- |
| Exception inattendue dans une route de l'API | 500 problem+json générique ; les signaux internes de Next.js (redirection, rendu dynamique) sont relancés | `lib/api/handler.ts` (`handle`, `unstable_rethrow`) |
| Erreur de la base (contrainte, ligne absente) | Traduite en 400, 404 ou 409 sans message SQL | `lib/services/result.ts` |
| Corps illisible, trop gros, de mauvais type | 400, 413, 415, avant toute lecture des données | `lib/api/http.ts` |
| Supabase non configuré | API en 503, site en démonstration : l'échec est **fermé** | `lib/supabase/server.ts`, `lib/api/http.ts` |
| Écriture qui échoue côté navigateur | Le ciel revient à son état d'avant et un message l'annonce | `components/Workspace.tsx` |
| Jeton illisible ou expiré | 401, jamais un accès partiel | `lib/supabase/server.ts` |

**Tests** : `tests/api.test.ts` (« hides an unexpected error behind a 500 problem », « refuses
bodies larger than the limit »), `tests/services/result.test.ts`, `tests/components/Workspace.test.tsx`,
cas E2E-C09 (perte de réseau, **À exécuter**).

**Ce qui reste**

- **Défaut constaté, corrigé au lot 9** (anomalie A-15 du
  [plan de correction](plan-de-correction.md#3-registre-des-anomalies)) : pas de `app/error.tsx`
  ni de `app/not-found.tsx`. Une adresse inconnue
  affiche la page 404 par défaut de Next.js, en anglais, et la console y signale une violation de
  la CSP : un style inline de cette page, sans nonce, est bloqué. Chaque 404 risque donc de
  produire un faux rapport `csp.violation`, qui noie les vrais. La page ne divulgue rien, mais
  elle n'est pas accessible non plus (défaut D5 de [grille-rgaa.md](grille-rgaa.md#défauts-relevés)).
  Correction : `app/not-found.tsx` et `app/error.tsx` propres au site, en français. La page
  d'erreur montre la référence de l'erreur (`digest`), jamais son message. `e2e/securite.spec.ts`
  vérifie que la page 404 s'affiche sans violation de la CSP.
- **Recommandation** : les erreurs 500 ne sont écrites que par la sortie d'erreur par défaut ;
  les inclure dans le journal de sécurité (événement `api.error`, sans détail sensible)
  permettrait de les compter et d'alerter (A09).

---

## Corrections proposées pour le lot 9

Ces points ont été relevés au lot 8, qui ne faisait que documenter. Leur suivi est dans le
[plan de correction](plan-de-correction.md).

| Priorité | Correction | Risque | Suivi |
| -------- | ---------- | ------ | ----- |
| Haute | Cookies de session en `httpOnly: true` et `secure: true` (production) via `cookieOptions` | A04, A07 | Corrigée le 2026-12-25 (P-01) ; connexion et déconnexion faites en production, déclaré par le propriétaire le 2026-12-29 (REC-21) |
| Haute | Limite de débit sur `/api/v1` et quota de ressources par compte | A01, A06 | Planifiée (P-02) |
| Moyenne | Alerte sur les événements `warn` du journal (log drain ou alerte Vercel) ; événement `auth.logout` | A09 | Planifiée (P-03) |
| Moyenne | Actions GitHub épinglées par SHA ; `npm audit` en CI ; SBOM en artefact | A03, A08 | Planifiée (P-04) |
| Moyenne | `app/not-found.tsx` et `app/error.tsx` en français, sans violation de la CSP | A10, A02 | Faite au lot 9 (A-15) |
| Basse | Erreurs 500 de l'API au journal de sécurité (événement `api.error`) | A09, A10 | Planifiée (P-05) |

Les vérifications **À exécuter** (production avec un compte, tableau de bord Supabase)
demandent un accès que ce lot n'utilise pas ; elles restent à faire par le propriétaire du projet.
