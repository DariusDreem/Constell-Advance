# Environnement de test local

Les parcours avec un compte (inscription, données, export, suppression) demandent Supabase. Les
previews Vercel n'en ont pas : elles montrent le site en démonstration. Les relier à la base de
production serait risqué, car du code pas encore relu y toucherait de vraies données.

Cet environnement fait donc tourner **Supabase sur ta machine**, dans Docker : la même
authentification et la même base, avec les migrations du dépôt, sans compte Supabase ni secret.

| Environnement | Supabase | Ce qu'on y vérifie |
| ------------- | -------- | ------------------ |
| Local (`npm run local:dev`) | Local, dans Docker | Les parcours avec un compte, avant de fusionner |
| Preview Vercel | Aucun (démonstration) | L'affichage et le build de chaque pull request |
| Production | Projet hébergé | Une vérification finale, avec un compte de test |

## 1. Prérequis

- **Docker Desktop**, démarré. Supabase recommande 7 Go de mémoire pour tous ses services ; ceux
  que le site n'utilise pas sont désactivés ici.
- **Node.js** : la version de la CI (22).
- Une connexion au premier lancement, pour télécharger les images (environ 5,5 Go sur le disque, une
  dizaine de minutes).

## 2. Lancer

```bash
npm run local:start   # démarre Supabase ; la première fois, joue les migrations
npm run local:dev     # démarre le site sur http://localhost:3000, relié au Supabase local
```

| Adresse | Contenu |
| ------- | ------- |
| http://localhost:3000 | Le site |
| http://localhost:54324 | Tous les emails envoyés, quelle que soit l'adresse : aucun ne part vraiment |
| http://localhost:54323 | La console Supabase : comptes, tables, SQL |

```bash
npm run local:reset   # vide la base, comptes compris, et rejoue les migrations
npm run local:stop    # arrête Supabase ; les données sont gardées
```

`local:dev` passe l'adresse locale au site par ses variables d'environnement, qui priment sur
`.env.local`. Ce fichier n'est ni lu par le script, ni modifié, et `npm run dev` garde son
comportement habituel.

## 3. Essayer une inscription

1. Ouvrir http://localhost:3000/register, avec une adresse inventée (`test@exemple.fr`).
2. Ouvrir http://localhost:54324 : l'email de confirmation y est. Cliquer sur son lien.
3. Le site s'ouvre, connecté, sur un ciel vide.

Les parcours à jouer sont dans
[tests-de-bout-en-bout.md](tests-de-bout-en-bout.md#parcours-qui-demandent-un-compte-non-automatisés).

## 4. Réglages

`supabase/config.jsonc` reprend les réglages demandés au projet hébergé
([deploiement.md §3](deploiement.md#3-régler-lauthentification-supabase)) : email à confirmer, jeton
d'une heure, mot de passe de 8 caractères au moins, retour sur `/auth/callback`.

Les clés du Supabase local sont les mêmes sur toutes les machines, et ses ports répondent aussi au
réseau local : n'y mettre aucune vraie donnée, et lancer `local:stop` sur un réseau public.

La version de l'outil Supabase est fixée dans `scripts/supabase-local.mjs`. Dependabot ne la suit
pas : la changer à la main, puis relancer `local:start`.

## 5. Ce que cet environnement ne prouve pas

- **L'envoi réel des emails.** Ici, tout email arrive. En production, le service par défaut de
  Supabase [n'écrit qu'aux membres de l'organisation](https://supabase.com/docs/guides/auth/auth-smtp).
- **Les réglages du projet hébergé** : ils se relèvent dans son tableau de bord
  ([deploiement.md §8](deploiement.md#8-réglages-à-relever)).
- **Les migrations passées en production** : ici, toutes celles du dépôt le sont toujours.
- **Le site compilé** : `local:dev` lance le serveur de développement, sans `Secure` sur les cookies.

## 6. Problèmes fréquents

| Message | Que faire |
| ------- | --------- |
| « Docker ne répond pas… » | Lancer Docker Desktop, attendre qu'il soit prêt, recommencer |
| « Le Supabase local ne tourne pas… » | `npm run local:start` |
| Le port 3000, 54321, 54322, 54323 ou 54324 est déjà pris | Arrêter le programme qui l'utilise |
| Une nouvelle migration n'est pas prise en compte | `npm run local:reset` : la base est vidée |
