# Tests de bout en bout et audit d'accessibilité automatique

Les tests unitaires (Vitest, dossier `tests/`) vérifient chaque fonction et chaque composant isolément, dans un navigateur simulé (jsdom). Les tests de bout en bout (Playwright, dossier `e2e/`) vérifient le site réel :

- compilé pour la production (`next build`), puis démarré (`next start`) ;
- piloté dans Chromium comme le ferait un visiteur, au clavier et à la souris.

Ils couvrent ce que jsdom ne sait pas faire :

- la mise en page réelle ;
- le focus et le clavier du navigateur ;
- les requêtes média CSS (`prefers-reduced-motion`) ;
- le `localStorage` d'un rechargement à l'autre ;
- l'audit d'accessibilité axe-core.

## Lancer les tests

```bash
npx playwright install chromium   # une seule fois : télécharge le navigateur de test
npm run test:e2e                  # compile le site, le démarre sur le port 3200, lance les tests
npx playwright show-report        # ouvre le rapport HTML (playwright-report/)
```

Tout se règle dans `playwright.config.ts` :

```ts
webServer: {
  command: `npm run build && npm run start -- --port ${PORT}`,
  env: {
    NEXT_PUBLIC_SUPABASE_URL: "",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "",
  },
},
```

**Mode démonstration garanti.** Les variables Supabase sont vidées pour la compilation et pour le serveur. Next.js ne remplace jamais une variable déjà définie par celle d'un fichier `.env*` (voir `processEnv` dans `@next/env`). Le site tourne donc en démonstration même sur un poste qui a un `.env.local` : les tests ne lisent ni n'écrivent dans aucune base Supabase. Ils n'ont besoin d'aucun secret, ni en local ni en CI.

## Intégration continue

Le job `e2e` (« Tests de bout en bout (e2e) ») de `.github/workflows/ci.yml` installe Chromium, lance `npm run test:e2e`, puis conserve le rapport HTML 14 jours, comme artefact `playwright-report` de l'exécution.

Ce rapport contient :

- le résultat axe de chaque page (pièces jointes `axe-*.json`) ;
- pour chaque test en échec, une capture d'écran et une trace (`npx playwright show-trace`).

Ce job ne fait pas partie des vérifications obligatoires de la branche `main`. S'il échoue, la pull request le montre sans que la fusion soit bloquée. En CI, un test est relancé une fois : s'il ne passe qu'à la seconde tentative, le rapport le marque « flaky » au lieu de le cacher.

## Audit d'accessibilité automatique (axe-core)

`e2e/accessibilite.spec.ts` audite dix états du site avec `@axe-core/playwright`, sur les règles WCAG 2.0, 2.1 et 2.2 de niveaux A et AA, celles sur lesquelles repose le RGAA 4.1.2 :

| État audité | Comment il est atteint |
| --- | --- |
| Ciel de démonstration | `/`, une fois le dessin affiché |
| Vue en liste du ciel | bouton « Liste » |
| Fenêtre d'un palier | Entrée sur l'étoile « Certification obtenue » |
| Formulaire « Nouveau palier » | bouton « Nouveau palier » |
| Page de connexion | `/login` |
| Page d'inscription | `/register` |
| « Mon compte », formulaire de suppression ouvert | `/compte`, bouton « Supprimer mon compte » |
| « Compte supprimé » | `/compte/supprime` |
| Confidentialité | `/confidentialite` |
| Page 404 | `/page-inexistante` |

Un test échoue sur toute violation d'impact « serious » ou « critical ». Les autres (« moderate », « minor ») et les vérifications qu'axe ne peut pas trancher seule (« incomplete », par exemple un contraste sur un fond en dégradé) sont jointes au rapport pour être revues à la main. Voir la fonction `audit` dans `e2e/helpers.ts` :

```ts
const blocking = results.violations.filter(
  (violation) => violation.impact === "serious" || violation.impact === "critical",
);
expect(blocking, "violations axe graves ou critiques").toEqual([]);
```

**Défaut trouvé par l'audit et corrigé dans ce lot.**

- Règle axe : `label-content-name-mismatch` (WCAG 2.5.3, « Étiquette dans le nom »).
- Le défaut : le titre d'une étoile coupé sur deux lignes se lisait « Premiercarnet rempli » dans le texte du SVG, et un bouton de la liste se lisait « Premier carnet rempliAtteinte ». Le texte visible ne se retrouvait donc pas dans le nom accessible « Premier carnet rempli, Atteinte ». Un utilisateur de commande vocale qui prononce ce qu'il voit n'aurait pas atteint le bouton.
- La correction : une vraie espace sépare désormais les lignes et les mots (`components/constellation/StarNode.tsx`, `components/constellation/SkyList.tsx`).
- Avant la correction, 4 des 6 audits échouaient ; après, les 6 passent.

