import { z } from "zod";
import { SCOPE_DESCRIPTIONS, type Scope } from "@/lib/security/scopes";
import { MAX_BODY_BYTES } from "./http";
import { REQUEST_SCHEMAS, RESPONSE_SCHEMAS } from "./schemas";

/*
 * OpenAPI 3.1 description of the REST API (served at /api/v1/openapi.json,
 * readable at /api/docs). The schemas are generated from Zod; the paths are
 * written here and a test checks they match the route files.
 */

export const API_BASE = "/api/v1";
export const OPENAPI_PATH = `${API_BASE}/openapi.json`;
export const TOKEN_PATH = `${API_BASE}/auth/token`;

type JsonObject = Record<string, unknown>;
type Method = "get" | "post" | "put" | "delete";

/** JSON Schema of each named Zod schema, with references between them. */
function toComponents(schemas: Record<string, z.ZodType>, io: "input" | "output") {
  const registry = z.registry<{ id: string }>();
  for (const [name, schema] of Object.entries(schemas)) registry.add(schema, { id: name });
  const { schemas: generated } = z.toJSONSchema(registry, {
    io,
    target: "draft-2020-12",
    uri: (name) => `#/components/schemas/${name}`,
    // The format already says it all; Zod's long regular expressions only add noise.
    override: ({ jsonSchema }) => {
      if (jsonSchema.format && jsonSchema.pattern) delete jsonSchema.pattern;
    },
  });
  // Each schema comes out as a standalone document; inside OpenAPI it is only a component.
  for (const schema of Object.values(generated)) {
    delete (schema as JsonObject).$schema;
    delete (schema as JsonObject).$id;
  }
  return generated;
}

const ref = (name: string) => ({ $ref: `#/components/schemas/${name}` });

function jsonBody(schema: string, description?: string) {
  return {
    required: true,
    ...(description ? { description } : {}),
    content: { "application/json": { schema: ref(schema) } },
  };
}

function ok(description: string, schema?: JsonObject, headers?: JsonObject) {
  return {
    description,
    ...(headers ? { headers } : {}),
    ...(schema ? { content: { "application/json": { schema } } } : {}),
  };
}

const ERROR_RESPONSES = {
  400: ["BadRequest", "Corps, paramètre ou filtre invalide ; `errors` liste les champs refusés."],
  401: ["Unauthorized", "Jeton absent, invalide ou expiré, ou session du site expirée."],
  403: [
    "Forbidden",
    "Le jeton n'a pas le scope exigé par l'opération (`insufficient_scope` ; l'en-tête " +
      "WWW-Authenticate nomme ce scope), ou une écriture avec le cookie vient d'un autre site.",
  ],
  404: ["NotFound", "Aucune ressource de l'utilisateur ne porte cet identifiant."],
  409: ["Conflict", "Règle métier refusée (palier verrouillé, boucle de prérequis, identifiant déjà pris…)."],
  413: ["PayloadTooLarge", `Corps de plus de ${MAX_BODY_BYTES / 1024} ko.`],
  415: ["UnsupportedMediaType", "Le corps doit être envoyé en application/json."],
  500: ["ServerError", "Erreur inattendue ou base de données injoignable."],
  503: ["Unavailable", "Supabase n'est pas configuré, ou une migration n'a pas été exécutée."],
} as const;
type ErrorStatus = keyof typeof ERROR_RESPONSES;

const READ_ERRORS: ErrorStatus[] = [401, 403, 500, 503];
const WRITE_ERRORS: ErrorStatus[] = [400, 401, 403, 413, 415, 500, 503];

function errors(statuses: ErrorStatus[]) {
  return Object.fromEntries(
    statuses.map((status) => [
      String(status),
      { $ref: `#/components/responses/${ERROR_RESPONSES[status][0]}` },
    ]),
  );
}

/**
 * The three ways to send the token, each needing `scope`. Every protected
 * operation inherits sky:read from the root of the document; writes ask for sky:write.
 */
function requirement(scope: Scope) {
  return [{ bearerAuth: [scope] }, { password: [scope] }, { cookieAuth: [scope] }];
}

interface Operation {
  operationId: string;
  tag: string;
  summary: string;
  description?: string;
  parameters?: JsonObject[];
  requestBody?: JsonObject;
  responses: JsonObject;
  /** Public operation: no authentication. */
  public?: boolean;
  /** A write: needs sky:write instead of the sky:read of the root. */
  writes?: boolean;
}

