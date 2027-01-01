# Plan de correction des anomalies

Ce document dit comment une anomalie de Constellation est traitée, de sa détection à sa clôture.
Il tient le registre des anomalies trouvées et corrigées, et planifie celles qui restent.

- **Date** : 11 décembre 2026 ; P-06 et A-16 ajoutées le 26 décembre 2026, A-17 et A-18 le 29 décembre 2026.
- **Sources des anomalies** :
  - la CI (tests, linter, CodeQL) ;
  - l'audit axe des tests de bout en bout ;
  - l'audit RGAA manuel ([grille-rgaa.md](grille-rgaa.md#défauts-relevés)) ;
  - l'analyse OWASP ([owasp-top-10.md](owasp-top-10.md#corrections-proposées-pour-le-lot-9)) ;
  - la revue de code ;
  - la revue des données personnelles (RGPD) ;
  - le [cahier de recettes](cahier-de-recettes.md).

## Sommaire

- [1. Démarche](#1-démarche)
- [2. Gravité et priorité](#2-gravité-et-priorité)
- [3. Registre des anomalies](#3-registre-des-anomalies)
- [4. Corrections planifiées](#4-corrections-planifiées)
- [5. Remarques sans non-conformité](#5-remarques-sans-non-conformité)

## 1. Démarche

Chaque anomalie suit les mêmes étapes :

1. **Consigner.** L'anomalie reçoit un numéro dans le [registre](#3-registre-des-anomalies). On y
   note où et comment la reproduire, et ce qui était attendu.
2. **Qualifier.** On lui donne une gravité ([section 2](#2-gravité-et-priorité)), qui fixe quand
   la corriger.
3. **Reproduire par un test.** Avant de toucher au code, on écrit un test qui échoue sur
   l'anomalie : test unitaire, test de composant, ou test Playwright quand il faut un vrai
   navigateur (mise en page, focus). Ce test devient le test de non-régression.
4. **Corriger** sur une branche partie de `main` à jour (`fix/…`, ou la branche du lot en cours),
   avec un commit `fix(…)` qui explique la cause et la correction.
5. **Vérifier.** Le test de l'étape 3 passe, comme tous les autres. En local :
   `npm run lint`, `npm run typecheck`, `npm run test:coverage`, et `npm run test:e2e` si
   l'interface change. La pull request relance tout en CI.
6. **Clore.** Après la revue et la fusion, le registre passe à « Corrigée », avec le commit et
   la pull request, et le CHANGELOG reçoit une ligne sous « Corrigé ». Le scénario du cahier de
   recettes est rejoué.

On peut vérifier qu'un test de non-régression protège bien de l'anomalie. Il suffit de remettre
l'ancien code, de constater que le test échoue, puis de rétablir la correction. Ce contrôle a été
fait pour A-11 et A-12 (voir le registre).

## 2. Gravité et priorité

| Gravité | Définition | Délai de correction |
| ------- | ---------- | ------------------- |
| **Bloquante** | Perte de données, faille exploitable, ou fonction principale impossible (se connecter, créer ou valider un palier) | Avant toute nouvelle fusion dans `main` |
| **Majeure** | Fonction dégradée sans contournement simple ; critère RGAA non conforme ; risque OWASP sans protection | Dans le lot en cours ou le suivant |
| **Mineure** | Gêne avec un contournement ; erreur dans un outil de test ou la documentation | Planifiée |
| **Amélioration** | Aucune règle enfreinte, mais l'usage ou la sécurité y gagnerait | Planifiée selon la valeur et le coût |

## 3. Registre des anomalies

| N° | Détectée | Gravité | Constat | Cause | Correction | Test de non-régression | Statut |
| -- | -------- | ------- | ------- | ----- | ---------- | ---------------------- | ------ |
| A-01 | 2026-12-10, revue d'accessibilité | Majeure | Dans le formulaire d'un palier, les choix « Importance » et les prérequis n'avaient pas de nom accessible ; Tab sortait de la fenêtre | Boutons simulés et étiquettes imbriquées ; aucun piège du focus | Boutons radio natifs dans un `fieldset`, cases à cocher nommées, focus retenu puis rendu (`8e32896`, PR #15) | `tests/components/StarForm.test.tsx` | Corrigée |
| A-02 | 2026-12-10, revue d'accessibilité | Majeure | Le message « Entre un nombre positif. » n'était ni relié à son champ ni annoncé ; au clavier, il fallait traverser toutes les étoiles pour atteindre les actions du panneau d'un palier | Message hors du champ ; panneau qui ne prenait pas le focus | Message en alerte relié au champ marqué invalide ; le panneau prend le focus et le rend à son étoile (`1284888`, PR #15) | `tests/components/StarPanel.test.tsx` | Corrigée |
| A-03 | 2026-12-10, revue d'accessibilité | Mineure | La consigne « 8 caractères minimum. » faisait partie du nom du champ « Mot de passe » de l'inscription | Consigne placée dans l'étiquette | Consigne en description (`aria-describedby`) (`5fac1c1`, PR #15) | `tests/components/AuthForm.test.tsx`, `e2e/parcours.spec.ts` | Corrigée |
| A-04 | 2026-12-10, revue d'accessibilité | Majeure | Les boutons d'une ligne du panneau n'apparaissaient qu'au survol ; réordonner les domaines exigeait la souris | `display: none` hors survol ; glisser-déposer seulement | Boutons atteignables au clavier, boutons « Monter » et « Descendre » (`4074e6d`, PR #15) | `tests/components/Sidebar.test.tsx`, `tests/components/DomainEditor.test.tsx`, `tests/styles.test.ts` | Corrigée |
| A-05 | 2026-12-10, revue d'accessibilité | Majeure | Aucun anneau de focus visible sur les champs, les étoiles et les centres | Contour retiré des champs ; aucun anneau dessiné dans le SVG du ciel | Anneau commun à tous les contrôles, anneau dessiné pour le SVG (`ffb76fe`, PR #15) | `tests/styles.test.ts`, `tests/components/StarNode.test.tsx` | Corrigée |
| A-06 | 2026-12-10, revue d'accessibilité | Majeure | Textes pâles sous 4,5:1 et bords de champs sous 3:1 sur le point le plus clair du ciel | Blanc à 35–50 % d'opacité pour ces textes | Opacités relevées aux seuils (`051e9cf`, PR #15) | `tests/contrast.test.ts` | Corrigée |
| A-07 | 2026-12-10, audit axe | Majeure | Le nom accessible d'une étoile ne contenait pas son texte visible (WCAG 2.5.3) | Lignes du titre collées sans espace | Espace entre les lignes et les mots (`3c366bb`, PR #16) | `e2e/accessibilite.spec.ts`, `tests/components/StarNode.test.tsx`, `tests/components/SkyList.test.tsx` | Corrigée |
| A-08 | 2026-12-11, revue de sécurité | Majeure | Un mot de passe de plus de 72 octets était accepté, alors que bcrypt en ignore la suite | Limite comptée en caractères, pas en octets | Limite de 72 octets en UTF-8 à l'inscription, à la connexion et sur l'API (`c83b348`, PR #19) | `tests/validation.test.ts`, `tests/actions/auth.test.ts`, `tests/api.test.ts` | Corrigée |
| A-09 | 2026-12-11, revue de sécurité | Majeure | `PUT /hubs/placement` et `PUT /domains/order` répondaient 204 avec les identifiants d'un autre utilisateur. Rien n'était écrit chez lui, grâce à la row level security, mais la réponse annonçait un succès | Propriété vérifiée par la base seule | Le serveur vérifie la propriété ; 404 sans rien écrire si un identifiant n'est pas à l'utilisateur (`f44b17e`, PR #19) | `tests/security/access.test.ts`, `tests/security/ownership.test.ts` | Corrigée |
| A-10 | 2026-12-11, recette en production | Mineure | La requête 1.6 de `http/1-sans-jeton.http` attendait 401 pour un JWT non signé ; la production répond 403 | Vercel refuse ce jeton avant l'API ; l'application n'est pas en cause | Résultat attendu corrigé, requêtes `HS256` et clé inconnue ajoutées (PR #20) | `tests/security/http-requests.test.ts` | Corrigée, PR #20 en attente de fusion |
| A-11 | 2026-12-11, audit RGAA (D1) | Majeure | À 320 px de large, les boutons « Liste », pause et « Nouveau palier » et la légende dépassaient à droite, sans défilement ; dans la liste, le bandeau de démonstration recouvrait le titre (RGAA 10.11) | Barre d'outils en position absolue au-dessus de la liste ; groupes de boutons qui rétrécissent au lieu de passer à la ligne ; légende de hauteur fixe | Barre d'outils dans le flux de `<main>`, groupes qui passent à la ligne, liste placée dessous, légende sur plusieurs lignes (`25d8b16`) | `e2e/parcours.spec.ts` (« petit écran ») : les deux tests échouaient sur l'ancien code | Corrigée dans ce lot |
| A-12 | 2026-12-11, audit RGAA (D2) | Majeure | Un appui sur le fond du formulaire « Nouveau palier » le fermait avant le relâchement, et la saisie était perdue (RGAA 13.11) | Fermeture sur `pointerdown` | Fermeture seulement si l'appui et le relâchement ont lieu sur le fond, et jamais après une saisie (`b70acb8`) | `tests/components/StarForm.test.tsx` : trois tests échouaient sur l'ancien code | Corrigée dans ce lot |
| A-13 | 2026-12-11, audit RGAA (D3) | Majeure | « Créer mon ciel », « Connexion » et « Inscription » ne se distinguaient du texte que par la couleur (1,31:1 et 2,38:1, il faut 3:1) (RGAA 10.6) | Soulignement au survol seulement | Classe `.link`, soulignement permanent (`6456a53`) | `tests/styles.test.ts` (aucun `hover:underline`), `tests/components/AuthForm.test.tsx`, `tests/components/Workspace.test.tsx` | Corrigée dans ce lot |
| A-14 | 2026-12-11, audit RGAA (D4) | Majeure | « Nom du domaine » et « Nom du centre » n'avaient pas d'étiquette visible une fois remplis (RGAA 11.1) | Nom donné par `aria-label` et un texte indicatif | Étiquette visible autour du champ ; le texte indicatif donne un exemple (`7d86856`) | `tests/components/DomainEditor.test.tsx`, `tests/components/HubEditor.test.tsx` | Corrigée dans ce lot |
| A-15 | 2026-12-11, audit RGAA (D5) et OWASP (A10) | Majeure | La page 404 était celle de Next.js : en anglais, sans `<main>`, « Aller au contenu » sans cible, et une violation de la CSP (RGAA 8.7, 9.2, 12.7) | Aucune page 404 ni page d'erreur propre au site | `app/not-found.tsx` et `app/error.tsx` en français ; la page d'erreur montre la référence de l'erreur, jamais son message (`4ed6992`) | `tests/components/StatusPages.test.tsx`, `e2e/parcours.spec.ts`, `e2e/securite.spec.ts`, `e2e/accessibilite.spec.ts` | Corrigée dans ce lot |
| A-16 | 2026-12-26, développement de P-06 | Majeure | Dans une fenêtre de 400 px de haut (zoom à 200 %, téléphone à l'horizontale), le bas des pages de connexion et d'inscription était coupé, sans défilement possible : elles mesurent 442 et 464 px | `min-h-dvh` laisse `<main>` grandir au-delà de la fenêtre, et `body` ne défile pas (`overflow: hidden`) | `<main>` prend la hauteur de la fenêtre (`h-dvh`) et défile lui-même ; même correction préventive sur la page d'erreur, plus courte | `e2e/parcours.spec.ts` (« petite fenêtre ») : les tests de `/login` et `/register` échouaient sur l'ancienne mise en page | Corrigée, PR #36 |
| A-17 | 2026-12-29, essai du propriétaire en production | Majeure | Créer un compte sur `/register` échoue avec un message d'erreur qui ne dit pas pourquoi ; le journal n'en garde aucune trace | Deux causes. Dans le code : un seul message pour tous les refus de Supabase, sans événement au journal. Dans Supabase, confirmé par ses journaux *Auth* : le service d'email par défaut, limité à [2 emails par heure](https://supabase.com/docs/guides/auth/rate-limits), refusait l'envoi (`429: email rate limit exceeded`, 17 h 03) | Un message par cause et l'événement `auth.signup.refused`, sans l'email. Dans Supabase, un SMTP personnalisé (Gmail), réglé par le propriétaire ; deux essais refusés d'abord par Gmail, pour l'identifiant ou le mot de passe (`535 5.7.8`, 17 h 16 et 17 h 18) | `tests/actions/auth.test.ts` : les tests de chaque refus échouaient sur l'ancien code ; inscription en production (REC-20) réussie, déclarée par le propriétaire, le 29 décembre 2026 après 17 h 18 | Corrigée : PR #37 et réglage de Supabase |
| A-18 | 2026-12-29, essai sur un Supabase local | Majeure | S'inscrire avec une adresse qui a déjà un compte affichait une erreur, et une adresse nouvelle « Compte créé » : le formulaire révélait quels comptes existent (OWASP A07) | Supabase ne cache l'erreur `user_already_exists` que si la confirmation des emails **et** celle des téléphones sont activées ; le site comptait sur ce réglage. Valeur en production : **à relever** | Même réponse dans les deux cas, vraie dans les deux ; la raison reste au journal | `tests/actions/auth.test.ts` (« répond comme pour un nouveau compte ») : échoue sur l'ancien code | Corrigée, PR #37 |

Les PR #15 et #16 regroupent les corrections de leur lot. Le détail de chaque correction est dans
le message de son commit.

## 4. Corrections planifiées

P-01 à P-05 viennent de l'analyse OWASP. Elles ne corrigent pas un défaut constaté en usage :
elles ajoutent une protection. P-06 vient de la revue des données personnelles : le site en
gardait sans dire lesquelles, ni permettre de les récupérer ou de les effacer.

P-01 est corrigée depuis le 25 décembre 2026. P-06 est en ligne et vérifiée en
production depuis le 29 décembre 2026. Les autres restent planifiées.

| N° | Priorité | Correction | Risque | Ce qu'elle demande | Vérification prévue | Statut |
| -- | -------- | ---------- | ------ | ------------------ | ------------------- | ------ |
| P-01 | Haute | Cookies de session en `httpOnly: true` et `secure: true` en production | A04, A07 | Le site n'utilise aucun client Supabase dans le navigateur : il suffit de poser `cookieOptions` sur les deux clients serveur (`lib/supabase/server.ts`, `proxy.ts`). Effort faible | Test des attributs `Set-Cookie` : `tests/security/session-cookies.test.ts`, dont les 8 cas échouaient sur l'ancien code ; connexion et déconnexion en production (REC-21) : essai manuel déclaré par le propriétaire, le 29 décembre 2026 à 12 h 10 (correction en ligne depuis 11 h 47, statut Vercel du commit `0648960`) | Corrigée (`a716a10`) : attributs définis une seule fois, dans `lib/supabase/cookies.ts` |
| P-02 | Haute | Limite de débit sur `/api/v1` et quota de ressources par compte | A01, A06 | Un compteur partagé entre les instances de Vercel, donc un service de stockage (Redis ou équivalent) et ses clés, à créer par le propriétaire du projet. En attendant, Supabase Auth limite les tentatives de connexion (`429` sur `POST /auth/token`) | Test de la route au-delà de la limite (`429`, en-tête `Retry-After`) | Planifiée |
| P-03 | Moyenne | Alerte sur les événements `warn` du journal ; événement `auth.logout` à la déconnexion du site (l'API l'écrit déjà) | A09 | L'alerte est un réglage du compte Vercel (log drain ou alerte), à faire par le propriétaire. L'événement de déconnexion est du code, avec un effort faible | Test unitaire de l'événement ; alerte déclenchée à la main | Planifiée |
| P-04 | Moyenne | Actions GitHub épinglées par SHA ; `npm audit` en CI ; SBOM en artefact | A03, A08 | Modifier `.github/workflows/` ; Dependabot sait tenir les SHA à jour | Exécution de la CI sur la pull request | Planifiée |
| P-05 | Basse | Erreurs 500 de l'API au journal de sécurité (événement `api.error`, sans détail sensible) | A09, A10 | Code, avec un effort faible | Test unitaire de `lib/api/handler.ts` | Planifiée |
| P-06 | Haute | Droits des personnes : page `/confidentialite`, export des données et suppression du compte sur `/compte`, fonctions de Vercel à Paris | RGPD, articles 13, 15, 17 et 20 | Code de la PR #36 ; `0005_delete_account.sql` exécutée par le propriétaire. Il lui reste à trancher les points ouverts sur les contrats de Vercel et de Google ([securite-api.md §9](securite-api.md#données-personnelles-et-rgpd)) | Tests unitaires, de composants, e2e et axe : REC-25 à REC-29 et REC-69 du [cahier de recettes](cahier-de-recettes.md#43-comptes). En production, le 29 décembre 2026 : page et région `cdg1` constatées, export, refus d'un mauvais mot de passe et suppression d'un compte de test déclarés réussis par le propriétaire | Corrigée, en ligne depuis le 29 décembre 2026 (PR #36) ; points ouverts : contrats de Vercel et de Google |

Les vérifications **À exécuter** du cahier de recettes ne sont pas des corrections : elles
deviennent des anomalies du registre seulement si leur résultat diffère de l'attendu.

## 5. Remarques sans non-conformité

Ces points de la [grille RGAA](grille-rgaa.md#remarques) n'enfreignent aucun critère. Ce sont des
améliorations, à traiter selon le temps disponible :

- les noms longs coupés par une ellipse dans le panneau ;
- la liste du panneau, plate, que des listes imbriquées décriraient mieux (9.3) ;
- les compteurs « 7/18 », lus tels quels par un lecteur d'écran ;
- le titre « Constellation », commun aux deux vues de l'accueil (8.6).
