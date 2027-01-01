# Manuel de mise à jour

Ce manuel explique comment faire évoluer Constellation sans casser la production : livrer une
modification, mettre à jour les dépendances et Next.js, faire évoluer la base de données et le
contrat de l'API, puis publier une version.

Documents liés : [CI/CD](ci-cd.md), [déploiement](deploiement.md),
[plan de correction](plan-de-correction.md).

## Sommaire

- [1. Livrer une modification](#1-livrer-une-modification)
- [2. Mettre à jour les dépendances](#2-mettre-à-jour-les-dépendances)
- [3. Mettre à jour Next.js](#3-mettre-à-jour-nextjs)
- [4. Faire évoluer la base de données](#4-faire-évoluer-la-base-de-données)
- [5. Faire évoluer l'API](#5-faire-évoluer-lapi)
- [6. Publier une version](#6-publier-une-version)
- [7. Calendrier de maintenance](#7-calendrier-de-maintenance)

## 1. Livrer une modification

Toute modification, même d'une ligne, suit le même chemin, car `main` n'accepte que des pull
requests ([ci-cd.md §4](ci-cd.md#4-règles-qui-protègent-main)) :

1. Partir de `main` à jour, sur une branche préfixée par son type :

   ```bash
   git switch main && git pull
   git switch -c fix/message-de-connexion
   ```

   Préfixes : `feat/`, `fix/`, `test/`, `docs/`, `chore/`, `ci/`.
2. Écrire les commits au format *Conventional Commits*, en anglais, petits et cohérents, par
   exemple `fix(auth): count the password limit in bytes, not characters`.
3. Pour un défaut, écrire d'abord le test qui le reproduit (voir le
   [plan de correction](plan-de-correction.md)).
4. Avant chaque push, rejouer les contrôles de la CI :

   ```bash
   npx next typegen && npm run lint && npm run typecheck && npm run test:coverage
   ```

5. Ajouter une ligne dans `CHANGELOG.md`, section `## [Non publié]`, sous **Ajouté**, **Modifié**
   ou **Corrigé**.
6. Ouvrir la pull request avec le modèle `.github/pull_request_template.md`, attendre la CI
   verte, vérifier la preview Vercel, puis fusionner.
7. Après la fusion, faire les vérifications de [deploiement.md §6](deploiement.md#6-vérifier-après-un-déploiement).

Ce qu'on ne fait jamais pour faire passer la CI : baisser un seuil de couverture, désactiver un
test ou une règle de lint.

## 2. Mettre à jour les dépendances

### Les pull requests de Dependabot

Chaque lundi, Dependabot ouvre des pull requests (`.github/dependabot.yml`) :

| Type de mise à jour | Pull request | Comment la relire |
| ------------------- | ------------ | ----------------- |
| Mineure ou correctif, dépendances de production | Une PR groupée `production-dependencies` | CI verte, puis tour rapide de la preview |
| Mineure ou correctif, dépendances de développement | Une PR groupée `development-dependencies` | CI verte suffit : rien n'est livré aux visiteurs |
| Majeure, quelle que soit la dépendance | Une PR par paquet | Lire les notes de version et le guide de migration ; CI verte ; preview si le paquet est livré aux visiteurs |
| Actions GitHub | Une PR par action (`chore(ci)`) | Lire les notes de version ; la CI de la PR utilise déjà la nouvelle version |

Une PR de Dependabot dont la CI échoue ne se fusionne pas. Exemple : la PR #25 (jsdom 29 → 31)
fait échouer trois tests de `tests/components/Constellation.test.tsx`. On corrige alors la cause
sur une branche à part (`test/` ou `fix/`), puis Dependabot recalcule sa PR sur `main` à jour ;
le test reste aussi exigeant qu'avant.

### Mettre à jour à la main

```bash
npm outdated                    # ce qui a une version plus récente
npm install motion@latest       # un paquet, en mettant à jour package-lock.json
npm audit --omit=dev            # failles connues des dépendances livrées
```

Toujours committer `package.json` **et** `package-lock.json` ensemble : la CI installe avec
`npm ci`, qui refuse un fichier de verrouillage incohérent.

### Paquets à garder alignés

| Paquets | Pourquoi |
| ------- | -------- |
| `next` et `eslint-config-next` | Même version exacte (16.5.3) : les règles de lint suivent le framework |
| `react` et `react-dom` | Même version exacte (19.3.1) |
| `tailwindcss` et `@tailwindcss/turbopack` | Même version exacte (4.3.5) |
| `@types/node` et la version de Node.js | Les types doivent décrire le Node.js qui exécute le site, sinon TypeScript accepte des fonctions absentes à l'exécution. Aujourd'hui, la CI tourne en Node 22 et `@types/node` est en 24 ; la PR #27 (`@types/node` 26) creuserait l'écart |

## 3. Mettre à jour Next.js

**Failles de sécurité.** Lire les [notes de version de Next.js](https://github.com/vercel/next.js/releases)
quand Dependabot propose une mise à jour, et fusionner sans attendre celles qui annoncent des
corrections de sécurité. Ni les alertes Dependabot ni `npm audit` ne suffisent : le 1er janvier 2027,
ils ne signalaient pas les 8 failles corrigées par la 16.5.2, publiées le 15 décembre 2026.

Next.js fournit la commande de mise à jour et ses guides de migration dans le paquet installé.

1. Lire le guide de la version visée dans `node_modules/next/dist/docs/` (par exemple
   `app/guides/upgrading/`), comme le demande `AGENTS.md` : cette version de Next.js change des
   API et des conventions.
2. Lancer la mise à jour :

   ```bash
   npx next upgrade
   ```

   ou la confier à un agent de code, qui applique et vérifie la migration :

   ```bash
   npx next@canary upgrade --agent=security   # si la version installée a une faille connue : version corrigée
   npx next@canary upgrade --agent=latest     # dernière version stable
   ```

3. Vérifier, en plus des contrôles habituels, le site compilé et ses en-têtes :

   ```bash
   npm run build && npm run test:e2e
   ```

   Les points sensibles de ce projet sont `proxy.ts` (nonce de la Content-Security-Policy,
   session), `cacheComponents` et le rendu à la requête (`app/layout.tsx`).

Le serveur de développement (`next dev`) réécrit un bloc de `AGENTS.md` et peut afficher des
rappels de mise à jour : ce sont des indications de Next.js, pas des erreurs.

## 4. Faire évoluer la base de données

Une évolution du schéma est une **nouvelle migration** ; on ne modifie jamais une migration déjà
exécutée. Toute nouvelle migration est relue et approuvée par le propriétaire du projet avant
d'être écrite dans le dépôt.

1. Créer `supabase/migrations/000N_<sujet>.sql`, numéroté à la suite, avec en tête ce qu'elle
   fait et après laquelle l'exécuter, comme `0004_token_scopes.sql` :

   ```sql
   -- Constellation: scopes of the access tokens issued by the API (sky:read, sky:write).
   -- Run this once in the Supabase SQL editor, after 0003_hub_positions.sql.
   ```

2. Respecter les règles du schéma existant :

   | Règle | Exemple dans le dépôt |
   | ----- | ----------------- |
   | Row level security sur toute nouvelle table, avec une politique de lecture (`sky:read`) et une d'écriture (`sky:write`) | `0004_token_scopes.sql` : `"own hubs: read"`, `"own hubs: write"` |
   | Colonne `user_id` par défaut `auth.uid()`, supprimée avec le compte | `user_id uuid not null default auth.uid() references auth.users (id) on delete cascade` |
   | Clé composée `(id, user_id)` pour qu'un lien ne relie que des objets du même utilisateur | `foreign key (domain_id, user_id) references public.domains (id, user_id)` |
   | Fonction SQL en `security invoker` et `set search_path = ''` | `public.session_has_scope` |
   | `security definer` seulement si l'utilisateur ne peut pas avoir le droit lui-même ; alors aucun paramètre qui désigne un compte, droits retirés à `public` et `anon` | `0005_delete_account.sql` : `public.delete_account` |
   | Ajouter plutôt que retirer ou renommer : l'ancienne version du site doit continuer de fonctionner pendant le déploiement | `0002` et `0003` ajoutent des colonnes, sans en retirer |

3. Faire tolérer au code l'absence de la migration. `lib/services/result.ts` transforme déjà une
   table, une colonne ou une fonction manquante en **503** au lieu d'une erreur 500 :

   ```ts
   case "42P01":
   case "42703":
   case "PGRST202":
   case "PGRST204":
   case "PGRST205":
     return fail("unavailable", MIGRATION_MISSING);
   ```

4. Tester avec la base simulée (`tests/helpers/fake-supabase.ts`), qui applique la row level
   security.
5. Exécuter la migration dans **SQL Editor** de Supabase **avant** de fusionner la pull request,
   et noter la date dans [deploiement.md §8](deploiement.md#8-réglages-à-relever).
6. Mettre à jour la liste des migrations dans le README et dans
   [deploiement.md §2](deploiement.md#2-préparer-la-base-supabase).

## 5. Faire évoluer l'API

Le contrat `docs/openapi.json` est généré à partir du code (schémas Zod de `lib/api/schemas.ts`,
chemins de `lib/api/openapi.ts`) et vérifié en CI.

1. Modifier la route et ses schémas.
2. Régénérer le contrat, puis le valider :

   ```bash
   npm run openapi:update
   npm run lint:openapi
   ```

   Sans régénération, `tests/openapi.test.ts` échoue : le contrat publié ne peut pas diverger du
   code.
3. Ajouter l'opération à la matrice des droits ([securite-api.md §6](securite-api.md#6-rôles-et-droits)) :
   `tests/security/matrice.test.ts` vérifie que chaque route y figure.
4. Compatibilité : la version fait partie de l'URI (`/api/v1`). Ajouter un champ facultatif ou
   une opération reste en `v1`. Retirer ou renommer un champ, rendre un champ obligatoire ou
   changer un code de réponse casse les clients : cela demande `/api/v2`, en gardant `v1` le
   temps que les clients migrent.

## 6. Publier une version

Le projet suit [SemVer](https://semver.org/lang/fr/) et
[Keep a Changelog](https://keepachangelog.com/fr/1.1.0/). Une version publiée apparaît à quatre
endroits, qui doivent concorder :

| Où | Exemple pour 1.1.0 |
| -- | ------------------ |
| Étiquette git et release GitHub | `v1.1.0` |
| Section du CHANGELOG | `## [1.1.0] - 2026-12-16` |
| `package.json` (et `package-lock.json`) | `"version": "1.1.0"` |
| Version du contrat de l'API | `info.version` dans `lib/api/openapi.ts`, recopiée dans `docs/openapi.json` |

`tests/release.test.ts` vérifie que les trois derniers annoncent la même version. La version du
contrat suit celle du site ; l'URI `/api/v1` ne change, elle, qu'en cas de rupture
([section 5](#5-faire-évoluer-lapi)).

Versions publiées : v1.0.0 (9 décembre 2026), v1.1.0 (16 décembre 2026), v1.2.0 (1er janvier 2027).

| Changement depuis la dernière version | Nouvelle version |
| ------------------------------------- | ---------------- |
| Un client de l'API ou un utilisateur doit changer quelque chose | Majeure (2.0.0) |
| Ajout de fonctionnalité compatible | Mineure (1.1.0) |
| Correction seule | Correctif (1.0.1) |

1. Sur une branche `chore/release-x.y.z`, renommer `## [Non publié]` en `## [x.y.z] - AAAA-MM-JJ`,
   ouvrir une nouvelle section `## [Non publié]` vide au-dessus, et mettre à jour les liens de
   comparaison en bas du fichier.
2. Porter le numéro dans `package.json` et dans le contrat :

   ```bash
   npm version x.y.z --no-git-tag-version   # package.json et package-lock.json
   # puis info.version dans lib/api/openapi.ts, et :
   npm run openapi:update
   ```

3. Pull request, CI verte, fusion.
4. Étiqueter le commit de fusion et publier la release, avec la section du CHANGELOG pour texte :

   ```bash
   git switch main && git pull
   git tag vx.y.z
   git push origin vx.y.z
   gh release create vx.y.z --title "vx.y.z" --notes-file notes.md
   ```

## 7. Calendrier de maintenance

| Quand | Quoi | Où |
| ----- | ---- | -- |
| Chaque lundi | Relire et fusionner les pull requests de Dependabot | GitHub, *Pull requests* |
| À chaque alerte | Traiter les alertes CodeQL et Dependabot | GitHub, *Security* |
| Chaque mois | Lire les journaux de sécurité (`warn`) ; `npm audit --omit=dev` | Vercel, *Logs* ; poste de travail |
| À chaque version de Next.js | Lire le guide, mettre à jour ([section 3](#3-mettre-à-jour-nextjs)) | `node_modules/next/dist/docs/` |
| À chaque nouvelle donnée gardée, changement d'hébergeur, d'offre ou de responsable | Mettre à jour la page de confidentialité et sa date | `app/confidentialite/page.tsx`, `lib/privacy.ts` |
| À chaque changement de réglage Supabase ou Vercel | Le reporter dans [deploiement.md §8](deploiement.md#8-réglages-à-relever) | Ce dépôt |
