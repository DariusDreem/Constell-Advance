# Manuel d'utilisation

Constellation suit tes progrès comme un ciel d'étoiles : toi au centre, une branche par
**domaine** (sport, création, finances…), une étoile par **palier**. Une étoile s'allume quand
tu atteins le palier, et un palier se débloque quand ses **prérequis** sont atteints, comme dans
un arbre de compétences.

Adresse : https://constell-advance.vercel.app

La [section 8](#8-utiliser-lapi) s'adresse aux développeurs qui veulent lire ou modifier leur
ciel depuis une appli ou un script.

## Sommaire

- [1. Découvrir sans compte](#1-découvrir-sans-compte)
- [2. Créer un compte et se connecter](#2-créer-un-compte-et-se-connecter)
- [3. Lire le ciel](#3-lire-le-ciel)
- [4. Organiser ses domaines et ses centres](#4-organiser-ses-domaines-et-ses-centres)
- [5. Créer et faire avancer ses paliers](#5-créer-et-faire-avancer-ses-paliers)
- [6. Utiliser le clavier, un lecteur d'écran ou moins d'animations](#6-utiliser-le-clavier-un-lecteur-décran-ou-moins-danimations)
- [7. Messages et problèmes fréquents](#7-messages-et-problèmes-fréquents)
- [8. Utiliser l'API](#8-utiliser-lapi)

## 1. Découvrir sans compte

Sans compte, le site affiche un **ciel de démonstration**, signalé en haut de l'écran par
« Ciel de démonstration » et « Explore librement : rien n'est enregistré. ». Tout y fonctionne :
créer, modifier, valider, supprimer. Mais rien n'est gardé : un rechargement de la page rend le
ciel d'origine. Le lien **Créer mon ciel**, à côté, mène à l'inscription.

## 2. Créer un compte et se connecter

1. En bas du panneau de gauche, bouton **Connexion**, puis le lien vers l'inscription
   (page `/register`).
2. Saisir un email et un mot de passe de **8 caractères au moins**. Le mot de passe est limité à
   72 octets : une lettre accentuée en compte deux.
3. Ouvrir le lien reçu par email. Il ramène sur le site, connecté, devant un ciel vide.
4. Les fois suivantes, se connecter sur `/login`.

Le bouton **Déconnexion**, au même endroit, ferme la session ; le site revient au ciel de
démonstration.

### Récupérer ses données ou supprimer son compte

En bas du panneau de gauche, **Mon compte** ouvre la page `/compte` :

- **Exporter mes données** enregistre un fichier `constellation-AAAA-MM-JJ.json` avec l'email,
  l'identifiant et tout le ciel : centres, domaines, paliers et leurs liens ;
- **Supprimer mon compte** demande le mot de passe, puis **Supprimer définitivement** efface le
  compte et tout son ciel. C'est immédiat et sans retour : exporter d'abord ses données si on veut
  les garder.

La page **Confidentialité**, liée au même endroit et sous les formulaires de connexion, dit ce que
le site garde, où, combien de temps, et à qui écrire.

## 3. Lire le ciel

| Élément | Ce qu'il représente |
| ------- | ------------------- |
| Le cœur, au centre d'une constellation | Un **centre** : « Principal » au départ, d'autres si tu en crées |
| Une branche colorée | Un **domaine** ; le premier pointe vers le haut, les suivants tournent dans le sens des aiguilles d'une montre |
| Une étoile | Un **palier** ; une grande étoile est un palier majeur |
| Un fil entre deux étoiles | Un **prérequis** : l'étoile la plus éloignée du centre dépend de l'autre |

Chaque palier a un statut, rappelé par la légende en bas de l'écran :

| Statut | Signification | Ce qu'on peut faire |
| ------ | ------------- | ------------------- |
| **Atteinte** | Le palier est validé, avec sa date | L'annuler, si aucun palier atteint n'en dépend |
| **Accessible** | Tous ses prérequis sont atteints | Le valider |
| **Verrouillée** | Il manque au moins un prérequis | Atteindre d'abord les prérequis cités dans sa fenêtre |

Le ciel se déplace en le faisant glisser et se zoome à la molette. Un clic sur un centre (dans le
ciel ou dans le panneau) zoome sur sa constellation. Les boutons **Ciel** et **Liste**, en haut
à droite, remplacent le dessin par une liste des paliers, rangés par centre et par domaine, avec
leur statut. Le choix est gardé par le navigateur.

## 4. Organiser ses domaines et ses centres

Le panneau de gauche se replie et se déplie avec le bouton **Réduire le panneau** / **Déployer le
panneau**.

**Domaines**

| Action | Comment |
| ------ | ------- |
| Créer | Bouton **Ajouter un domaine** (+) : un nom de 40 caractères au plus, une couleur |
| Renommer, changer la couleur ou le centre | Bouton crayon **Modifier, ou changer d'ordre** du domaine |
| Changer l'ordre | Faire glisser le domaine dans le panneau, ou boutons **Monter le domaine** / **Descendre le domaine** de son formulaire |
| Supprimer | Bouton **Supprimer le domaine**, puis confirmer : **les paliers de ce domaine sont supprimés aussi** |

**Centres** : pour séparer des parties de sa vie (« Vie pro », « Santé »…), chacune avec ses
domaines.

| Action | Comment |
| ------ | ------- |
| Créer | Bouton **Ajouter un centre**, puis un nom |
| Y ranger un domaine | Dans le formulaire du domaine, choisir le centre |
| Déplacer dans le ciel | Faire glisser son cœur ; au clavier, sélectionner le cœur avec Tab, puis les flèches. La place est gardée. |
| Revenir au rangement automatique | Bouton **Ranger automatiquement les centres** |
| Supprimer | Bouton **Supprimer le centre** : ses domaines et leurs paliers retournent autour du centre principal, rien n'est perdu |

## 5. Créer et faire avancer ses paliers

**Créer un palier** : bouton **Nouveau palier** en haut à droite (il faut d'abord un domaine),
ou **Palier suivant** dans la fenêtre d'un palier (le nouveau palier dépend alors de celui-ci).

| Champ | Règle |
| ----- | ----- |
| Titre | Obligatoire, 80 caractères au plus |
| Description | Facultative, 2 000 caractères au plus |
| Domaine, second domaine | Le second, facultatif, lie l'étoile à une autre branche : elle se place sur leur frontière si les deux branches sont voisines |
| Importance | **Palier** (étoile discrète) ou **Palier majeur** (grande étoile) |
| Objectif chiffré | Facultatif : une valeur cible et une unité (12 caractères au plus), par exemple 21 km |
| Prérequis | Facultatifs : les paliers à atteindre avant celui-ci. Une case grisée dit pourquoi elle ne peut pas être cochée (par exemple « en dépend déjà », qui créerait une boucle). |

**Dans la fenêtre d'un palier** (clic sur son étoile) :

| Bouton | Effet |
| ------ | ----- |
| **Valider ce palier** | Le palier devient atteint ; ceux qui en dépendent peuvent se débloquer |
| **Annuler la validation** | Possible seulement si aucun palier atteint n'en dépend ; sinon la fenêtre dit lesquels annuler d'abord |
| **Mettre à jour** | Enregistre la valeur actuelle d'un objectif chiffré ; la barre de progression suit |
| **Palier suivant** | Crée un palier qui dépend de celui-ci |
| **Modifier** | Rouvre le formulaire |
| **Supprimer** | Demande une confirmation (**Supprimer ?**), puis supprime le palier et ses liens |

Les listes **Prérequis** et **Débloque** de la fenêtre mènent aux paliers voisins.

## 6. Utiliser le clavier, un lecteur d'écran ou moins d'animations

| Besoin | Comment |
| ------ | ------- |
| Aller droit au contenu | Premier Tab de la page : lien **Aller au contenu** ; sur l'accueil, aussi **Aller à la liste des paliers** |
| Ouvrir un palier | Tab jusqu'à l'étoile, puis Entrée |
| Fermer une fenêtre | Échap ; le focus revient sur l'étoile |
| Suivre les changements | Chaque création, validation ou suppression est annoncée au lecteur d'écran |
| Lire le ciel en texte | Vue **Liste** |
| Arrêter les animations | Bouton **Mettre les animations en pause** (puis **Relancer les animations**) ; le choix est gardé par le navigateur |
| Moins de mouvement en général | Le réglage « réduire les animations » du système est respecté : fond immobile, zooms instantanés |

Ce qui a été vérifié et ce qui reste à vérifier : [grille RGAA](grille-rgaa.md).

## 7. Messages et problèmes fréquents

| Message | Cause | Que faire |
| ------- | ----- | --------- |
| « Ton email n'est pas encore confirmé : ouvre le lien reçu à l'inscription. » | Le lien de l'email n'a pas été ouvert | Ouvrir le lien, puis se reconnecter |
| « Le site ne peut pas encore envoyer l'email de confirmation à cette adresse. … » | Le service d'email du site n'accepte pas cette adresse | Écrire au responsable du site (page **Confidentialité**) |
| « Le site a envoyé trop d'emails en peu de temps. … » | La limite d'emails par heure est atteinte | Réessayer dans une heure |
| « Ce palier est verrouillé : atteins d'abord ses prérequis. » | Un prérequis n'est pas atteint | Valider d'abord les paliers cités |
| « Ces prérequis créeraient une boucle entre les paliers. » | A dépendrait de B qui dépend déjà de A | Retirer l'un des prérequis |
| « Connexion perdue : la modification n'a pas été enregistrée. » | Le réseau a coupé pendant l'enregistrement | Le ciel est revenu à son état réel ; refaire la modification |
| « Mot de passe incorrect : rien n'a été supprimé. » | Le mot de passe tapé pour supprimer le compte n'est pas le bon | Le retaper ; le compte est intact |
| « Export incomplet : … » | Une partie du ciel n'a pas pu être lue | Réessayer ; si le message revient, le signaler |
| La page de connexion dit que les comptes ne sont pas configurés | Le site tourne sans base (mode démonstration) | Rien à faire côté visiteur ; voir le [manuel de déploiement](deploiement.md) |

Un défaut à signaler : ouvrir une issue « Bogue » sur le dépôt GitHub. Son traitement suit le
[plan de correction](plan-de-correction.md).

## 8. Utiliser l'API

L'API REST `/api/v1` donne accès au même ciel, avec les mêmes règles. Sa documentation
interactive est sur https://constell-advance.vercel.app/api/docs et son contrat OpenAPI sur
`/api/v1/openapi.json`.

1. Créer un compte sur le site (section 2).
2. Demander un jeton :

   ```bash
   curl -X POST https://constell-advance.vercel.app/api/v1/auth/token \
     -H "Content-Type: application/x-www-form-urlencoded" \
     --data-urlencode "grant_type=password" \
     --data-urlencode "username=<email>" \
     --data-urlencode "password=<mot de passe>"
   ```

   Ajouter `--data-urlencode "scope=sky:read"` pour un jeton qui ne peut que lire.
3. Envoyer le jeton dans l'en-tête `Authorization: Bearer <access_token>` ; il vaut une heure.
   Le `refresh_token` en donne un nouveau (`grant_type=refresh_token`).
4. En fin d'usage, `POST /api/v1/auth/logout` ferme la session : le `refresh_token` ne sert plus.

Les ressources, les codes d'erreur et un exemple complet sont dans le
[README, API REST](../README.md#api-rest) ; les droits et les scopes dans
[securite-api.md](securite-api.md#6-rôles-et-droits).
