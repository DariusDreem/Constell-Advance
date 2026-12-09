# Changelog

Toutes les évolutions notables de Constellation sont consignées ici.
Format : [Keep a Changelog](https://keepachangelog.com/fr/1.1.0/) ; versions : [SemVer](https://semver.org/lang/fr/).

## [Non publié]

### Ajouté

- Intégration continue GitHub Actions : lint, vérification des types, tests et seuil de couverture à chaque pull request.
- Mises à jour Dependabot hebdomadaires (npm et GitHub Actions).
- Modèles d'issue « Bogue » et de pull request.
- Script `npm run test:coverage` et rapport de couverture (Cobertura et HTML).

## [1.0.0] - 2026-12-08

### Ajouté

- Suivi de progression en constellation : domaines, paliers (étoiles), prérequis, statuts atteint, accessible et verrouillé.
- Comptes utilisateurs Supabase, avec ciel de démonstration sans compte.
- Plusieurs centres de domaines, déplaçables dans le ciel, et rangement automatique (#2).
- API REST `/api/v1`, documentation interactive Swagger UI et document OpenAPI 3.1 (#3).

### Corrigé

- Placement des étoiles et chevauchement des liens entre paliers (#1).

[Non publié]: https://github.com/DariusDreem/constell-advance/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/DariusDreem/constell-advance/releases/tag/v1.0.0
