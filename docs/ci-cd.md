# Intégration et déploiement continus (CI/CD)

Ce document décrit ce qui se passe entre un `git push` et la mise en production : les contrôles
de GitHub Actions, l'analyse de sécurité, les règles qui protègent `main` et le déploiement par
Vercel. La configuration est versionnée dans le dépôt :
[`.github/workflows/ci.yml`](../.github/workflows/ci.yml) et
[`.github/dependabot.yml`](../.github/dependabot.yml).

Documents liés : [déploiement](deploiement.md), [mise à jour](mise-a-jour.md),
[tests de bout en bout](tests-de-bout-en-bout.md), [cahier de recettes](cahier-de-recettes.md).

## Sommaire

- [1. Vue d'ensemble](#1-vue-densemble)
- [2. Job « Lint, types et tests »](#2-job--lint-types-et-tests-)
- [3. Job « Tests de bout en bout (e2e) »](#3-job--tests-de-bout-en-bout-e2e-)
- [4. Règles qui protègent main](#4-règles-qui-protègent-main)
- [5. Analyse de sécurité et dépendances](#5-analyse-de-sécurité-et-dépendances)
- [6. Déploiement continu](#6-déploiement-continu)
- [7. Rejouer la CI en local](#7-rejouer-la-ci-en-local)
- [8. Améliorations prévues](#8-améliorations-prévues)

## 1. Vue d'ensemble

```mermaid
flowchart TB
  dev["Branche de travail<br/>test/, feat/, fix/, docs/, chore/, ci/"] -->|"git push"| pr["Pull request vers main"]
  pr --> quality["CI : Lint, types et tests<br/>obligatoire"]
  pr --> e2e["CI : Tests de bout en bout<br/>informatif"]
  pr --> codeql["CodeQL<br/>alertes élevées bloquantes"]
  pr --> preview["Vercel : preview de la PR<br/>obligatoire"]
  quality --> rules{"Règles de main<br/>contrôles verts, fils résolus"}
  codeql --> rules
  preview --> rules
  e2e -.-> rules
  rules -->|"fusion par le propriétaire"| main["main"]
  main --> ci_main["CI rejouée sur main"]
  main --> prod["Vercel : production"]
```

| Déclencheur | Ce qui tourne |
| ----------- | ------------- |
| Push sur une branche avec une pull request ouverte | Les deux jobs de CI, CodeQL, une preview Vercel |
| Fusion (push) sur `main` | Les deux jobs de CI, CodeQL, le déploiement de production |
| Chaque lundi (Europe/Paris) | Dependabot : pull requests de mise à jour npm et GitHub Actions |

Deux réglages s'appliquent à tout le workflow `ci.yml` :

- `permissions: contents: read` : le jeton de la CI ne peut que lire le dépôt (moindre
  privilège). Seul le job de qualité reçoit en plus `code-quality: write`, pour envoyer la
  couverture à GitHub.
- `concurrency` avec `cancel-in-progress` : un nouveau push sur une branche annule la CI encore
  en cours pour cette branche.

## 2. Job « Lint, types et tests »

Ce job est un **contrôle obligatoire** : une pull request ne peut pas être fusionnée tant qu'il
n'est pas vert. Il tourne sur `ubuntu-latest` avec Node 22, et s'arrête au bout de 15 minutes.

| Étape | Commande | Bloque si |
| ----- | -------- | --------- |
| Installer les dépendances | `npm ci` | `package-lock.json` ne correspond pas à `package.json` |
| Générer les types de Next.js | `npx next typegen` | Une route ou une page a des paramètres incohérents |
| Lint | `npm run lint` | Une règle ESLint (dont celles de Next.js et de React) n'est pas respectée |
| Validation du contrat OpenAPI | `npm run lint:openapi` | `docs/openapi.json` n'est pas un OpenAPI 3.1 valide (Redocly, règles `recommended-strict`) |
| Vérification des types | `npm run typecheck` | TypeScript signale une erreur |
| Tests et seuil de couverture | `npm run test:coverage` | Un test échoue, ou la couverture des lignes passe sous **80 %** (`vitest.config.mts`) |
| Envoyer la couverture à GitHub | `actions/upload-code-coverage` | Ne bloque jamais ; seulement si la variable `CODE_QUALITY_ENABLED` du dépôt vaut `true` |
| Conserver le rapport de couverture | `actions/upload-artifact` | Ne bloque jamais ; artefact `coverage`, gardé 14 jours |

Les tests vérifient aussi que le contrat publié est à jour (`tests/openapi.test.ts`) et que les
vraies réponses de l'API le respectent (`tests/contract.test.ts`) : une route modifiée sans son
contrat fait échouer ce job.

## 3. Job « Tests de bout en bout (e2e) »

Ce job compile le site (`next build`), le démarre en **mode démonstration** et le parcourt dans
Chromium avec Playwright : parcours au clavier et à la souris, audit axe-core de chaque page,
Content-Security-Policy dans un vrai navigateur. Il n'a besoin d'aucun secret : les variables
Supabase sont vidées par `playwright.config.ts`.

| Étape | Commande |
| ----- | -------- |
| Installer les dépendances | `npm ci` |
| Installer Chromium | `npx playwright install --with-deps chromium` |
| Tests et audit | `npm run test:e2e` |
| Conserver le rapport | artefact `playwright-report` (14 jours) : résultats axe, capture et trace de chaque test échoué |

Ce job **n'est pas obligatoire** pour fusionner, choix fait à sa création : son échec se voit
dans la pull request sans la bloquer. Le détail est dans
[tests-de-bout-en-bout.md](tests-de-bout-en-bout.md).

Durées constatées sur la CI de `main` après la fusion de la PR #22 (16 décembre 2026) :
1 min 00 s pour « Lint, types et tests », 1 min 12 s pour « Tests de bout en bout (e2e) », les
deux en parallèle.

## 4. Règles qui protègent main

`main` est protégée par un ensemble de règles du dépôt (*ruleset*). Relevé le 16 décembre 2026
par l'API publique de GitHub :

```bash
gh api repos/DariusDreem/Constell-Advance/rules/branches/main
```

| Règle | Effet |
| ----- | ----- |
| `pull_request` | Rien n'entre dans `main` sans pull request ; 0 approbation exigée (projet mené seul) ; les fils de discussion doivent être résolus ; fusion, squash ou rebase permis |
| `required_status_checks` | « Lint, types et tests » (GitHub Actions) et « Vercel » (build de la preview) doivent être verts |
| `code_scanning` | Une alerte CodeQL de sécurité de sévérité élevée ou critique bloque la fusion |
| `code_quality` | Un résultat de GitHub Code Quality de sévérité « erreur » bloque la fusion |
| `code_coverage` | Couverture d'au moins 40 %, sans baisse de plus de 2 points |
| `deletion`, `non_fast_forward` | `main` ne peut être ni supprimée ni réécrite (*force push*) |
| `copilot_code_review` | Copilot relit chaque pull request à son ouverture (ni les brouillons ni chaque push) |

Le seuil de Vitest (80 % des lignes) est plus exigeant que la règle du dépôt (40 %) : c'est lui
qui bloque en pratique.

## 5. Analyse de sécurité et dépendances

| Outil | Quand | Ce qu'il fait | Où le voir |
| ----- | ----- | ------------- | ---------- |
| CodeQL (configuration par défaut de GitHub) | Chaque pull request et chaque push sur `main` | Analyse statique du JavaScript, du TypeScript et des workflows | Onglet *Security* du dépôt, contrôle « CodeQL » de la PR |
| Dependabot, npm | Chaque lundi | Une PR groupée pour les mises à jour mineures et correctifs de production, une autre pour le développement ; une PR par version majeure ; 5 PR ouvertes au plus ; commits `chore(deps)` | Pull requests de `dependabot[bot]` |
| Dependabot, GitHub Actions | Chaque lundi | Met à jour les actions de `ci.yml` ; commits `chore(ci)` | Idem |

Une PR de Dependabot passe par la même CI que les autres : elle ne peut être fusionnée que si
tout est vert. La façon de les relire est décrite dans
[mise-a-jour.md §2](mise-a-jour.md#2-mettre-à-jour-les-dépendances).

## 6. Déploiement continu

Vercel est relié au dépôt GitHub :

- chaque push sur une pull request construit une **preview**, à une adresse propre, protégée par
  l'authentification Vercel ; son statut « Vercel » est un contrôle obligatoire ;
- chaque push sur `main` construit et publie la **production**,
  https://constell-advance.vercel.app.

Constaté le 16 décembre 2026 : le commit de fusion `cf92fdd` (PR #22) porte le statut
« Vercel : Deployment has completed », et la route qu'il ajoute répond en production.

La région des fonctions est dans `vercel.json`. Le reste de la configuration de Vercel (variables,
protection des previews, branche de production) n'est pas dans le dépôt : voir [deploiement.md](deploiement.md#4-créer-le-projet-vercel).

## 7. Rejouer la CI en local

Avant chaque push, les mêmes contrôles que le job obligatoire :

```bash
npx next typegen && npm run lint && npm run typecheck && npm run test:coverage
npm run lint:openapi
```

Puis, pour le job de bout en bout (la première fois : `npx playwright install chromium`) :

```bash
npm run test:e2e
```

## 8. Améliorations prévues

Elles viennent de l'[analyse OWASP](owasp-top-10.md) et sont planifiées dans le
[plan de correction](plan-de-correction.md#4-corrections-planifiées) (P-04) :

- épingler les actions de `ci.yml` par SHA de commit plutôt que par étiquette (`@v7`), qu'un
  éditeur peut déplacer ;
- ajouter `npm audit --omit=dev --audit-level=high` à la CI ;
- produire une nomenclature logicielle (SBOM) à chaque build et la garder en artefact.

Rendre le job e2e obligatoire est un réglage du dépôt, à décider par son propriétaire.
