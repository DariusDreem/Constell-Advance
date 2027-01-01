# Requêtes de refus, à lancer à la main

Ces fichiers enregistrent les requêtes qui vérifient à la main les refus de l'API, contre un vrai
déploiement avec Supabase :

| Fichier                                              | Refus vérifié                                   | Réponse attendue |
| ---------------------------------------------------- | ----------------------------------------------- | ---------------- |
| [`1-sans-jeton.http`](1-sans-jeton.http)             | Sans jeton, jeton mal formé, non signé, signé en HS256, d'une clé inconnue, altéré | 401 (en production, 403 de Vercel pour le jeton non signé) |
| [`2-mauvais-role.http`](2-mauvais-role.http)         | Jeton `sky:read` qui écrit, rôle `anon`, scope inconnu, Supabase appelé directement | 403, 401, 400 |
| [`3-objet-d-un-autre.http`](3-objet-d-un-autre.http) | Bob vise le centre, le domaine et le palier d'Alice, par chaque opération protégée | 404 (400 ou 409 pour une création qui les cite) |

Chaque requête annonce son résultat sur sa ligne `# Attendu :`. Une requête témoin montre aussi
que la même demande, faite correctement, passe (1.9, 2.2, 3.24, 3.25) : les refus viennent bien des
contrôles et pas d'une requête mal écrite.

Client : **VS Code** avec l'extension **REST Client** (`humao.rest-client`). Les fichiers
utilisent ses requêtes nommées (`# @name alice`, puis `{{alice.response.body.$.access_token}}`),
que le client HTTP de JetBrains ne lit pas.

## Préparer