function operation(op: Operation) {
  return {
    operationId: op.operationId,
    tags: [op.tag],
    summary: op.summary,
    ...(op.description ? { description: op.description } : {}),
    ...(op.parameters ? { parameters: op.parameters } : {}),
    ...(op.requestBody ? { requestBody: op.requestBody } : {}),
    responses: op.responses,
    ...(op.public ? { security: [] } : {}),
    ...(op.writes ? { security: requirement("sky:write") } : {}),
  };
}

const idParameter = { $ref: "#/components/parameters/Id" };
const location = {
  Location: { description: "Adresse de la ressource créée.", schema: { type: "string" } },
};

interface CollectionDoc {
  path: "/hubs" | "/domains" | "/stars";
  tag: string;
  /** "Hub" → listHubs, createHub… */
  noun: string;
  schema: string;
  /** Singular, then plural, for the summaries ("un centre", "les centres"). */
  one: string;
  all: string;
  createDescription?: string;
  updateDescription?: string;
  deleteDescription?: string;
  listParameters?: JsonObject[];
  /** A replacement can break a business rule (409); for the others only a create can (id taken). */
  conflictOnUpdate?: boolean;
}

/** The five CRUD operations shared by centres, domains and stars. */
function collectionPaths(doc: CollectionDoc): Record<string, Partial<Record<Method, unknown>>> {
  return {
    [doc.path]: {
      get: operation({
        operationId: `list${doc.noun}s`,
        tag: doc.tag,
        summary: `Lister ${doc.all}`,
        parameters: doc.listParameters,
        responses: {
          200: ok("La liste.", { type: "array", items: ref(doc.schema) }),
          ...errors(doc.listParameters ? [400, ...READ_ERRORS] : READ_ERRORS),
        },
      }),
      post: operation({
        operationId: `create${doc.noun}`,
        writes: true,
        tag: doc.tag,
        summary: `Créer ${doc.one}`,
        description: doc.createDescription,
        requestBody: jsonBody(`${doc.noun}Create`),
        responses: {
          201: ok("Créé(e).", ref(doc.schema), location),
          ...errors([...WRITE_ERRORS, 409]),
        },
      }),
    },
    [`${doc.path}/{id}`]: {
      get: operation({
        operationId: `get${doc.noun}`,
        tag: doc.tag,
        summary: `Lire ${doc.one}`,
        parameters: [idParameter],
        responses: { 200: ok("Trouvé(e).", ref(doc.schema)), ...errors([400, 404, ...READ_ERRORS]) },
      }),
      put: operation({
        operationId: `update${doc.noun}`,
        writes: true,
        tag: doc.tag,
        summary: `Remplacer ${doc.one}`,
        description: doc.updateDescription,
        parameters: [idParameter],
        requestBody: jsonBody(`${doc.noun}Update`),
        responses: {
          200: ok("Enregistré(e).", ref(doc.schema)),
          ...errors([...WRITE_ERRORS, 404, ...(doc.conflictOnUpdate ? [409 as const] : [])]),
        },
      }),
      delete: operation({
        operationId: `delete${doc.noun}`,
        writes: true,
        tag: doc.tag,
        summary: `Supprimer ${doc.one}`,
        description: doc.deleteDescription,
        parameters: [idParameter],
        responses: { 204: ok("Supprimé(e)."), ...errors([400, 401, 403, 404, 500, 503]) },
      }),
    },
  };
}

