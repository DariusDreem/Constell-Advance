# Grille d'audit RGAA 4.1.2

Cette grille passe Constellation au crible des 106 critères du
[RGAA 4.1.2](https://accessibilite.numerique.gouv.fr/methode/criteres-et-tests/), thème par thème.
Chaque critère porte un statut et le constat qui le justifie. Les intitulés sont résumés ; le texte
officiel des critères et de leurs tests est sur le site de la DINUM (lien ci-dessus).

Le RGAA 4.1.2 reprend les critères A et AA du WCAG 2.1 (norme EN 301 549 V2.1.2). Les tests
automatiques du projet visent le WCAG 2.2 A et AA, qui les contient.

- **Date** : 10 et 11 décembre 2026, branche `main` au commit `2e9db75`. **Mise à jour du 11
  décembre 2026 (lot 9)** : les 7 critères non conformes sont repris après la correction des
  défauts D1 à D5, branche `docs/recette`. Ils sont revérifiés par les tests cités dans chaque
  ligne et dans Chromium, aux tailles de fenêtre ci-dessous.
- **Environnement** : build de production (`npm run build`, `next start`), en mode
  démonstration (sans Supabase), dans le navigateur Chromium intégré à l'outil de développement.
  Fenêtres de 1280 × 800, 640 × 400 (équivalent d'un zoom à 200 %), 320 × 640 et 1024 × 256.
- **Outils** : inspection du DOM rendu et de l'arbre d'accessibilité ; tests automatiques du
  projet : audit axe-core (`e2e/accessibilite.spec.ts`, 6 états), parcours au clavier
  (`e2e/parcours.spec.ts`), contrastes (`tests/contrast.test.ts`), règles CSS
  (`tests/styles.test.ts`), composants (`tests/components/*.test.tsx`).
- **Pas fait** : aucun lecteur d'écran, aucun autre navigateur, aucun validateur HTML. Les
  critères qui en dépendent sont marqués **À exécuter**.
- **Légende** : **C** conforme, **NC** non conforme, **NA** non applicable, **À exécuter**
  (jugement ou outil manquant : résultat non constaté).

## Sommaire

- [Échantillon](#échantillon)
- [Résultats](#résultats)
- [Défauts relevés](#défauts-relevés)
- [Remarques](#remarques)
- [Reste à exécuter](#reste-à-exécuter)
- [1. Images](#1-images) · [2. Cadres](#2-cadres) · [3. Couleurs](#3-couleurs) ·
  [4. Multimédia](#4-multimédia) · [5. Tableaux](#5-tableaux) · [6. Liens](#6-liens) ·
  [7. Scripts](#7-scripts) · [8. Éléments obligatoires](#8-éléments-obligatoires) ·
  [9. Structuration](#9-structuration-de-linformation) · [10. Présentation](#10-présentation-de-linformation) ·
  [11. Formulaires](#11-formulaires) · [12. Navigation](#12-navigation) · [13. Consultation](#13-consultation)

## Échantillon

| Réf. | Page ou état | Comment y aller |
| ---- | ------------ | --------------- |
| P1 | Ciel de démonstration (vue « Ciel ») | `/` |
| P2 | Vue en liste | `/`, bouton « Liste » |
| P3 | Fenêtre d'un palier | `/`, Entrée ou clic sur une étoile |
| P4 | Formulaire « Nouveau palier » | `/`, bouton « Nouveau palier » |
| P5 | Éditeurs du panneau (domaine, centre) | `/`, « Ajouter un centre », boutons « Modifier » |
| P6 | Connexion | `/login` |
| P7 | Inscription | `/register` |
| P8 | Page d'erreur 404 | toute adresse inconnue, par exemple `/page-inexistante` |

Hors échantillon : la documentation Swagger (`/api/docs`), outil tiers destiné aux développeurs ;
le ciel d'un compte connecté, qui utilise les mêmes composants que la démonstration (à auditer
avec un vrai compte, voir [Reste à exécuter](#reste-à-exécuter)).

Ajoutées après l'audit, le 26 décembre 2026 : « Mon compte » (`/compte`), « Compte supprimé »
(`/compte/supprime`) et « Confidentialité » (`/confidentialite`). Elles passent l'audit axe et les
parcours au clavier de `e2e/`, mais les 106 critères n'y ont pas été passés à la main : les
résultats ci-dessous ne valent que pour P1 à P8.

## Résultats

| Thème | Critères | C | NC | NA | À exécuter |
| ----- | -------: | -: | -: | -: | ---------: |
| 1. Images | 9 | 5 | 0 | 4 | 0 |
| 2. Cadres | 2 | 0 | 0 | 2 | 0 |
| 3. Couleurs | 3 | 3 | 0 | 0 | 0 |
| 4. Multimédia | 13 | 0 | 0 | 13 | 0 |
| 5. Tableaux | 8 | 0 | 0 | 8 | 0 |
| 6. Liens | 2 | 2 | 0 | 0 | 0 |
| 7. Scripts | 5 | 4 | 0 | 0 | 1 |
| 8. Éléments obligatoires | 10 | 8 | 0 | 1 | 1 |
| 9. Structuration | 4 | 3 | 0 | 1 | 0 |
| 10. Présentation | 14 | 12 | 0 | 0 | 2 |
| 11. Formulaires | 13 | 13 | 0 | 0 | 0 |
| 12. Navigation | 11 | 6 | 0 | 5 | 0 |
| 13. Consultation | 12 | 5 | 0 | 7 | 0 |
| **Total** | **106** | **61** | **0** | **41** | **4** |

Taux de conformité provisoire, sur les critères évalués : 61 / (61 + 0) = **100 %**. Avant la
correction des défauts D1 à D5, il était de 54 / (54 + 7) = 88,5 %. Il sera recalculé une fois
les 4 critères **À exécuter** tranchés : tant qu'ils ne le sont pas, le site ne peut pas se dire
« totalement conforme ». Cette grille est un auto-contrôle : elle ne remplace pas l'audit
d'un tiers, qu'exige la déclaration d'accessibilité.

## Défauts relevés

Ces défauts ont été relevés au lot 8 et corrigés au lot 9. Le registre du
[plan de correction](plan-de-correction.md#3-registre-des-anomalies) donne, pour chacun, la cause,
la correction, le commit et le test de non-régression (anomalies A-11 à A-15). Le tableau garde le
constat d'origine.

| # | Critères | Où | Constat | Correction proposée | Statut |
| - | -------- | -- | ------- | ------------------- | ------ |
| D1 | 10.11 (et 13.8) | P1, P2 à 320 px de large | Les boutons « Liste », « Mettre les animations en pause » et « Nouveau palier » dépassent le bord droit (jusqu'à 346–349 px pour une fenêtre de 320 px) et la page ne défile pas horizontalement (`overflow: hidden`) : le bouton de pause est hors d'atteinte à l'œil. Dans la vue en liste, le bandeau « Ciel de démonstration » recouvre le titre « Liste des paliers » et son résumé. | Barre du haut qui passe à la ligne (ou regroupe ses actions) sous 400 px ; bandeau dans le flux, au-dessus de la liste. Ajouter un test Playwright à 320 px. | Corrigé (A-11) |
| D2 | 13.11 | P4 | Un appui (`pointerdown`) sur le fond sombre ferme le formulaire sans attendre le relâchement, et la saisie est perdue : constaté avec un titre saisi, absent à la réouverture. | Fermer au `click` (appui et relâchement sur le fond), ou demander confirmation quand le formulaire contient une saisie. | Corrigé (A-12) |
| D3 | 10.6 | P1 (bandeau), P6, P7 | Les liens « Créer mon ciel » et « Connexion » / « Inscription » (sous les formulaires) ne se distinguent du texte voisin que par la couleur : contraste lien / texte de 1,31:1 et 2,38:1 (il faut 3:1), graisse 500 contre 400, soulignement au survol seulement. | Souligner ces liens en permanence. | Corrigé (A-13) |
| D4 | 11.1 | P5 | Les champs « Nom du domaine » et « Nom du centre » n'ont pas d'étiquette visible : seulement `aria-label` et un texte indicatif (`placeholder`), qui disparaît dès que le champ est rempli (toujours le cas en modification). | Étiquette visible (`<label>`) ou, à défaut, attribut `title`. | Corrigé (A-14) |
| D5 | 8.7, 9.2, 12.7 | P8 | La page 404 est celle de Next.js par défaut : texte et titre en anglais (« This page could not be found. ») dans un document `lang="fr"`, aucun élément `<main>`, et le lien « Aller au contenu » vise `#contenu`, absent de la page. La console y signale aussi une violation de la CSP : un style inline de cette page, sans nonce, est bloqué (voir [owasp-top-10.md](owasp-top-10.md#a10--mauvaise-gestion-des-conditions-exceptionnelles-mishandling-of-exceptional-conditions)). | `app/not-found.tsx` en français, avec `<main id="contenu">` et un lien vers le ciel ; `app/error.tsx` sur le même modèle. | Corrigé (A-15) |

## Remarques

Points qui ne rendent pas un critère non conforme, mais méritent d'être revus :

- Dans le panneau, les noms longs sont coupés par une ellipse sans moyen d'en lire la fin (à
  1280 × 800, « Professionnel » et le nom du site le sont). Le nom complet reste dans le DOM et
  dans la vue en liste.
- La liste du panneau est plate : les domaines sont au même niveau que leur centre. La
  hiérarchie est dite par l'ordre et le nom « Centre … » de l'élément ; des listes imbriquées la
  diraient mieux (9.3).
- Les compteurs « 7/18 » du panneau sont lus tels quels ; la vue en liste dit « 4 sur 8 paliers
  atteints ».
- Le titre de l'accueil est « Constellation » pour les deux vues ; « Ton ciel · Constellation »
  serait plus précis (8.6).
- Le README annonçait « RGAA 4.1.2 (niveau AA du WCAG 2.2) » : le RGAA 4.1.2 repose sur le
  WCAG 2.1, corrigé dans ce lot.

## Reste à exécuter

| Vérification | Critères | Comment |
| ------------ | -------- | ------- |
| Restitution par lecteur d'écran du ciel, de la liste, des deux fenêtres et des formulaires | 7.1 (et contrôle de 7.5, 11.x) | NVDA + Firefox, VoiceOver + Safari |
| Validité du code HTML rendu | 8.2 | Nu HTML Checker (validator.w3.org/nu) sur le HTML de P1 à P8 |
| Zoom réel à 200 % et zoom du texte seul | 10.4 | Chrome et Firefox (« Zoom texte seulement ») sur P3, P4, P5, P6, P7 |
| Espacement du texte | 10.12 | Bookmarklet d'espacement WCAG sur P2 à P7 |
| Pages « Mon compte », « Compte supprimé » et « Confidentialité » | tous | À la main, comme P1 à P8 |
| Ciel d'un compte connecté (section compte, déconnexion, ciel vide) | tous | Preview Vercel avec un vrai compte |

---

## 1. Images

| Critère | Sujet | Statut | Constat et preuve |
| ------- | ----- | ------ | ----------------- |
| 1.1 | Image porteuse d'information : alternative textuelle | C | Aucun `<img>`. Le ciel (SVG) est un groupe nommé « Constellations de tes paliers », décrit par son mode d'emploi ; chaque étoile est un bouton nommé « titre, statut ». Les icônes des boutons sont masquées (`aria-hidden`), le bouton portant le nom. Audit axe sans erreur (P1 à P4, P6, P7). |
| 1.2 | Image de décoration ignorée | C | Fond étoilé (`<canvas>`) et icônes SVG en `aria-hidden="true"` (17 sur P2). |
| 1.3 | Alternative pertinente | C | Noms des étoiles = titre et statut affichés ; nom du ciel et des boutons-icônes (« Réduire le panneau », « Zoomer », « Recentrer sur tout le ciel ») conformes à leur fonction. |
| 1.4 | CAPTCHA ou image-test identifiable | NA | Aucun CAPTCHA. |
| 1.5 | Accès alternatif au CAPTCHA | NA | Aucun CAPTCHA. |
| 1.6 | Description détaillée si nécessaire | C | Le ciel est une image complexe : sa description détaillée est la vue en liste (bouton « Liste » et lien d'évitement « Aller à la liste des paliers »), et chaque étoile porte son détail en `<desc>`. |
| 1.7 | Description détaillée pertinente | C | La vue en liste donne centre, domaine, statut, importance, objectif chiffré et prérequis : tout ce que disent les formes, les couleurs et les lignes (`lib/constellation/describe.ts`, `tests/describe.test.ts`). |
| 1.8 | Image texte remplacée par du texte stylé | NA | Aucune image texte : les noms du ciel sont des `<text>` SVG, le logo est du texte. |
| 1.9 | Légende d'image correctement reliée | NA | Aucune image légendée. |

## 2. Cadres

| Critère | Sujet | Statut | Constat et preuve |
| ------- | ----- | ------ | ----------------- |
| 2.1 | Cadre avec un titre | NA | Aucun `<iframe>` ni `<frame>`. |
| 2.2 | Titre de cadre pertinent | NA | Idem. |

## 3. Couleurs

| Critère | Sujet | Statut | Constat et preuve |
| ------- | ----- | ------ | ----------------- |
| 3.1 | Information pas donnée par la couleur seule | C | Statut des étoiles dit aussi par la forme (halo des étoiles atteintes, opacité, anneau de progression), par la légende textuelle et par le nom de chaque étoile ; domaines nommés en toutes lettres ; vue choisie signalée par `aria-pressed` et un fond plein ; erreurs écrites. |
| 3.2 | Contraste du texte | C | `tests/contrast.test.ts` calcule chaque texte au point le plus clair du ciel (4,5:1) ; règle `color-contrast` d'axe sans erreur. L'estompage des autres domaines pendant un survol passe sous le seuil, mais la vue en liste offre le même contenu au bon contraste, ce que le critère admet comme mécanisme. |
| 3.3 | Contraste des composants et éléments graphiques | C | Bords des champs, anneau de focus, étoiles à 3:1 au moins (`tests/contrast.test.ts`). Les lignes entre paliers, plus pâles, ont leur équivalent dans la vue en liste (prérequis). |

## 4. Multimédia

| Critère | Sujet | Statut | Constat et preuve |
| ------- | ----- | ------ | ----------------- |
| 4.1 à 4.13 | Transcription, sous-titres, audiodescription, médias non temporels, son automatique, contrôle et compatibilité des médias | NA | Aucun média temporel ni non temporel : pas de `<video>`, `<audio>`, `<object>` ni `<embed>`. Les animations du ciel relèvent du critère 13.8. |

## 5. Tableaux

| Critère | Sujet | Statut | Constat et preuve |
| ------- | ----- | ------ | ----------------- |
| 5.1 à 5.8 | Résumé, titre, en-têtes, association des cellules, tableaux de mise en forme | NA | Aucun tableau (`<table>`, `role="table"` ou `grid`) dans les pages. |

## 6. Liens

| Critère | Sujet | Statut | Constat et preuve |
| ------- | ----- | ------ | ----------------- |
| 6.1 | Lien explicite | C | Liens : « Aller au contenu », « Aller à la liste des paliers », « Constellation, accueil », « Connexion », « Inscription », « Créer mon ciel ». Chacun dit sa destination ; le nom accessible du logo contient son texte visible. |
| 6.2 | Lien avec un intitulé | C | Aucun lien sans nom (inventaire du DOM, règle `link-name` d'axe). |

## 7. Scripts

| Critère | Sujet | Statut | Constat et preuve |
| ------- | ----- | ------ | ----------------- |
| 7.1 | Script compatible avec les technologies d'assistance | **À exécuter** | Rôles et états vérifiés : boutons bascule (`aria-pressed`), formulaire en `role="dialog"` et `aria-modal`, fenêtre d'un palier en `role="dialog"` nommée, étoiles en `role="button"`, groupe de couleurs en `radiogroup`, barre de progression. Axe et les tests de composants passent. Reste la restitution réelle par NVDA et VoiceOver. |
| 7.2 | Alternative au script pertinente | C | Le dessin du ciel a pour alternative la vue en liste, qui donne les mêmes informations et les mêmes actions (ouvrir, valider un palier). |
| 7.3 | Script contrôlable au clavier et à la souris | C | Étoiles (Tab, Entrée), centres (flèches), ordre des domaines (« Monter » / « Descendre »), zoom (boutons) : `e2e/parcours.spec.ts`, `tests/components/Constellation.test.tsx`, `Sidebar.test.tsx`. |
| 7.4 | Changement de contexte signalé ou à l'initiative de l'utilisateur | C | Aucun changement de contexte au focus ou à la saisie ; le passage ciel / liste et les envois de formulaire se font sur un bouton. |
| 7.5 | Messages de statut restitués | C | Modification d'un palier annoncée par une région `role="status"` (« « 10 km » atteint. 1 palier débloqué : … ») ; erreurs en `role="alert"` ; compte créé en `role="status"` (`tests/components/Workspace.test.tsx`, `AuthForm.test.tsx`, `e2e/parcours.spec.ts`). |

## 8. Éléments obligatoires

| Critère | Sujet | Statut | Constat et preuve |
| ------- | ----- | ------ | ----------------- |
| 8.1 | Type de document défini | C | `<!DOCTYPE html>` sur toutes les pages. |
| 8.2 | Code source valide | **À exécuter** | Aucun identifiant en double, aucun `<li>` hors liste (contrôle du DOM de P1). La validation complète par le Nu HTML Checker reste à faire. |
| 8.3 | Langue par défaut présente | C | `<html lang="fr">` (`app/layout.tsx`). |
| 8.4 | Langue par défaut pertinente | C | Contenu en français. |
| 8.5 | Titre de page présent | C | « Constellation », « Connexion · Constellation », « Inscription · Constellation ». |
| 8.6 | Titre de page pertinent | C | Chaque titre nomme la page et le site (voir [Remarques](#remarques) pour l'accueil). |
| 8.7 | Changement de langue signalé | C | P8 : page 404 en français depuis la correction de D5 (`app/not-found.tsx`, `e2e/parcours.spec.ts`). Pages P1 à P7 : aucun passage en langue étrangère. |
| 8.8 | Code de langue valide | C | `fr`. |
| 8.9 | Balises non utilisées à des fins de présentation | C | Aucune balise de présentation (`<b>`, `<i>`, `<font>`…) ; titres, listes et groupes de champs utilisés pour leur sens. |
| 8.10 | Changement du sens de lecture signalé | NA | Aucun contenu lu de droite à gauche. |

## 9. Structuration de l'information

| Critère | Sujet | Statut | Constat et preuve |
| ------- | ----- | ------ | ----------------- |
| 9.1 | Information structurée par des titres | C | P1 : h1 « Ton ciel de paliers » (masqué visuellement), h2 « Centres » ; P2 : h2 « Liste des paliers », h3 par centre, h4 par domaine ; P3 et P4 : h2 du titre de la fenêtre ; P6, P7 : h1. Aucun niveau sauté. |
| 9.2 | Structure du document cohérente | C | P1 à P4 : `<header>` du panneau, `<nav>` « Centres et domaines », `<main id="contenu">` unique. P6, P7 : `<main id="contenu">` unique, le logo fait partie de la carte du formulaire (pas de zone d'en-tête distincte). P8 : `<main id="contenu">` unique depuis la correction de D5 (`tests/components/StatusPages.test.tsx`). |
| 9.3 | Listes correctement structurées | C | Panneau, légende et vue en liste en `<ul>` / `<li>` ; aucun `<li>` hors liste. Voir [Remarques](#remarques) sur la liste plate du panneau. |
| 9.4 | Citations correctement indiquées | NA | Aucune citation. |

## 10. Présentation de l'information

| Critère | Sujet | Statut | Constat et preuve |
| ------- | ----- | ------ | ----------------- |
| 10.1 | Feuilles de styles pour la présentation | C | Présentation par CSS (Tailwind, `app/globals.css`) ; aucun attribut de présentation HTML. |
| 10.2 | Contenu visible présent sans CSS | C | Feuilles de style désactivées sur P1 : tout le texte (panneau, bandeau, noms du ciel, légende) reste dans la page. |
| 10.3 | Information compréhensible sans CSS | C | Sans CSS, l'ordre du DOM reste logique : liens d'évitement, logo, centres et domaines, connexion, titre, bandeau, vues, ciel, légende. |
| 10.4 | Texte lisible à 200 % | **À exécuter** | À 640 × 400 (1280 × 800 zoomé à 200 %), P1 ne perd rien : panneau replié par défaut, aucun élément hors de la fenêtre. Restent le zoom réel et le zoom du texte seul sur P3 à P7. |
| 10.5 | Couleurs de police et de fond déclarées ensemble | C | `body` déclare fond et couleur (`app/globals.css`) ; les composants qui changent l'un changent l'autre. Mode contraste élevé géré (`@media (forced-colors: active)`). |
| 10.6 | Lien visible par rapport au texte environnant | C | Liens du texte soulignés en permanence (classe `.link`, `tests/styles.test.ts`) ; avant la correction de D3, ils n'étaient repérés que par la couleur (1,31:1 et 2,38:1). |
| 10.7 | Focus visible | C | Anneau `#c4b5fd` (8,5:1 sur le ciel) sur tout élément focalisable, cercle propre aux étoiles (`tests/styles.test.ts`, `tests/contrast.test.ts`, `e2e/parcours.spec.ts`). |
| 10.8 | Contenus cachés destinés à être ignorés | C | Seuls le fond étoilé et les icônes sont cachés aux technologies d'assistance ; les boutons « Modifier » du panneau sont transparents (`opacity: 0`) mais restent atteignables et apparaissent au focus. |
| 10.9 | Information pas donnée par la forme, la taille ou la position seules | C | La taille des étoiles (palier majeur) et leur position (domaine) sont dites dans leur description et dans la vue en liste. |
| 10.10 | Idem, pour chaque type de contenu | C | Mêmes alternatives. |
| 10.11 | Pas de défilement à 320 px de large ou 256 px de haut | C | À 1024 × 256 : rien ne sort de la fenêtre (le panneau défile en interne). À 320 × 640 : P6 et P7 conformes ; P1 et P2 conformes depuis la correction de D1 : rien ne dépasse à droite et la liste commence sous la barre d'outils (`e2e/parcours.spec.ts`, « petit écran »). |
| 10.12 | Espacement du texte sans perte | **À exécuter** | Espacements du WCAG (interligne 1,5, lettres 0,12 em, mots 0,16 em, paragraphes 2 em) appliqués à P1 en 1280 × 800 : aucune nouvelle troncature. Restent P2 à P7. |
| 10.13 | Contenus additionnels au survol ou au focus contrôlables | C | Seules des infobulles natives (`title`), gérées par le navigateur ; les boutons révélés au survol ne masquent aucun contenu. |
| 10.14 | Contenus additionnels CSS accessibles au clavier et au pointeur | C | Boutons du panneau révélés au survol **et** au focus (`.group:focus-within .reveal-on-hover`), toujours visibles sur écran tactile (`tests/styles.test.ts`, `tests/components/Sidebar.test.tsx`). |

## 11. Formulaires

| Critère | Sujet | Statut | Constat et preuve |
| ------- | ----- | ------ | ----------------- |
| 11.1 | Champ avec une étiquette | C | P4, P6, P7 : chaque champ a son `<label>` (36 champs dans P4, aucun sans nom). P5 : « Nom du domaine » et « Nom du centre » ont une étiquette visible depuis la correction de D4 (`tests/components/DomainEditor.test.tsx`, `HubEditor.test.tsx`). |
| 11.2 | Étiquette pertinente | C | « Email », « Mot de passe », « Titre », « Description (facultatif) », « Domaine », « Importance »… |
| 11.3 | Étiquettes cohérentes entre pages | C | « Email » et « Mot de passe » identiques sur P6 et P7. |
| 11.4 | Étiquette accolée au champ | C | Étiquettes placées au-dessus du champ, dans le même `<label>`. |
| 11.5 | Champs de même nature regroupés | C | « Importance » (deux choix) et « Prérequis » en `<fieldset>`. |
| 11.6 | Regroupement avec une légende | C | `<legend>` « Importance » et « Prérequis (facultatif) » ; couleurs d'un domaine en `radiogroup` nommé « Couleur du domaine ». |
| 11.7 | Légende pertinente | C | Idem. |
| 11.8 | Items d'une liste de choix regroupés | C | Listes courtes, de même nature (domaines, centres) : pas de regroupement nécessaire. |
| 11.9 | Intitulé de bouton pertinent | C | « Connexion », « Inscription », « Créer le palier », « Annuler », « Fermer », « Supprimer ce palier »… |
| 11.10 | Contrôle de saisie pertinent | C | Champs obligatoires en `required`, facultatifs marqués « (facultatif) » ; consigne « 8 caractères minimum. » reliée au champ (`aria-describedby`) ; erreurs en `role="alert"` qui nomment le champ (« Donne un titre au palier. »). |
| 11.11 | Suggestions de correction | C | Messages qui disent quoi faire : « 80 caractères maximum. », « Entre un email valide et un mot de passe d'au moins 8 caractères. » |
| 11.12 | Données modifiables ou confirmées avant une action à conséquence | C | Suppression d'un palier, d'un domaine ou d'un centre confirmée par une seconde action (« Supprimer ? ») ; inscription confirmée par le lien envoyé par email ; chaque palier reste modifiable. |
| 11.13 | Finalité des champs identifiable (`autocomplete`) | C | `autocomplete="email"`, `current-password` (P6), `new-password` (P7). |

## 12. Navigation

| Critère | Sujet | Statut | Constat et preuve |
| ------- | ----- | ------ | ----------------- |
| 12.1 | Deux systèmes de navigation | NA | Cas particulier prévu par le critère : site de très peu de pages (accueil, connexion, inscription, compte, confidentialité), toutes atteignables depuis l'accueil. |
| 12.2 | Menus et navigation toujours à la même place | C | Connexion et inscription ont la même mise en page (logo en tête de la carte) ; le panneau de navigation n'existe que sur l'accueil, la seule page qui en a besoin. |
| 12.3 | Plan du site pertinent | NA | Pas de plan du site (12.1 sans objet). |
| 12.4 | Accès au plan du site | NA | Idem. |
| 12.5 | Accès au moteur de recherche | NA | Pas de moteur de recherche. |
| 12.6 | Zones de regroupement atteignables ou évitables | C | Régions `<aside>`, `<nav>`, `<main>` et lien d'évitement. |
| 12.7 | Lien d'évitement vers le contenu principal | C | P1 à P8 : « Aller au contenu » mène à `<main id="contenu">` (`e2e/parcours.spec.ts`) ; P8 depuis la correction de D5. |
| 12.8 | Ordre de tabulation cohérent | C | Ordre du DOM, aucun `tabindex` positif ; focus retenu dans le formulaire et rendu à l'élément d'origine (`components/useModalFocus.ts`, `e2e/parcours.spec.ts`). |
| 12.9 | Pas de piège au clavier | C | On sort de chaque fenêtre par Échap, « Fermer » ou « Annuler » (tests de composants, `e2e/parcours.spec.ts`). |
| 12.10 | Raccourcis à touche unique contrôlables | NA | Aucun raccourci à touche unique : seuls Échap, Tab et les flèches sur l'élément qui a le focus. |
| 12.11 | Contenus additionnels atteignables au clavier | C | Boutons révélés au survol atteignables au Tab (10.14). |

## 13. Consultation

| Critère | Sujet | Statut | Constat et preuve |
| ------- | ----- | ------ | ----------------- |
| 13.1 | Contrôle des limites de temps | NA | Aucune limite de temps ni rafraîchissement automatique ; les messages ne disparaissent pas seuls. |
| 13.2 | Pas de nouvelle fenêtre sans action de l'utilisateur | NA | Aucune nouvelle fenêtre (`target="_blank"`, `window.open`). |
| 13.3 | Documents bureautiques accessibles | NA | Aucun document à télécharger. |
| 13.4 | Version accessible du document | NA | Idem. |
| 13.5 | Alternative aux contenus cryptiques | NA | Aucun art ASCII, émoticône ni syntaxe cryptique (voir [Remarques](#remarques) sur les compteurs). |
| 13.6 | Alternative pertinente aux contenus cryptiques | NA | Idem. |
| 13.7 | Flashs et changements de luminosité | C | Scintillement des halos sur 5 secondes, bien en dessous de trois éclairs par seconde. |
| 13.8 | Contenus en mouvement contrôlables | C | Bouton « Mettre les animations en pause », retenu entre les visites, et respect de `prefers-reduced-motion` (`e2e/parcours.spec.ts`, `tests/components/AnimationToggle.test.tsx`, `MotionProvider.test.tsx`). Le bouton est hors écran à 320 px : traité en 10.11 (D1). |
| 13.9 | Pas d'orientation imposée | C | Aucune règle ni manifeste ne bloque l'orientation. |
| 13.10 | Alternative aux gestes complexes | C | Pincer ou glisser pour zoomer et déplacer le ciel : boutons « Zoomer », « Dézoomer », « Recentrer » ; glisser un centre : flèches ; glisser un domaine : « Monter » / « Descendre ». |
| 13.11 | Actions au pointeur annulables | C | Le fond du formulaire d'un palier ne le ferme qu'au relâchement, si l'appui a eu lieu sur le fond, et jamais après une saisie (correction de D2, `tests/components/StarForm.test.tsx`). Ailleurs, les actions se déclenchent au relâchement (boutons natifs) ; le glisser d'un centre commence à l'appui mais ne s'applique qu'au relâchement. |
| 13.12 | Pas de fonction déclenchée par le mouvement de l'appareil | NA | Aucune. |
