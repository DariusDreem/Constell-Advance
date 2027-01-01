# Changelog

Toutes les évolutions notables de Constellation sont consignées ici.
Format : [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) ; versions : [SemVer](https://semver.org/lang/fr/).

## [Non publié]

## [1.2.0] - 2027-01-01

### Ajouté

- Page publique « Confidentialité » (`/confidentialite`) : responsable, données gardées, raisons, durées, hébergeurs, cookies et droits ; liée depuis le panneau, la connexion et l'inscription. Ce qui vient de l'extérieur du code est dans `lib/privacy.ts`.
- Page « Mon compte » (`/compte`) : « Exporter mes données » enregistre la réponse de `GET /api/v1/sky` dans un fichier JSON ; « Supprimer mon compte » efface le compte et tout son ciel, après vérification du mot de passe. La suppression demande la migration `supabase/migrations/0005_delete_account.sql`, à exécuter dans Supabase ; sans elle, le bouton l'annonce et rien n'est supprimé.
- Événements `account.deleted` et `account.delete_refused` au journal de sécurité, sans email ni mot de passe.
- Correction planifiée P-06 (droits des personnes, RGPD) et anomalie A-16 au plan de correction ; 6 scénarios de recette.
- Environnement de test local : Supabase dans Docker (`npm run local:start`), site relié à lui (`npm run local:dev`), emails interceptés sur la machine. Il permet de jouer les parcours avec un compte avant de fusionner, ce que les previews Vercel, sans Supabase, ne permettent pas (`docs/environnement-local.md`).

### Modifié

- Page « Confidentialité » : l'email de confirmation est envoyé par Gmail, qui en garde une copie 30 jours au plus, même après la suppression du compte.
- Fonctions de Vercel placées à Paris (`cdg1`) par `vercel.json`, près de la base Supabase.
- Documentation : les vérifications avec un compte visent la production ou le Supabase local, et non plus les previews, qui n'ont pas de Supabase ; résultats constatés en production ajoutés (jeton accepté, migrations `0004` et `0005`, connexion refusée REC-22).
- Dépendances de développement à jour, dont minimatch 11.0.31, qui ferme les dernières alertes Dependabot (#33, #40).

### Sécurité

- Next.js 16.5.0 → 16.5.3 : la 16.5.2 corrige 8 failles publiées (déni de service, divulgation d'identifiants de la plateforme par les redirections des Server Actions, contournement du proxy…), dont 5 élevées. Ni les alertes Dependabot ni `npm audit` ne les signalaient ; `docs/mise-a-jour.md` demande désormais de lire les notes de version de Next.js (#32).

### Corrigé

- Inscription refusée par Supabase : le site dit pourquoi (adresse non autorisée, trop d'emails envoyés, trop de tentatives, adresse refusée, mot de passe trop faible, inscriptions fermées) au lieu d'un seul message vague, et l'événement `auth.signup.refused` en garde la raison au journal de sécurité, sans l'email. L'inscription donne la même réponse pour une adresse nouvelle et pour une adresse qui a déjà un compte, quels que soient les réglages de Supabase : le formulaire ne révèle plus quels comptes existent (A-18). En production, le service d'email par défaut de Supabase bloquait l'envoi ; un SMTP personnalisé, réglé dans Supabase, l'a débloqué (A-17).
- Pages de connexion et d'inscription dans une fenêtre basse (zoom à 200 %, téléphone à l'horizontale) : elles défilent jusqu'en bas, au lieu d'être coupées (A-16).
- Cookies de session illisibles par JavaScript (`HttpOnly`) et envoyés en HTTPS seulement en production (`Secure`) : `@supabase/ssr` les laissait lisibles, alors que le site n'a aucun client Supabase dans le navigateur. Les attributs sont définis une seule fois, dans `lib/supabase/cookies.ts`, pour les deux clients serveur ; `tests/security/session-cookies.test.ts` les lit dans les en-têtes `Set-Cookie` (P-01 du plan de correction ; OWASP A04, A07). Connexion et déconnexion faites à la main en production le 29 décembre 2026, d'après le propriétaire (REC-21).

## [1.1.0] - 2026-12-16

### Ajouté

- Tests des règles métier de `lib/services` (paliers, domaines, centres, session, écritures, erreurs) avec une base Supabase simulée en mémoire ; seuil de couverture des lignes relevé de 40 à 48 %.
- Tests des Server Actions (`lib/actions`), de la lecture du ciel (`lib/data.ts`), des formats, des schémas de validation et du ciel de démonstration ; seuil de couverture des lignes relevé de 48 à 52 %.
- Tests des composants React (formulaires d'authentification, de palier, de domaine et de centre, fenêtre d'un palier, panneau latéral, ciel, fond étoilé, écran complet) avec Testing Library dans jsdom, à la souris et au clavier ; seuil de couverture des lignes relevé de 52 à 80 %.
- Respect du réglage « réduire les animations » du système (`prefers-reduced-motion`) : fond étoilé immobile, zooms instantanés, animations CSS arrêtées, mouvements `motion` instantanés ; le réglage est suivi en direct.
- Accessibilité : bouton « Mettre les animations en pause » retenu dans le navigateur, vue en liste du ciel pour les lecteurs d'écran, liens d'évitement, annonce de chaque modification d'un palier, déplacement des centres aux flèches et réordonnancement des domaines sans glisser-déposer, test automatique des contrastes.
- Tests de bout en bout avec Playwright sur le site compilé, en démonstration : parcours au clavier et à la souris, audit axe-core (WCAG 2.2 A et AA) de chaque page, job `e2e` non bloquant en CI avec le rapport en artefact.
- Content-Security-Policy à nonce sur toutes les pages (`proxy.ts`), politique dédiée par hash pour la documentation Swagger, politique fermée pour les réponses JSON, et point `/api/csp-report` pour les violations.
- Journal des événements de sécurité en JSON (connexions, jetons émis ou refusés, 401, écritures venues d'un autre site, violations CSP), sans mot de passe, jeton ni email.
- Contrat OpenAPI versionné dans `docs/openapi.json`, validé par Redocly (`recommended-strict`) en CI, et tests de contrat qui valident les réponses réelles de 9 opérations contre ses schémas.
- `docs/securite-api.md` : JWT, OAuth 2.0, OpenID Connect documenté comme non retenu, matrice rôles × objets × opérations, CSP et journal.
- `docs/owasp-top-10.md` : analyse des dix risques de l'OWASP Top 10 (2025), protections en place, tests et corrections proposées.
- `docs/grille-rgaa.md` : grille d'audit des 106 critères du RGAA 4.1.2 (54 conformes, 7 non conformes, 41 non applicables, 4 à exécuter) et défauts relevés.
- Scopes OAuth 2.0 `sky:read` et `sky:write` : `POST /api/v1/auth/token` accepte le paramètre `scope` et renvoie le scope accordé (`invalid_scope` pour un scope inconnu) ; chaque opération exige son scope et répond **403** `insufficient_scope` sinon, avec l'en-tête `WWW-Authenticate` et l'événement `api.scope_refused` au journal ; les Server Actions exigent `sky:write`. Le contrat OpenAPI déclare les scopes, exige `sky:read` à la racine et `sky:write` sur chaque écriture, et décrit 401 et 403 sur chaque opération protégée. La migration `supabase/migrations/0004_token_scopes.sql` enregistre le scope d'un jeton limité (une seule fois, sans modification possible) et fait vérifier le même scope par les politiques des cinq tables du ciel ; elle est à exécuter dans Supabase.
- Requêtes de refus enregistrées pour VS Code et REST Client dans `http/` : sans jeton, mauvais rôle ou scope, objet d'un autre. `tests/security/http-requests.test.ts` les exécute contre les routes et vérifie le résultat annoncé par chacune ; le passage à la main sur la preview reste à faire (tableau de `http/README.md`).
- `POST /api/v1/auth/logout` ferme la session du jeton ou du cookie : son jeton de rafraîchissement ne sert plus. Seule cette session est fermée ; l'événement `auth.logout` est journalisé.
- `docs/cahier-de-recettes.md` : 43 scénarios de recette (fonctionnalités, règles métier, comptes, API, sécurité, accessibilité), avec le résultat attendu, le test qui vérifie chacun et son résultat ; critères d'acceptation et procédure pour rejouer la recette.
- `docs/plan-de-correction.md` : démarche de traitement d'une anomalie (test qui la reproduit, correction, non-régression), échelle de gravité, registre des 15 anomalies corrigées et 5 corrections planifiées.
- Page 404 et page d'erreur du site, en français (`app/not-found.tsx`, `app/error.tsx`) ; la page d'erreur propose de réessayer et montre la référence de l'erreur, jamais son message.
- Documentation d'exploitation : architecture avec schémas Mermaid (`docs/architecture.md`), manuels de déploiement, d'utilisation et de mise à jour, description de la CI/CD, table des documents dans le README ; `tests/docs.test.ts` vérifie que chaque lien entre les documents mène à un fichier et à une section qui existent.

### Modifié

- Version 1.1.0 portée partout : `package.json`, version du contrat OpenAPI (`info.version`), étiquette `v1.1.0` ; `docs/mise-a-jour.md` décrit la publication d'une version avec `npm version`, et `tests/release.test.ts` vérifie que `package.json`, le contrat et le CHANGELOG annoncent la même version.
- `docs/grille-rgaa.md` après la correction des défauts D1 à D5 : 61 critères conformes, aucun non conforme, 41 non applicables, 4 à exécuter ; `docs/owasp-top-10.md` renvoie au plan de correction pour le suivi de ses corrections.
- Durée de vie des jetons imposée par le serveur : `iat` est exigé, ne peut pas être plus d'une minute dans le futur, et un jeton émis pour plus d'une heure (`exp - iat`) est refusé, quel que soit le réglage du projet Supabase.
- Toutes les pages sont rendues à chaque requête (et non plus servies depuis une coquille statique), pour que leurs scripts portent le nonce de la Content-Security-Policy.
- Matrice des droits de `docs/securite-api.md` réécrite par point d'entrée : chaque route de l'API, page, route du serveur et Server Action (40 lignes), avec sa règle de propriété et la réponse du visiteur, du propriétaire et d'un autre utilisateur ; `tests/security/matrice.test.ts` la compare au code et au contrat.
- Vérification des jetons : `lib/supabase/jwt.ts` (bibliothèque `jose`) remplace `getClaims()` pour l'API, le site et le proxy. Seul l'algorithme `ES256` de la clé ECC P-256 du projet est accepté ; la signature est vérifiée avec la JWKS du projet, `iss`, `aud`, `exp`, `sub`, `role` et `session_id` sont contrôlés. Si les clés ne peuvent pas être lues, la réponse est 503 et non 401.
- Mots de passe limités à 72 octets en UTF-8, et non plus à 72 caractères, à l'inscription, à la connexion et sur `POST /api/v1/auth/token` : bcrypt, avec lequel Supabase Auth les hache, ignore la suite. `docs/securite-api.md` documente le hachage (bcrypt, coût 10, sel aléatoire) et pourquoi Argon2id n'est pas retenu.
- Propriété vérifiée par le serveur en plus de la row level security : chaque requête de `lib/data.ts` et `lib/services/` filtre sur `user_id`. `PUT /hubs/placement` et `PUT /domains/order` répondent 404 sans rien écrire si un identifiant n'est pas à l'utilisateur (avant : 204, et seules ses lignes changeaient). `tests/security/access.test.ts` refuse chaque opération protégée du contrat sans jeton, avec un scope insuffisant et sur l'objet d'un autre ; `tests/security/ownership.test.ts` vérifie la propriété avec la row level security coupée.

### Corrigé

- Affichage à 320 px de large : la barre d'outils, la légende et la vue en liste restent dans la fenêtre, et le bandeau de démonstration ne recouvre plus le titre de la liste (RGAA 10.11).
- Le formulaire d'un palier ne se ferme plus à l'appui sur son fond, seulement sur un clic complet, et jamais après une saisie (RGAA 13.11).
- Liens « Créer mon ciel », « Connexion » et « Inscription » soulignés en permanence, et non plus au survol seulement (RGAA 10.6).
- Étiquette visible pour les champs « Nom du domaine » et « Nom du centre » (RGAA 11.1).
- Adresse inconnue : page 404 en français, avec la cible du lien « Aller au contenu », sans violation de la Content-Security-Policy (RGAA 8.7, 9.2, 12.7 ; OWASP A10).
- Accessibilité au clavier et aux lecteurs d'écran : anneau de focus visible partout, focus retenu dans le formulaire d'un palier et rendu à l'élément d'origine, boutons du panneau atteignables au clavier, choix « Importance » et prérequis nommés, consigne du mot de passe et erreur de progression reliées à leur champ, textes pâles et bords de champs portés aux seuils de contraste.
- Texte visible des étoiles retrouvé dans leur nom accessible (WCAG 2.5.3), défaut relevé par l'audit axe.
- Requête 1.6 de `http/1-sans-jeton.http` : en production, Vercel refuse avant l'API (403 en texte brut) le JWT non signé ; son résultat attendu le dit désormais. Ajout des requêtes 1.11 (jeton `HS256`) et 1.12 (jeton d'une clé inconnue), et des résultats obtenus en production sans compte dans `http/README.md`.
- Tests du ciel compatibles avec jsdom 31 : le glissement d'un centre utilise l'identifiant du pointeur de la souris (1), le seul que jsdom 31.1 accepte pour `setPointerCapture()` comme le veut la spécification ; les bornes de la fenêtre d'un palier tolèrent l'arrondi des longueurs CSS à 6 chiffres significatifs (0,01 px), comme dans les navigateurs. Un test du glissement interrompu vérifie d'abord que le centre a bougé.

## [1.0.0] - 2026-12-09

### Ajouté

- Suivi de progression en constellation : domaines, paliers (étoiles), prérequis, statuts atteint, accessible et verrouillé.
- Comptes utilisateurs Supabase, avec ciel de démonstration sans compte.
- Plusieurs centres de domaines, déplaçables dans le ciel, et rangement automatique (#2).
- API REST `/api/v1`, documentation interactive Swagger UI et document OpenAPI 3.1 (#3).
- Intégration continue GitHub Actions : lint, vérification des types, tests et seuil de couverture à chaque pull request (#4).
- Mises à jour Dependabot hebdomadaires (npm et GitHub Actions) (#4).
- Modèles d'issue « Bogue » et de pull request (#4).
- Script `npm run test:coverage` et rapport de couverture (Cobertura et HTML) (#4).

### Corrigé

- Placement des étoiles et chevauchement des liens entre paliers (#1).

[Non publié]: https://github.com/DariusDreem/constell-advance/compare/v1.2.0...HEAD
[1.2.0]: https://github.com/DariusDreem/constell-advance/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/DariusDreem/constell-advance/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/DariusDreem/constell-advance/releases/tag/v1.0.0