const DESCRIPTION = `API REST de **Constellation**, un suivi de progression en forme de constellation :
des **centres**, des **domaines** autour d'eux et des **paliers** (étoiles) qui se débloquent
quand leurs prérequis sont atteints.

Chaque utilisateur ne voit et ne modifie que son propre ciel (row level security de Supabase).

## Authentification

- **Jeton** (applis, scripts) : \`POST ${TOKEN_PATH}\` avec un email et un mot de passe,
  puis \`Authorization: Bearer <access_token>\` sur chaque requête. Le bouton *Authorize*
  de cette page le fait pour toi.
- **Cookie du site** : connecté sur le site, la session est envoyée automatiquement ;
  les écritures ne sont acceptées que depuis le site lui-même.

## Scopes

Le paramètre \`scope\` de \`POST ${TOKEN_PATH}\` limite ce que le jeton peut faire :

- \`sky:read\` : lire son ciel (toutes les opérations \`GET\`) ;
- \`sky:write\` : créer, modifier et supprimer ; donne aussi \`sky:read\`.

Sans \`scope\`, le jeton reçoit les deux, comme la session du site. Une opération dont le jeton
n'a pas le scope répond **403** \`insufficient_scope\`. La base de données vérifie le même scope :
un jeton \`sky:read\` ne peut pas écrire, même en appelant Supabase directement.

## Erreurs

Toutes les erreurs suivent le format *problem details* (RFC 9457) : \`status\`, \`detail\`
(message en français), \`code\` (stable, pour les programmes) et \`errors\` pour la validation.
La règle métier principale renvoie **409** : un palier ne peut pas être marqué atteint
(\`achievedAt\`) tant que tous ses prérequis ne le sont pas.`;