**Limite.** axe ne détecte qu'une partie des défauts. Beaucoup de critères demandent un jugement humain : pertinence d'une alternative textuelle, ordre de lecture, clarté d'un message, utilisation réelle au lecteur d'écran. axe ne remplace donc pas l'audit RGAA manuel, critère par critère. Cet audit reste à mener.

## Parcours automatisés (sans compte)

`e2e/parcours.spec.ts`, sur le ciel de démonstration :

| Parcours | Ce qui est vérifié |
| --- | --- |
| Premier Tab sur `/` | « Aller au contenu » reçoit le focus, apparaît à l'écran, et Entrée place le focus sur `<main>` |
| Second lien d'évitement | « Aller à la liste des paliers » ouvre la liste et place le focus sur son titre |
| Étoile ouverte au clavier | Entrée ouvre la fenêtre, qui prend le focus ; Tab atteint « Fermer » ; Échap ferme et rend le focus à l'étoile |
| Validation depuis la liste | La région `role="status"` annonce « « Certification obtenue » atteint. … Passer lead » ; les deux statuts changent |
| Création au clavier | 40 Tab laissent le focus dans le formulaire ; Entrée crée le palier, annoncé « « Courir un trail » créé. » |
| Pause des animations | `data-animations="paused"` sur `<html>`, halos arrêtés (`animation-name: none`), choix conservé au rechargement |
| Réglage système | Avec `prefers-reduced-motion: reduce` émulé, les halos sont arrêtés sans toucher au bouton |
| Vue retenue | La liste choisie se rouvre au rechargement |
| Connexion sans comptes | Message « Supabase n'est pas encore configuré… », bouton « Connexion » désactivé |
| Connexion → inscription | Le lien mène à `/register` ; le mot de passe a pour description « 8 caractères minimum. » |
| Petit écran (320 × 640) | Panneau replié : rien ne dépasse à droite de `<main>` ; « Liste », la pause, « Nouveau palier » et la légende sont entièrement visibles ; dans la liste, le titre commence sous le bandeau et la barre d'outils |
| Mon compte, sans comptes activés | Message « Supabase n'est pas encore configuré… », « Exporter mes données » et « Supprimer définitivement » désactivés |
| Confirmation de suppression au clavier | Entrée ouvre le formulaire, Tab atteint « Mot de passe » ; « Annuler » referme et rend le focus au bouton d'origine |
| Confidentialité | Le lien du panneau mène à `/confidentialite`, qui défile à la molette jusqu'à « Retour au ciel » |
| Petite fenêtre (320 × 400) | Connexion, inscription, compte, compte supprimé et page 404 défilent jusqu'à leur dernier lien, sans dépasser à droite |
| Adresse inconnue | Réponse 404, titre « Page introuvable · Constellation », Tab puis Entrée placent le focus sur `<main>`, « Retour au ciel » ramène au ciel |

**À savoir : Cache Components.** Le projet active `cacheComponents` (`next.config.ts`). Après une navigation côté client, la page précédente reste dans le document, cachée. Les tests cherchent donc les éléments par rôle (`getByRole`, qui ignore les éléments cachés) ou filtrent les éléments visibles :

```ts
page.getByLabel("Mot de passe").filter({ visible: true })
```

Stabilité : la suite complète (16 tests) a été lancée trois fois de suite en local (`--repeat-each=3`) : 48 exécutions réussies, aucune instable. Les 5 tests ajoutés au lot 9 (petit écran, page 404) ont été lancés de même : 15 exécutions réussies, aucune instable. La suite compte aujourd'hui 38 tests.

## Content-Security-Policy dans le navigateur