1. Choisir le site visé : la production (https://constell-advance.vercel.app), qui est publique.
   Les previews Vercel ne conviennent pas : elles n'ont pas de Supabase, et l'API y répond 503.
   Une preview reliée à un Supabase demanderait aussi `VERCEL_BYPASS` (étape 3). Sur ce site,
   créer **deux comptes de test**, Alice et Bob, et confirmer leur email. Pas vos vrais comptes :
   le fichier 3 crée puis supprime un centre, un domaine et un palier dans le ciel d'Alice.
2. La migration `0004_token_scopes.sql` doit être exécutée dans Supabase : sans elle, un jeton
   `sky:read` ne peut pas être émis (2.1 répond 503).
3. Créer le fichier `http/.env`, que `.gitignore` exclut déjà (`.env*`), avec ces lignes :

   ```dotenv
   BASE_URL=https://constell-advance.vercel.app
   ALICE_EMAIL=
   ALICE_PASSWORD=
   BOB_EMAIL=
   BOB_PASSWORD=
   SUPABASE_URL=https://<projet>.supabase.co
   SUPABASE_ANON_KEY=
   VERCEL_BYPASS=
   ```

   - Les mots de passe sont insérés dans un corps JSON : ils ne doivent contenir ni `"` ni `\`.
   - `SUPABASE_ANON_KEY` est la clé **publique** du projet (anon ou publishable), celle que le
     navigateur reçoit déjà. Jamais la clé `service_role`.
   - `VERCEL_BYPASS` reste vide pour la production. Pour une preview, protégée par Vercel
     (*Deployment Protection*), y mettre le secret de *Protection Bypass for Automation*.
4. Vérifier que `git status` ne liste pas `http/.env`.

## Lancer

Ouvrir un fichier dans VS Code et cliquer sur **Send Request** au-dessus de chaque requête, dans
l'ordre : les requêtes suivantes reprennent les jetons et les identifiants obtenus par les
premières. Les trois fichiers sont indépendants.

- **Un 401 de l'API** est un JSON (`application/problem+json`) avec l'en-tête
  `WWW-Authenticate: Bearer realm="constellation"`. Une page HTML « Vercel Authentication » est
  un refus de Vercel, avant l'API : renseigner `VERCEL_BYPASS`.
- **Un 403 « Forbidden » en texte brut**, sans `WWW-Authenticate`, vient aussi de Vercel et non
  de l'API : c'est la réponse de la production au JWT non signé de la requête 1.6.
- **Journal** : les refus 401 et 403 apparaissent dans les journaux de la fonction sur Vercel
  (*Logs*), en JSON avec `"type":"security"` : `api.unauthenticated` pour les 401,
  `api.scope_refused` pour les 403, `auth.token.refused` pour une demande de jeton refusée.
  Aucun jeton ni mot de passe n'y figure.
- **Historique** : REST Client garde l'historique des requêtes envoyées, en-têtes
  `Authorization` compris. Les jetons expirent avec la durée de vie des JWT du projet (une heure
  au plus : le serveur refuse un jeton émis pour plus longtemps) ; la commande *Rest Client: Clear Request History* efface cet historique.

## Vérifié automatiquement

`tests/security/http-requests.test.ts` lance ces trois fichiers tels quels contre les vraies
routes de l'API, avec la base simulée en mémoire et un Supabase Auth simulé : chaque requête doit
obtenir le statut de sa ligne `# Attendu :` et les champs JSON qu'elle cite. Le test vérifie
aussi que le fichier 3 vise chacune des opérations protégées du contrat, et que les fichiers ne
contiennent ni jeton ni mot de passe. Seule la 2.10, qui appelle Supabase directement, n'est pas
lancée par le test.

Ce test ne remplace pas le passage à la main : la vérification des vrais jetons (ES256, `iss`,
`aud`), la row level security et la migration 0004 ne se constatent que sur le projet Supabase
réel.

## Résultats

### En production, sans compte (2026-12-11)

Les requêtes du fichier 1 qui ne demandent pas de compte ont été envoyées à
https://constell-advance.vercel.app depuis le navigateur intégré à l'outil de développement
(`fetch`, sans cookie), avec les mêmes méthodes, chemins, en-têtes et corps que le fichier.

| Requêtes      | Attendu                                                    | Obtenu                                                                    |
| ------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------- |
| 1.1, 1.2, 1.3 | 401 avec `WWW-Authenticate: Bearer realm="constellation"`  | 401, `application/problem+json`, avec cet en-tête                         |
| 1.4, 1.5      | 401                                                        | 401, `application/problem+json`, avec cet en-tête                         |
| 1.6           | 401 de l'API, ou 403 de Vercel avant l'API                 | 403 « Forbidden » en `text/plain`, sans `WWW-Authenticate` : Vercel a refusé la requête avant l'API (trois essais sur trois) |
| 1.10          | 200                                                        | 200, `application/json`                                                   |
| 1.11          | 401 : l'algorithme `HS256` est refusé                      | 401, `application/problem+json`, avec cet en-tête                         |
| 1.12          | 401 ; 503 si les clés publiques sont injoignables          | 401 : le serveur a lu les clés publiques du projet depuis Vercel          |

### Avec deux comptes de test

| Fichier                   | Requêtes   | Attendu                                                         | Obtenu        |
| ------------------------- | ---------- | --------------------------------------------------------------- | ------------- |
| `1-sans-jeton.http`       | 1.7, 1.9   | 200 : un vrai jeton du projet est accepté (`iss`, `aud`, signature) | **À exécuter** |
| `1-sans-jeton.http`       | 1.8        | 401 : signature altérée                                         | **À exécuter** |
| `2-mauvais-role.http`     | 2.3, 2.4, 2.5, 2.7 | 403 `insufficient_scope`                                | **À exécuter** |
| `2-mauvais-role.http`     | 2.6        | 200, `"scope": "sky:read"` malgré la demande d'écriture         | **À exécuter** |
| `2-mauvais-role.http`     | 2.8, 2.9   | 400 `invalid_scope`, 401                                        | **À exécuter** |
| `2-mauvais-role.http`     | 2.10       | 403, code `42501` : la base refuse l'écriture                   | **À exécuter** |
| `3-objet-d-un-autre.http` | 3.7 à 3.16, 3.18 | 404                                                       | **À exécuter** |
| `3-objet-d-un-autre.http` | 3.19 à 3.21 | 400, 400, 409                                                  | **À exécuter** |
| `3-objet-d-un-autre.http` | 3.22 à 3.25 | 200, sans les objets d'Alice pour Bob ; objets d'Alice intacts | **À exécuter** |
| `3-objet-d-un-autre.http` | 3.28 à 3.30 | 204 ; puis 400 `invalid_grant` au renouvellement ; puis 200 tant que le jeton d'accès n'a pas expiré | **À exécuter** |