/** The OpenAPI document. Pure: the same input always gives the same document. */
export function buildOpenApiDocument() {
  const problem = { "application/problem+json": { schema: ref("Problem") } };
  return {
    openapi: "3.1.0",
    info: {
      title: "Constellation API",
      version: "1.0.0",
      description: DESCRIPTION,
    },
    servers: [{ url: API_BASE, description: "Ce serveur" }],
    tags: [
      { name: "Ciel", description: "Tout le ciel de l'utilisateur en une requête." },
      { name: "Centres", description: "Les centres, chacun avec sa constellation." },
      { name: "Domaines", description: "Les branches d'un centre (créatif, sportif…)." },
      { name: "Paliers", description: "Les étoiles : objectifs, prérequis et progression." },
      { name: "Authentification", description: "Obtenir et renouveler un jeton d'accès." },
      { name: "Documentation", description: "Ce document." },
    ],
    security: requirement("sky:read"),
    paths: {
      "/sky": {
        get: operation({
          operationId: "getSky",
          tag: "Ciel",
          summary: "Lire tout le ciel",
          description: "Centres, domaines et paliers (avec leur statut) de l'utilisateur connecté.",
          responses: { 200: ok("Le ciel.", ref("Sky")), ...errors(READ_ERRORS) },
        }),
      },
      ...collectionPaths({
        path: "/hubs",
        tag: "Centres",
        noun: "Hub",
        schema: "Hub",
        one: "un centre",
        all: "les centres",
        deleteDescription: "Les domaines du centre retournent autour du centre principal.",
      }),
      "/hubs/placement": {
        put: operation({
          operationId: "placeHubs",
          writes: true,
          tag: "Centres",
          summary: "Placer des centres à la main",
          description:
            "Dès qu'un centre est placé, toutes les constellations gardent leur place dans le ciel. " +
            "Un identifiant qui n'est pas un centre de l'utilisateur refuse toute la requête " +
            "(**404**) : aucune position n'est enregistrée.",
          requestBody: jsonBody("HubPlacement"),
          responses: { 204: ok("Positions enregistrées."), ...errors([...WRITE_ERRORS, 404]) },
        }),
        delete: operation({
          operationId: "resetHubPlacement",
          writes: true,
          tag: "Centres",
          summary: "Revenir au rangement automatique",
          responses: { 204: ok("Positions oubliées."), ...errors([401, 403, 500, 503]) },
        }),
      },
      ...collectionPaths({
        path: "/domains",
        tag: "Domaines",
        noun: "Domain",
        schema: "Domain",
        one: "un domaine",
        all: "les domaines",
        deleteDescription: "Supprime aussi, en cascade, les paliers du domaine.",
      }),
      "/domains/order": {
        put: operation({
          operationId: "arrangeDomains",
          writes: true,
          tag: "Domaines",
          summary: "Réordonner les domaines",
          description:
            "Un identifiant qui n'est pas un domaine de l'utilisateur refuse toute la requête " +
            "(**404**) : aucun domaine n'est déplacé.",
          requestBody: jsonBody("DomainOrder"),
          responses: { 204: ok("Ordre enregistré."), ...errors([...WRITE_ERRORS, 404]) },
        }),
      },
      ...collectionPaths({
        path: "/stars",
        tag: "Paliers",
        noun: "Star",
        schema: "Star",
        one: "un palier",
        all: "les paliers",
        createDescription:
          "Règles vérifiées par le serveur : les prérequis existent, ne forment pas de boucle, " +
          "et sont tous atteints si `achievedAt` est renseigné (sinon **409**).",
        updateDescription:
          "Mêmes règles qu'à la création. Un palier dont d'autres paliers atteints dépendent " +
          "ne peut pas repasser à `achievedAt: null` (**409**).",
        conflictOnUpdate: true,
        listParameters: [
          {
            name: "domainId",
            in: "query",
            description: "Seulement les paliers de ce domaine (principal ou second).",
            schema: { type: "string", format: "uuid" },
          },
          {
            name: "status",
            in: "query",
            description: "Seulement les paliers dans cet état.",
            schema: { type: "string", enum: ["achieved", "available", "locked"] },
          },
        ],
      }),
      "/auth/token": {
        post: operation({
          operationId: "createToken",
          tag: "Authentification",
          summary: "Obtenir un jeton d'accès",
          description:
            "Flux OAuth 2.0 « password » et « refresh_token » (RFC 6749). " +
            "Le jeton d'accès expire ; le jeton de rafraîchissement en donne un nouveau, " +
            "avec le même scope. La réponse donne toujours le scope accordé.",
          public: true,
          requestBody: {
            required: true,
            content: {
              "application/x-www-form-urlencoded": { schema: ref("TokenRequest") },
              "application/json": { schema: ref("TokenRequest") },
            },
          },
          responses: {
            200: ok("Jetons émis.", ref("Token")),
            400: {
              description:
                "Identifiants refusés, requête incomplète ou scope inconnu (`invalid_scope`), " +
                "selon RFC 6749 §5.2.",
              content: { "application/json": { schema: ref("TokenError") } },
            },
            429: {
              description: "Trop de tentatives.",
              content: { "application/json": { schema: ref("TokenError") } },
            },
            503: {
              description:
                "Supabase n'est pas configuré, le service de connexion ne répond pas, ou le scope " +
                "demandé n'a pas pu être enregistré (migration 0004 non exécutée).",
              content: { "application/json": { schema: ref("TokenError") } },
            },
            ...errors([413, 415, 500]),
          },
        }),
      },
      "/auth/logout": {
        post: operation({
          operationId: "logout",
          tag: "Authentification",
          summary: "Fermer la session du jeton",
          description:
            "Ferme la session à laquelle appartient le jeton (ou le cookie du site) : son jeton de " +
            "rafraîchissement ne donne plus de nouveau jeton. Les autres sessions de l'utilisateur " +
            "restent ouvertes. Le jeton d'accès, lui, reste valable jusqu'à son expiration " +
            "(une heure au plus) : un JWT se vérifie par sa signature, sans consulter les sessions. " +
            "Tout jeton peut fermer sa propre session, quel que soit son scope.",
          responses: { 204: ok("Session fermée."), ...errors([401, 403, 500, 503]) },
        }),
      },
      "/openapi.json": {
        get: operation({
          operationId: "getOpenApiDocument",
          tag: "Documentation",
          summary: "Ce document OpenAPI",
          public: true,
          responses: { 200: ok("Le document OpenAPI 3.1.", { type: "object" }) },
        }),
      },
    },
    components: {
      schemas: {
        ...toComponents(REQUEST_SCHEMAS, "input"),
        ...toComponents(RESPONSE_SCHEMAS, "output"),
      },
      parameters: {
        Id: {
          name: "id",
          in: "path",
          required: true,
          description: "Identifiant (UUID).",
          schema: { type: "string", format: "uuid" },
        },
      },
      responses: Object.fromEntries(
        Object.values(ERROR_RESPONSES).map(([name, description]) => [
          name,
          { description, content: problem },
        ]),
      ),
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
          description: `Jeton obtenu avec POST ${TOKEN_PATH}, avec ses scopes.`,
        },
        password: {
          type: "oauth2",
          description: "Connexion par email et mot de passe (l'email va dans « username »).",
          flows: {
            password: { tokenUrl: TOKEN_PATH, refreshUrl: TOKEN_PATH, scopes: SCOPE_DESCRIPTIONS },
          },
        },
        cookieAuth: {
          type: "apiKey",
          in: "cookie",
          name: "sb-<projet>-auth-token",
          description:
            "Cookie de session posé par le site à la connexion (Supabase) : il a tous les scopes.",
        },
      },
    },
  };
}