`e2e/securite.spec.ts` vérifie, sur le site compilé, que les pages fonctionnent sous leur Content-Security-Policy (détail : [securite-api.md](securite-api.md#8-content-security-policy-et-en-têtes-de-sécurité)). Les violations sont écoutées dès le premier octet de la page (`securitypolicyviolation`, script d'initialisation de Playwright).

| Test | Ce qui est vérifié |
| --- | --- |
| Ciel | `/` chargé, vue en liste, formulaire « Nouveau palier » : politique à nonce et `'strict-dynamic'`, aucune violation |
| Connexion et inscription | `/login`, puis le lien vers `/register` (navigation côté client) : aucune violation |
| Documentation Swagger | `/api/docs` s'affiche et s'ouvre (fichiers chargés depuis jsDelivr) sous sa politique par hash : aucune violation |
| Compte et confidentialité | `/compte`, formulaire de suppression ouvert, puis le lien vers `/confidentialite` : aucune violation |
| Page 404 | `/page-inexistante` répond 404 sous la politique à nonce, sans violation (la page 404 par défaut de Next.js en produisait une) |
| Nonce | Deux chargements de `/login` donnent deux nonces différents |
| Blocage | Un gestionnaire `onclick` injecté ne s'exécute pas et une image d'un autre site est refusée : deux violations signalées |

Le test Swagger dépend du CDN jsDelivr : hors ligne, il échoue sans que le site soit en cause.

## Parcours qui demandent un compte (non automatisés)

Ces parcours écrivent dans une base Supabase. Ils ne se jouent pas sur la preview Vercel d'une pull request, qui n'a pas de Supabase. Avant de fusionner, ils se jouent sur le [Supabase local](environnement-local.md), qui ne demande ni secret ni projet hébergé ; après la fusion, à la main en production, avec un compte de test. Ils ne tournent pas encore dans la CI.

Le 29 décembre 2026, un script temporaire (non versionné) a joué sept d'entre eux dans Chromium, avec `npm run local:dev` : le lien de confirmation a été pris dans l'email intercepté, et la base ne gardait aucune ligne du compte supprimé. Les domaines et le palier de ce compte ont été créés par l'API ; les parcours E2E-C04 à E2E-C07 et E2E-C09, dans l'interface, restent à jouer. Le [cahier de recettes](cahier-de-recettes.md#44-données-dun-compte) les reprend (REC-20 à REC-35).

| N° | Parcours | Étapes | Résultat attendu | Résultat |
| --- | --- | --- | --- | --- |
| E2E-C01 | Inscription | `/register`, email et mot de passe de 8 caractères ou plus, « Inscription », puis lien de l'email de confirmation | Retour sur `/` connecté, ciel vide qui guide vers le premier domaine | Réussi sur le Supabase local (29 décembre 2026) ; production : réussi, déclaré par le propriétaire, le 29 décembre 2026 après 17 h 18 |
| E2E-C02 | Connexion et déconnexion | `/login`, identifiants du compte, « Connexion » ; puis bouton « Déconnexion » du panneau | Ciel du compte affiché ; après déconnexion, retour au ciel de démonstration | Réussi sur le Supabase local (29 décembre 2026) ; constaté en production (essai manuel déclaré par le propriétaire, le 29 décembre 2026 à 12 h 10) |
| E2E-C03 | Identifiants refusés | `/login` avec un mauvais mot de passe | Message d'erreur affiché et annoncé (`role="alert"`), aucune session ouverte | Réussi sur le Supabase local (29 décembre 2026) ; production : essai déclaré par le propriétaire le 1er janvier 2027, date et heure non relevées |
| E2E-C04 | Domaines | Créer un domaine, le renommer, changer sa couleur, le monter ou le descendre (boutons du formulaire), recharger | Les changements sont toujours là après rechargement | À exécuter |
| E2E-C05 | Paliers | Créer un palier, le modifier, saisir une progression, le valider, annuler la validation, le supprimer, en rechargeant entre chaque étape | Chaque état est conservé ; les paliers dépendants changent de statut | À exécuter |
| E2E-C06 | Centres | Créer un centre, y déplacer un domaine, le renommer, le supprimer | Les domaines du centre supprimé reviennent au centre principal | À exécuter |
| E2E-C07 | Placement des centres | Déplacer un centre aux flèches (Tab jusqu'à son cœur), puis à la souris ; recharger ; puis « Ranger automatiquement » | La place est conservée au rechargement ; le rangement automatique la remet à zéro | À exécuter |
| E2E-C08 | Isolement des comptes | Créer un palier avec le compte A, se connecter avec le compte B | Le compte B ne voit aucun palier du compte A (row level security) | Réussi sur le Supabase local (29 décembre 2026) ; production : à exécuter |
| E2E-C09 | Erreur d'enregistrement | Couper le réseau (outils de développement, « Offline »), valider un palier | Le palier revient à son état d'avant, message « Connexion perdue… » | À exécuter |
| E2E-C10 | API REST avec jeton | `POST /api/v1/auth/token` (identifiants du compte), puis `GET /api/v1/sky` avec `Authorization: Bearer …` | Réponse 200 avec le ciel du compte ; sans jeton, 401 | Réussi sur le Supabase local (29 décembre 2026) ; production : à exécuter |
| E2E-C11 | Export des données | « Mon compte », « Exporter mes données », ouvrir le fichier | JSON avec l'email et tout le ciel du compte, identique à `GET /api/v1/sky` | Réussi sur le Supabase local (29 décembre 2026) ; production : réussi, déclaré par le propriétaire, le 29 décembre 2026 |
| E2E-C12 | Suppression du compte | Avec un compte de test, après la migration `0005` : « Mon compte », « Supprimer mon compte », un mauvais mot de passe, puis le bon ; se reconnecter | Refus d'abord, compte intact ; puis « Ton compte est supprimé », connexion refusée, compte absent de *Authentication → Users* et des tables | Réussi sur le Supabase local (29 décembre 2026) ; production : réussi, déclaré par le propriétaire, le 29 décembre 2026 après 17 h 18 |
