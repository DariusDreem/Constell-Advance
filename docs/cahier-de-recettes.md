# Cahier de recettes

Ce cahier liste les scénarios qui montrent que Constellation fait ce qu'on attend d'elle :
fonctionnalités, règles métier, sécurité et accessibilité. Pour chaque scénario, il donne le
résultat attendu, la façon de le vérifier (test automatique ou passage à la main) et le résultat
obtenu.

- **Version recettée** : branche `docs/recette`, partie de `main` au commit `6f83380`, avec les
  corrections D1 à D5 de ce lot.
- **Date** : 11 décembre 2026 ; mise à jour le 29 décembre 2026 ([bilan](#5-bilan)).
- **Légende des résultats** :
  - **Réussi** : le test automatique passe.
  - **Constaté** : le scénario a été joué à la main, à la date indiquée, et donne le résultat
    attendu.
  - **À exécuter** : le scénario n'a pas encore été joué ; aucun résultat n'est inventé.
- Une anomalie trouvée pendant la recette est consignée dans le
  [plan de correction](plan-de-correction.md), avec sa gravité et sa correction.

## Sommaire

- [1. Périmètre et environnements](#1-périmètre-et-environnements)
- [2. Stratégie de test](#2-stratégie-de-test)
- [3. Critères d'acceptation](#3-critères-dacceptation)
- [4. Scénarios](#4-scénarios)
  - [4.1 Consulter le ciel sans compte](#41-consulter-le-ciel-sans-compte)
  - [4.2 Règles métier des paliers](#42-règles-métier-des-paliers)
  - [4.3 Comptes](#43-comptes)
  - [4.4 Données d'un compte](#44-données-dun-compte)
  - [4.5 API REST](#45-api-rest)
  - [4.6 Sécurité dans le navigateur](#46-sécurité-dans-le-navigateur)
  - [4.7 Accessibilité](#47-accessibilité)
- [5. Bilan](#5-bilan)
- [6. Rejouer la recette](#6-rejouer-la-recette)

## 1. Périmètre et environnements

| Environnement | Ce qui y tourne | Scénarios joués |
| ------------- | --------------- | --------------- |
| Tests unitaires et de composants | Node 22 ; jsdom pour les composants React ; base Supabase simulée en mémoire (`tests/helpers/fake-supabase.ts`) | Règles métier, services, API, sécurité, composants |
| Site compilé en local | `next build` puis `next start`, en mode démonstration (variables Supabase vidées), dans Chromium piloté par Playwright | Parcours sans compte, audit axe, Content-Security-Policy |
| Site relié à un Supabase local | `npm run local:dev`, avec Supabase dans Docker et les migrations du dépôt ([environnement-local.md](environnement-local.md)) | Parcours avec compte, avant de fusionner |
| Preview Vercel | Un déploiement par pull request, protégé par l'authentification Vercel | Vérification du déploiement (statut « Vercel » de la PR) et de l'affichage ; aucun Supabase n'y est relié, donc aucun parcours avec compte |
| Production | https://constell-advance.vercel.app, publique, avec le projet Supabase réel | Refus de l'API sans compte ; parcours avec compte (en cours, voir le [bilan](#5-bilan)) |

**Hors périmètre de cette recette**, faute d'outil ou d'accès :

- la charge et les temps de réponse ;
- les navigateurs autres que Chromium, et les vrais téléphones ;
- les lecteurs d'écran (voir [grille-rgaa.md](grille-rgaa.md#reste-à-exécuter)).

## 2. Stratégie de test

| Niveau | Outil | Où | Volume | En CI |
| ------ | ----- | -- | ------ | ----- |
| Unitaires : règles métier, services, API, sécurité, formats | Vitest (Node) | `tests/**/*.test.ts` | 40 fichiers | Oui, bloquant |
| Composants React, à la souris et au clavier | Vitest, jsdom, Testing Library | `tests/**/*.test.tsx` | 19 fichiers | Oui, bloquant |
| Contrat de l'API | Redocly (`recommended-strict`) ; réponses réelles validées contre le contrat | `docs/openapi.json`, `tests/contract.test.ts` | 1 document, 9 opérations | Oui, bloquant |
| Bout en bout, sur le site compilé | Playwright (Chromium) | `e2e/` | 38 tests | Oui, non bloquant |
| Audit d'accessibilité automatique | axe-core, WCAG 2.2 A et AA | `e2e/accessibilite.spec.ts` | 10 états | Oui, non bloquant |
| Requêtes de refus de l'API | VS Code, REST Client ; aussi rejouées par `tests/security/http-requests.test.ts` | `http/` | 3 fichiers | Rejouées par les tests unitaires |
| Audit RGAA manuel | Inspection du DOM et de l'arbre d'accessibilité | [grille-rgaa.md](grille-rgaa.md) | 106 critères | Non |
| Parcours avec un compte | À la main, sur la production | E2E-C01 à E2E-C12 ([tests-de-bout-en-bout.md](tests-de-bout-en-bout.md#parcours-qui-demandent-un-compte-non-automatisés)) | 12 parcours | Non |

Les tests unitaires et de composants comptent 1 030 tests, dans 60 fichiers. Ils couvrent 97,65 %
des lignes du code applicatif (`app/`, `components/`, `lib/`, `proxy.ts`). Le seuil exigé par
`vitest.config.mts` est de 80 %.

**Organisation d'un test.** Chaque test suit le schéma *Arrange, Act, Assert*. Son titre dit en
français ce qui est vérifié : on peut donc lire la liste des tests comme une liste d'exigences.

## 3. Critères d'acceptation

Une version est acceptée quand les trois conditions suivantes sont réunies.

1. **La CI passe.** Le jeu de règles de la branche `main` impose ces vérifications avant toute
   fusion :
   - le job « Lint, types et tests » : ESLint, contrôle des types, contrat OpenAPI, tests
     unitaires et de composants, couverture des lignes au moins égale à 80 % ;
   - le déploiement « Vercel » ;
   - CodeQL, sans alerte de gravité haute ou plus.
2. **Les scénarios automatiques sont réussis**, y compris les tests de bout en bout. Leur job
   n'est pas bloquant : son échec se voit sur la pull request et doit être expliqué avant la
   fusion. L'audit axe ne doit relever aucune violation « serious » ou « critical ».
3. **Aucune anomalie bloquante ou majeure n'est ouverte** dans le
   [plan de correction](plan-de-correction.md#2-gravité-et-priorité). Un scénario manuel
   **À exécuter** n'empêche pas une fusion, mais il reste dans la liste jusqu'à son passage.

## 4. Scénarios

La colonne « Vérifié par » cite le fichier de test, et le titre du test quand il aide à le
retrouver.

### 4.1 Consulter le ciel sans compte

| N° | Scénario | Résultat attendu | Vérifié par | Résultat |
| -- | -------- | ---------------- | ----------- | -------- |
| REC-01 | Ouvrir `/` sans être connecté | Le ciel de démonstration est dessiné, avec le bandeau « Ciel de démonstration » et un lien « Créer mon ciel » ; rien n'est enregistré | `e2e/parcours.spec.ts`, `tests/components/Workspace.test.tsx` (« n'enregistre rien en mode démonstration ») | Réussi |
| REC-02 | Passer à la vue « Liste », puis recharger | La liste donne les mêmes paliers et statuts ; elle se rouvre au rechargement | `e2e/parcours.spec.ts` (« rouvre la liste choisie… »), `tests/components/SkyList.test.tsx` | Réussi |
| REC-03 | Ouvrir une étoile au clavier, puis Échap | La fenêtre du palier s'ouvre et prend le focus ; Échap la ferme et rend le focus à l'étoile | `e2e/parcours.spec.ts` | Réussi |
| REC-04 | Valider un palier depuis la liste | Le palier passe « Atteinte » ; ceux qu'il débloque passent « Accessible », et le changement est annoncé | `e2e/parcours.spec.ts` | Réussi |
| REC-05 | Créer un palier au clavier | Le focus reste dans le formulaire ; Entrée crée le palier, annoncé « « Courir un trail » créé. » | `e2e/parcours.spec.ts` | Réussi |
| REC-06 | Mettre les animations en pause, puis recharger ; activer « réduire les animations » dans le système | Halos et fond arrêtés ; le choix est retenu ; le réglage du système suffit | `e2e/parcours.spec.ts`, `tests/components/AnimationToggle.test.tsx`, `tests/styles.test.ts` | Réussi |

### 4.2 Règles métier des paliers

Ces règles sont vérifiées par le serveur, que l'écriture vienne du site ou de l'API
(`lib/services/`).

| N° | Scénario | Résultat attendu | Vérifié par | Résultat |
| -- | -------- | ---------------- | ----------- | -------- |
| REC-10 | Marquer atteint un palier dont un prérequis ne l'est pas | Refus 409 : « Ce palier est verrouillé : atteins d'abord ses prérequis. » | `tests/services/stars.test.ts` (« refuse de marquer atteint un palier dont un prérequis ne l'est pas »), `tests/api.test.ts` | Réussi |
| REC-11 | Créer une boucle de prérequis, directe ou à travers une chaîne | Refus 409 : « Ces prérequis créeraient une boucle entre les paliers. » | `tests/services/stars.test.ts` (« refuse une boucle indirecte… ») | Réussi |
| REC-12 | Annuler la validation d'un palier dont dépendent des paliers atteints | Refus 409 ; accepté quand aucun dépendant n'est atteint | `tests/services/stars.test.ts` | Réussi |
| REC-13 | Citer un prérequis qui n'existe pas, ou le palier lui-même, ou plus de 20 prérequis | Refus 400, avec le champ en cause | `tests/services/stars.test.ts`, `tests/validation.test.ts` | Réussi |
| REC-14 | Supprimer un domaine, un centre, un palier | Les paliers du domaine sont supprimés ; les domaines du centre reviennent au centre principal ; les liens vers le palier disparaissent | `tests/services/domains.test.ts`, `tests/services/hubs.test.ts`, `tests/services/stars.test.ts` | Réussi |
| REC-15 | Calculer le statut des paliers | « Atteinte », « Accessible » (tous les prérequis atteints) ou « Verrouillée » | `tests/sky.test.ts`, `tests/constellation.test.ts` | Réussi |

### 4.3 Comptes

| N° | Scénario | Résultat attendu | Vérifié par | Résultat |
| -- | -------- | ---------------- | ----------- | -------- |
| REC-20 | S'inscrire, puis suivre le lien de l'email (E2E-C01) | Retour sur `/` connecté, ciel vide qui guide vers le premier domaine | À la main, en production | **Constaté** (production, déclaré par le propriétaire, le 29 décembre 2026 après 17 h 18, une fois l'envoi des emails réglé, avec une adresse extérieure à l'organisation Supabase) ; en échec plus tôt ce jour-là (anomalie A-17) |
| REC-21 | Se connecter, puis se déconnecter (E2E-C02) | Ciel du compte affiché ; après la déconnexion, retour au ciel de démonstration | `tests/actions/auth.test.ts` ; à la main en production | Réussi (unitaire) ; **Constaté** (production, essai manuel déclaré par le propriétaire, le 29 décembre 2026 à 12 h 10) |
| REC-22 | Se connecter avec un mauvais mot de passe (E2E-C03) | Message d'erreur annoncé (`role="alert"`), aucune session | `tests/actions/auth.test.ts`, `tests/components/AuthForm.test.tsx` ; à la main en production | Réussi (unitaire) ; **Constaté** (production, essai déclaré par le propriétaire le 1er janvier 2027 ; date et heure de l'essai non relevées) |
| REC-23 | Choisir un mot de passe de plus de 72 octets (37 « é ») | Refus avant tout appel à Supabase : bcrypt ignorerait la suite | `tests/validation.test.ts`, `tests/actions/auth.test.ts`, `tests/api.test.ts` | Réussi |
| REC-24 | Ouvrir `/login` sur un site sans Supabase | Message « Supabase n'est pas encore configuré… », bouton « Connexion » désactivé | `e2e/parcours.spec.ts` | Réussi |
| REC-25 | Exporter ses données depuis « Mon compte » (E2E-C11) | Fichier `constellation-AAAA-MM-JJ.json` avec l'email et tout le ciel, annoncé (`role="status"`) | `tests/components/Account.test.tsx`, `tests/export.test.ts` ; à la main en production | Réussi (unitaire) ; **Constaté** (production, déclaré par le propriétaire, le 29 décembre 2026) |
| REC-26 | Supprimer son compte avec son mot de passe (E2E-C12) | Compte et ciel effacés, session fermée, page « Ton compte est supprimé » ; la connexion ne marche plus | `tests/services/account.test.ts`, `tests/actions/account.test.ts` ; à la main en production, après la migration `0005` | Réussi (unitaire) ; **Constaté** (production, déclaré par le propriétaire, le 29 décembre 2026 après 17 h 18) |
| REC-27 | Supprimer son compte avec un mauvais mot de passe | « Mot de passe incorrect : rien n'a été supprimé. », compte intact | `tests/services/account.test.ts`, `tests/components/Account.test.tsx` ; à la main en production | Réussi (unitaire) ; **Constaté** (production, déclaré par le propriétaire, le 29 décembre 2026) |
| REC-28 | Ouvrir la page de confidentialité depuis le ciel, sans compte | Responsable, données, durées, hébergeurs et droits ; la page défile jusqu'en bas | `e2e/parcours.spec.ts`, `tests/components/AccountPages.test.tsx` | Réussi |
| REC-29 | Ouvrir `/compte` sans être connecté | Redirigé vers `/login` | `tests/security/proxy.test.ts`, `tests/components/AccountPages.test.tsx` | Réussi |

### 4.4 Données d'un compte

Ces parcours écrivent dans la base réelle. Ils se jouent à la main, en production, avec des comptes
de test. Le détail des étapes est dans
[tests-de-bout-en-bout.md](tests-de-bout-en-bout.md#parcours-qui-demandent-un-compte-non-automatisés).
Leurs règles sont déjà vérifiées par les tests unitaires, sur une base simulée.

| N° | Scénario | Résultat attendu | Résultat |
| -- | -------- | ---------------- | -------- |
| REC-30 | Domaines (E2E-C04) : créer, renommer, recolorer, réordonner, recharger | Les changements restent après rechargement | **À exécuter** |
| REC-31 | Paliers (E2E-C05) : créer, modifier, progresser, valider, annuler, supprimer | Chaque état est conservé ; les dépendants changent de statut | **À exécuter** |
| REC-32 | Centres (E2E-C06) : créer, y déplacer un domaine, renommer, supprimer | Les domaines du centre supprimé reviennent au centre principal | **À exécuter** |
| REC-33 | Placement (E2E-C07) : flèches, souris, rechargement, « Ranger automatiquement » | La place est conservée ; le rangement automatique la remet à zéro | **À exécuter** |
| REC-34 | Isolement (E2E-C08) : un palier du compte A, connexion avec le compte B | B ne voit rien de A | **À exécuter** |
| REC-35 | Erreur d'enregistrement (E2E-C09) : réseau coupé, valider un palier | Le palier revient à son état d'avant, message « Connexion perdue… » | **À exécuter** |

### 4.5 API REST

| N° | Scénario | Résultat attendu | Vérifié par | Résultat |
| -- | -------- | ---------------- | ----------- | -------- |
| REC-40 | Obtenir un jeton, puis lire son ciel (E2E-C10) | 200 avec le ciel du compte | `tests/api.test.ts` ; à la main : `http/1-sans-jeton.http` 1.7 à 1.9 | Réussi (unitaire) ; **À exécuter** (production) |
| REC-41 | Comparer les réponses au contrat publié | Chaque réponse valide contre son schéma ; le contrat passe le linter | `tests/contract.test.ts`, `npm run lint:openapi` | Réussi |
| REC-42 | Appeler une opération protégée sans jeton, ou avec un en-tête mal formé | 401 `application/problem+json` avec `WWW-Authenticate: Bearer realm="constellation"` | `tests/security/access.test.ts` ; `http/1-sans-jeton.http` 1.1 à 1.5 | Réussi ; Constaté en production le 2026-12-11 |
| REC-43 | Présenter un jeton non signé, signé en `HS256`, ou d'une clé inconnue | 401 de l'API. En production, Vercel répond 403 au jeton non signé, avant l'API | `tests/security/jwt.test.ts` ; `http/1-sans-jeton.http` 1.6 | Réussi ; Constaté en production le 2026-12-11 (anomalie A-10) |
| REC-44 | Écrire avec un jeton `sky:read` | 403 `insufficient_scope` ; la base refuse aussi (code `42501`) | `tests/security/access.test.ts`, `tests/security/scopes.test.ts` ; `http/2-mauvais-role.http` | Réussi ; **À exécuter** (production, migration 0004) |
| REC-45 | Lire, modifier ou supprimer l'objet d'un autre utilisateur | 404 ; rien n'est modifié chez l'autre | `tests/security/access.test.ts`, `tests/security/ownership.test.ts` ; `http/3-objet-d-un-autre.http` | Réussi ; **À exécuter** (production) |
| REC-46 | Écrire avec le cookie du site depuis un autre site | 403, et l'événement au journal | `tests/api.test.ts` (« refuses a write sent with the cookie from another site ») | Réussi |

### 4.6 Sécurité dans le navigateur

| N° | Scénario | Résultat attendu | Vérifié par | Résultat |
| -- | -------- | ---------------- | ----------- | -------- |
| REC-50 | Charger et utiliser le ciel, la connexion, l'inscription, la page 404 et Swagger | Aucune violation de la Content-Security-Policy | `e2e/securite.spec.ts` | Réussi |
| REC-51 | Charger deux fois la même page | Deux nonces différents | `e2e/securite.spec.ts`, `tests/security/csp.test.ts` | Réussi |
| REC-52 | Injecter un gestionnaire `onclick` et une image d'un autre site | Les deux sont bloqués et signalés | `e2e/securite.spec.ts` | Réussi |
| REC-53 | Lire le journal de sécurité après des refus | Une ligne JSON par événement, sans mot de passe, jeton ni email | `tests/security/log.test.ts` | Réussi |

### 4.7 Accessibilité

| N° | Scénario | Résultat attendu | Vérifié par | Résultat |
| -- | -------- | ---------------- | ----------- | -------- |
| REC-60 | Auditer avec axe le ciel, la liste, une fenêtre de palier, le formulaire, la connexion, l'inscription, « Mon compte », « Compte supprimé », la confidentialité et la page 404 | Aucune violation « serious » ou « critical » | `e2e/accessibilite.spec.ts` | Réussi |
| REC-61 | Premier Tab sur `/` ; second lien d'évitement | « Aller au contenu » apparaît et mène à `<main>` ; « Aller à la liste des paliers » ouvre la liste | `e2e/parcours.spec.ts` | Réussi |
| REC-62 | Afficher le ciel et la liste dans une fenêtre de 320 px de large | Rien ne dépasse à droite ; la liste commence sous la barre d'outils | `e2e/parcours.spec.ts` (« petit écran ») | Réussi (anomalie D1 corrigée) |
| REC-63 | Appuyer sur le fond du formulaire « Nouveau palier », relâcher ailleurs ; cliquer sur le fond après une saisie | La fenêtre reste ouverte, la saisie est gardée | `tests/components/StarForm.test.tsx` | Réussi (anomalie D2 corrigée) |
| REC-64 | Repérer les liens « Créer mon ciel », « Connexion » et « Inscription » dans le texte | Soulignés en permanence | `tests/styles.test.ts`, `tests/components/AuthForm.test.tsx`, `tests/components/Workspace.test.tsx` | Réussi (anomalie D3 corrigée) |
| REC-65 | Modifier un domaine ou un centre | Le champ du nom garde une étiquette visible une fois rempli | `tests/components/DomainEditor.test.tsx`, `tests/components/HubEditor.test.tsx` | Réussi (anomalie D4 corrigée) |
| REC-66 | Ouvrir une adresse inconnue | 404, page en français, « Aller au contenu » trouve `<main>`, aucune violation de la CSP | `e2e/parcours.spec.ts`, `e2e/securite.spec.ts`, `tests/components/StatusPages.test.tsx` | Réussi (anomalie D5 corrigée) |
| REC-67 | Mesurer les contrastes des textes, des bords de champs et du focus | Au moins 4,5:1 pour le texte, 3:1 pour les bords et le focus | `tests/contrast.test.ts` | Réussi |
| REC-68 | Parcourir le site avec NVDA et VoiceOver, valider le HTML, zoomer à 200 % | Voir les critères concernés de la grille RGAA | [grille-rgaa.md](grille-rgaa.md#reste-à-exécuter) | **À exécuter** |
| REC-69 | Ouvrir la connexion, l'inscription, « Mon compte », « Compte supprimé » et la page 404 dans une fenêtre de 320 × 400 px | Chaque page défile jusqu'à son dernier lien, rien ne dépasse à droite | `e2e/parcours.spec.ts` (« petite fenêtre ») | Réussi (anomalie A-16 corrigée) |

## 5. Bilan

Le 1er janvier 2027, sur la branche `chore/release-1.2.0`, pour les 49 scénarios du cahier (43 le 11
décembre ; REC-25 à REC-29 et REC-69 ajoutés avec les droits des personnes, P-06) :

| Résultat | Scénarios |
| -------- | --------- |
| Réussi par un test automatique | 41 : REC-01 à REC-06, REC-10 à REC-15, REC-21 à REC-29, REC-40 à REC-46, REC-50 à REC-53, REC-60 à REC-67, REC-69 |
| Constaté en production | 8 : REC-20 à REC-22 et REC-25 à REC-27 (inscription, connexion et déconnexion, connexion refusée, export, suppression du compte et son refus, déclarés par le propriétaire), REC-42 et REC-43 (refus sans compte) |
| À exécuter | 10 : REC-30 à REC-35 ; REC-40, REC-44 et REC-45 en production ; REC-68 |
| En échec | Aucun ; REC-20 a échoué le 29 décembre 2026, puis réussi le même jour (anomalie A-17) |

Certains scénarios comptent dans plusieurs lignes : réussis en test automatique, ils restent à
jouer en production. Les anomalies trouvées et leur correction sont dans le
[plan de correction](plan-de-correction.md#3-registre-des-anomalies).

**Ce que la recette ne prouve pas encore.** Sauf l'inscription, la connexion, la
déconnexion, l'export et la suppression (REC-20 à REC-22, REC-25 à REC-27), les scénarios avec un
compte réel restent à jouer : données d'un compte, jeton réel, scopes en base, isolement de deux
comptes.
Les tests unitaires vérifient ces règles sur une base simulée, et la row level security est
écrite dans les migrations. Seul un passage sur le projet Supabase réel montre qu'elles s'y
appliquent.

Le 29 décembre 2026, inscription, connexion, isolement de deux comptes, jeton réel, scopes en base,
export et suppression ont réussi sur un [Supabase local](environnement-local.md), avec les
migrations du dépôt ([détail](tests-de-bout-en-bout.md#parcours-qui-demandent-un-compte-non-automatisés)).
Cela ne remplace pas leur passage en production, compté ci-dessus.

## 6. Rejouer la recette

Les scénarios automatiques :

```bash
npm run test:coverage    # tests unitaires et de composants, avec la couverture
npm run lint:openapi     # contrat de l'API
npm run test:e2e         # parcours, audit axe et CSP sur le site compilé
```

Les scénarios manuels se jouent sur la production, avec deux comptes de test, jamais de vrais
comptes :

1. Exécuter les migrations `supabase/migrations/0004_token_scopes.sql` et
   `0005_delete_account.sql` dans Supabase, si ce n'est pas fait.
2. Jouer REC-20 à REC-35 dans le navigateur, REC-26 en dernier : il supprime le compte de test.
3. Jouer les fichiers de `http/` dans VS Code, comme le décrit [http/README.md](../http/README.md).
4. Reporter ici la date et le résultat de chaque scénario. Toute différence avec le résultat
   attendu devient une anomalie du [plan de correction](plan-de-correction.md).
