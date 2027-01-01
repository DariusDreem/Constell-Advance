# Manuel de déploiement

Ce manuel explique comment mettre Constellation en ligne, de zéro ou sur le projet existant :
préparer la base Supabase, régler l'authentification, créer le projet Vercel, déployer, vérifier
et revenir en arrière.

La production tourne sur **Vercel** (https://constell-advance.vercel.app) avec un projet
**Supabase** (comptes et base PostgreSQL). Les réglages de ces deux services ne sont pas dans le
dépôt : ceux du projet réel qui n'ont pas encore été relevés sont marqués **À relever**
([section 8](#8-réglages-à-relever)).

Documents liés : [architecture](architecture.md), [CI/CD](ci-cd.md),
[mise à jour](mise-a-jour.md).

## Sommaire

- [1. Prérequis](#1-prérequis)
- [2. Préparer la base Supabase](#2-préparer-la-base-supabase)
- [3. Régler l'authentification Supabase](#3-régler-lauthentification-supabase)
- [4. Créer le projet Vercel](#4-créer-le-projet-vercel)
- [5. Déployer](#5-déployer)
- [6. Vérifier après un déploiement](#6-vérifier-après-un-déploiement)
- [7. Revenir en arrière](#7-revenir-en-arrière)
- [8. Réglages à relever](#8-réglages-à-relever)
- [9. Héberger ailleurs que sur Vercel](#9-héberger-ailleurs-que-sur-vercel)

## 1. Prérequis

| Besoin | Pourquoi |
| ------ | -------- |
| Node.js 20.9 ou plus récent ; la CI utilise Node 22 | Version minimale de Next.js 16 (`engines` de `next`) |
| Un compte GitHub avec accès au dépôt | Vercel déploie depuis le dépôt |
| Un compte Vercel | Hébergement du site |
| Un compte Supabase | Comptes utilisateurs et base de données |

Le site n'a besoin que de **deux variables d'environnement**, toutes deux publiques
(`.env.example`) :

| Variable | Valeur | Où la trouver |
| -------- | ------ | ------------- |
| `NEXT_PUBLIC_SUPABASE_URL` | URL du projet, `https://<projet>.supabase.co` | Supabase, *Project Settings → API* |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Clé publiable du projet | Supabase, *Project Settings → API* |

`NEXT_PUBLIC_SUPABASE_ANON_KEY` est lue à la place de la clé publiable si celle-ci manque
(`lib/supabase/env.ts`). La clé `service_role` n'est **jamais** utilisée : ne la mettez dans aucune
variable.

Sans ces deux variables, le site démarre en **mode démonstration** : il fonctionne sans rien
enregistrer, et l'API répond 503 ([architecture.md §5](architecture.md#5-mode-démonstration)).

## 2. Préparer la base Supabase

1. Créer un projet sur https://supabase.com.
2. Ouvrir **SQL Editor** et exécuter les migrations **dans l'ordre**, une seule fois chacune :

   | Ordre | Fichier | Sans elle |
   | ----- | ------- | --------- |
   | 1 | [`0001_init.sql`](../supabase/migrations/0001_init.sql) | Rien ne s'enregistre |
   | 2 | [`0002_hubs.sql`](../supabase/migrations/0002_hubs.sql) | Pas de centres ; leur création par l'API répond 503 |
   | 3 | [`0003_hub_positions.sql`](../supabase/migrations/0003_hub_positions.sql) | Les centres ne gardent pas leur place |
   | 4 | [`0004_token_scopes.sql`](../supabase/migrations/0004_token_scopes.sql) | Un jeton limité à la lecture ne peut pas être émis (503) |
   | 5 | [`0005_delete_account.sql`](../supabase/migrations/0005_delete_account.sql) | Un utilisateur ne peut pas supprimer son compte : le bouton l'annonce, rien n'est supprimé |

3. Vérifier dans **Table Editor** que les tables `domains`, `stars`, `star_prerequisites`,
   `hubs`, `sky_settings` et `token_scopes` existent, chacune avec **RLS enabled**.
4. Vérifier dans **SQL Editor** que la fonction de la migration 5 a les droits prévus :

   ```sql
   select prosecdef,
          has_function_privilege('anon', oid, 'execute') as anon,
          has_function_privilege('authenticated', oid, 'execute') as authenticated
   from pg_proc where oid = 'public.delete_account()'::regprocedure;
   ```

   Attendu : `prosecdef` vrai, `anon` faux, `authenticated` vrai.

Chaque migration commence par un commentaire qui dit après laquelle l'exécuter, par exemple
`0004_token_scopes.sql` :

```sql
-- Run this once in the Supabase SQL editor, after 0003_hub_positions.sql.
```

Le dépôt ne tient pas de registre des migrations déjà passées sur un projet : notez la date de
chaque exécution (voir [mise-a-jour.md §4](mise-a-jour.md#4-faire-évoluer-la-base-de-données)).

## 3. Régler l'authentification Supabase

Dans **Authentication** :

| Réglage | Valeur attendue | Pourquoi |
| ------- | --------------- | -------- |
| *URL Configuration → Site URL* | L'adresse de production | Adresse par défaut des emails de Supabase |
| *URL Configuration → Redirect URLs* | `https://<domaine>/auth/callback`, `http://localhost:3000/auth/callback`, et l'adresse des previews si on les relie à un projet Supabase (ce n'est pas le cas aujourd'hui) | L'inscription demande à Supabase de revenir sur `<origine>/auth/callback` (`lib/actions/auth.ts`), qui ouvre la session (`app/auth/callback/route.ts`) |
| Confirmation de l'email | Activée | Le site attend ce cas : « Ton email n'est pas encore confirmé… » |
| *JWT Keys* : clé de signature | Clé asymétrique **ECC (P-256)** en service | Le serveur n'accepte que l'algorithme `ES256` (`lib/supabase/jwt.ts`) |
| *Access token expiry* | **3 600 secondes au plus** | Le serveur refuse un jeton émis pour plus d'une heure (`MAX_TOKEN_LIFETIME`) |
| Longueur minimale du mot de passe | 8 caractères au moins | Même règle que le site et l'API (`passwordSchema`) |

> **Attention** : avec une clé de signature HS256 ou une durée de jeton supérieure à une heure,
> **tous** les jetons sont refusés. Le site se comporte alors comme si personne n'était connecté,
> et l'API répond 401.

Le serveur lit les clés publiques à l'adresse
`https://<projet>.supabase.co/auth/v1/.well-known/jwks.json`. Si elle ne répond pas, l'API
répond 503 plutôt que d'accepter un jeton sans le vérifier.

## 4. Créer le projet Vercel

1. Sur Vercel, **Add New → Project**, puis importer le dépôt GitHub. Vercel reconnaît Next.js et
   utilise `npm run build`.
2. Dans **Settings → Environment Variables**, ajouter les deux variables de la
   [section 1](#1-prérequis) pour **Production** seulement. Une preview reliée à la base de
   production laisserait du code pas encore relu y écrire : sans variable, elle reste en
   démonstration, et les comptes s'essaient sur le [Supabase local](environnement-local.md).
3. Vérifier que la branche de production est `main` (**Settings → Git**).
4. Garder la protection des previews (**Settings → Deployment Protection**) : une preview n'est
   alors ouverte qu'aux membres de l'équipe Vercel.

La **région des fonctions** est dans le dépôt : `vercel.json` les place à Paris (`cdg1`), près de la
base Supabase. L'offre Hobby n'accepte qu'une région. `proxy.ts` ne suit pas ce réglage et
peut s'exécuter dans une autre région.

Les variables `NEXT_PUBLIC_*` sont **figées au moment du build** : Next.js les recopie dans le
code compilé. Après en avoir changé une, il faut **redéployer** (**Deployments → … → Redeploy**)
pour qu'elle soit prise en compte.

## 5. Déployer

Le déploiement suit le dépôt ; personne ne déploie à la main :

```mermaid
flowchart LR
  pr["Pull request"] -->|"chaque push"| preview["Preview Vercel<br/>adresse propre à la PR"]
  pr -->|"chaque push"| ci["CI GitHub<br/>lint, types, tests, e2e"]
  ci --> merge{"Fusion dans main<br/>contrôles obligatoires verts"}
  preview --> merge
  merge -->|"push sur main"| prod["Production<br/>constell-advance.vercel.app"]
```

- Chaque push sur une pull request crée une **preview** ; son statut « Vercel » apparaît dans la PR.
- La fusion dans `main` crée le **déploiement de production**. Constaté le 16 décembre 2026 : le
  commit de fusion de la PR #22 (`cf92fdd`) porte le statut « Vercel : Deployment has completed »,
  et la route qu'elle ajoute (`POST /api/v1/auth/logout`) répond en production.
- Une fusion n'est possible que si les contrôles « Lint, types et tests » et « Vercel » sont verts
  ([ci-cd.md §4](ci-cd.md#4-règles-qui-protègent-main)).

Si une migration accompagne la version, l'exécuter dans Supabase **avant** de fusionner : le code
qui en a besoin répond 503 tant qu'elle manque.

## 6. Vérifier après un déploiement

| Vérification | Commande ou geste | Attendu | Résultat |
| ------------ | ----------------- | ------- | -------- |
| La page d'accueil répond, avec ses en-têtes de sécurité | `curl -I https://constell-advance.vercel.app/` | `200` ; `content-security-policy` avec un `nonce-…` ; `strict-transport-security` ; `x-frame-options: DENY` ; `x-content-type-options: nosniff` | Constaté le 2026-12-16 |
| Le nonce change à chaque requête et correspond à celui des scripts | Deux `curl` de `/`, comparer le `nonce-…` de l'en-tête et l'attribut `nonce="…"` des scripts | Un nonce différent par réponse ; le même dans l'en-tête et la page | Constaté le 2026-12-16 |
| L'API refuse sans jeton | `curl -X POST https://constell-advance.vercel.app/api/v1/auth/logout` | `401` | Constaté le 2026-12-16 |
| La documentation de l'API est en ligne | Ouvrir `/api/docs` | `200`, Swagger UI | Constaté le 2026-12-16 |
| Le contrat publié est celui du dépôt | `curl https://constell-advance.vercel.app/api/v1/openapi.json` | Contient les chemins de `docs/openapi.json` | Constaté le 2026-12-16 (`/auth/logout` présent) |
| Les fonctions tournent à Paris | `curl -s -D - -o /dev/null https://constell-advance.vercel.app/api/v1/sky`, en-tête `x-vercel-id` | Le dernier code de région est `cdg1` (constaté `iad1`, Washington, le 2026-12-25, avant `vercel.json`) | Constaté le 2026-12-29 : `cdg1::cdg1` |
| La page de confidentialité est en ligne | Ouvrir `/confidentialite` sans être connecté | `200`, avec le responsable et les durées | Constaté le 2026-12-29 |
| Un compte s'exporte puis se supprime | REC-25 et REC-26 du [cahier de recettes](cahier-de-recettes.md#43-comptes), avec un compte de test | Fichier JSON complet ; compte absent de Supabase | Suppression déclarée par le propriétaire, le 29 décembre 2026 après 17 h 18 ; export déclaré réussi le même jour |
| Un compte se connecte | Se connecter sur le site | Le ciel du compte, pas celui de démonstration | Déclaré par le propriétaire le 2026-12-29 (REC-21) |
| Les événements de sécurité arrivent au journal | Vercel, **Logs**, filtre `security` | Des lignes JSON `auth.*`, `api.*` | **À exécuter** |

Le 2026-12-16, la réponse de `/` en production portait
`strict-transport-security: max-age=63072000; includeSubDomains; preload`, ajouté par Vercel.

Les refus de l'API (sans jeton, mauvais scope, objet d'un autre) se rejouent avec les requêtes
de [`http/`](../http/README.md) ; les parcours avec un compte sont dans le
[cahier de recettes](cahier-de-recettes.md).

## 7. Revenir en arrière

| Situation | Que faire |
| --------- | --------- |
| La dernière version de production pose problème | Vercel, **Deployments** : choisir le déploiement précédent, **Instant Rollback** (ou **Promote to Production**). Le site revient en quelques secondes, sans build. |
| Le défaut doit sortir du code | `git revert <commit>` sur une branche, puis pull request : `main` n'accepte rien d'autre. La fusion redéploie. |
| Une variable d'environnement était fausse | La corriger dans Vercel, puis **Redeploy** (elle est figée au build). |
| Une migration pose problème | Il n'y a pas de migration « retour » : écrire une migration corrective, la relire, l'exécuter. Avant un retour arrière du code, vérifier que l'ancienne version fonctionne avec la base telle qu'elle est. |

Le retour arrière du code doit ensuite suivre le [plan de correction](plan-de-correction.md) :
test qui reproduit le défaut, correction, non-régression.

## 8. Réglages à relever

Ces réglages vivent dans les tableaux de bord et non dans le dépôt. Les relever et les reporter
ici, avec la date, permet de reconstruire la production à l'identique.

| Service | Réglage | Valeur du projet |
| ------- | ------- | ---------------- |
| Vercel | Branche de production | **À relever** (constaté : `main` déploie en production) |
| Vercel | Variables définies pour Production et pour Preview | Production : oui (les comptes y fonctionnent). Preview : aucune, donné par le propriétaire le 2026-12-29 ; les parcours avec compte se jouent sur le [Supabase local](environnement-local.md) |
| Vercel | Protection des previews (*Deployment Protection*) | **À relever** (constaté : previews protégées par l'authentification Vercel) |
| Vercel | Offre | Hobby (gratuite), donnée par le propriétaire en décembre 2026 : journaux gardés 1 heure |
| Vercel | Région des fonctions | `cdg1` (Paris), dans `vercel.json` ; à constater en production ([section 6](#6-vérifier-après-un-déploiement)) |
| Vercel | Version de Node.js | **À relever** |
| Vercel | Domaines du projet | **À relever** (adresse de production connue : `constell-advance.vercel.app`) |
| Supabase | *Site URL* et *Redirect URLs* | **À relever** |
| Supabase | Confirmation de l'email | Activée : l'inscription du 2026-12-29 est passée par le lien de l'email, d'après le propriétaire (REC-20) |
| Supabase | Confirmation des téléphones (fournisseur *Phone*) | **À relever**. Désactivée, elle change la réponse à une inscription avec une adresse déjà prise : Supabase renvoie `user_already_exists`, au lieu de cacher que le compte existe (constaté sur le Supabase local le 2026-12-29). Le site répond la même chose dans les deux cas (A-18), mais Supabase peut aussi être appelé directement |
| Supabase | Clé de signature des JWT | ECC P-256, relevé par le propriétaire le 2026-12-11 |
| Supabase | *Access token expiry* | 3 600 s au plus : au-dessus, l'export du 2026-12-29 (REC-25) aurait été refusé. Valeur exacte **à relever** |
| Supabase | Politique de mot de passe | **À relever** |
| Supabase | Migrations exécutées et dates | `0001` à `0005` : la suppression d'un compte a réussi le 2026-12-29 (REC-26), or elle demande `0005`, qui s'appuie sur `0004`. Dates **à relever** |
| Supabase | Région de la base | Paris, donnée par le propriétaire en décembre 2026 |
| Supabase | Offre, sauvegardes | Free, donnée par le propriétaire le 2026-12-26 : pas de sauvegarde automatique, journaux gardés 1 jour, projet mis en pause après une semaine sans activité |
| Supabase | *Write audit logs to the database* | Désactivé, donné par le propriétaire le 2026-12-26. Activé, il garderait des adresses IP dans la base : la page `/confidentialite` devrait alors le dire |
| Supabase | Envoi des emails (service de Supabase ou SMTP personnalisé) | SMTP personnalisé depuis le 2026-12-29, donné par le propriétaire : `smtp.gmail.com`, avec un compte Gmail créé pour le site et un mot de passe d'application (dans Supabase seulement, jamais dans le dépôt). Le service par défaut [n'écrit qu'aux membres de l'organisation](https://supabase.com/docs/guides/auth/auth-smtp), 2 emails par heure au plus (A-17). Changer de service demande de mettre à jour `/confidentialite`. **À faire tous les 15 jours au plus** : vider les messages envoyés et la corbeille de ce compte, car la page promet 30 jours au plus |

## 9. Héberger ailleurs que sur Vercel

Next.js tourne sur tout serveur Node.js qui accepte `npm run build` puis `npm run start` ; c'est
le mode qui prend en charge toutes ses fonctionnalités, dont `proxy.ts`.

```bash
npm ci
npm run build
npm run start -- --port 3000
```

Les variables de la [section 1](#1-prérequis) doivent exister **avant** `npm run build`. Il faut
alors fournir soi-même ce que Vercel apporte :

- HTTPS, par un proxy inverse, et l'en-tête `Strict-Transport-Security`, que l'application
  n'envoie pas ([owasp-top-10.md, A02](owasp-top-10.md#a02--mauvaise-configuration-de-sécurité-security-misconfiguration)) ;
- l'en-tête `X-Forwarded-For`, d'où le journal tire l'adresse du client (`lib/security/log.ts`) ;
- la conservation des journaux du serveur.
