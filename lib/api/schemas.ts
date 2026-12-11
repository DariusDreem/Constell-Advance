import { z } from "zod";
import type { AccountUser, Domain, StarStatus } from "@/lib/constellation/types";
import {
  arrangementSchema,
  domainSchema,
  hubPlacementSchema,
  hubSchema,
  passwordSchema,
  starFields,
} from "@/lib/validation";
import type { HubView, SkyView, StarView } from "./sky";

/*
 * Schemas of the REST API. The request bodies are built from the same Zod
 * schemas the server validates with (lib/validation.ts), so the OpenAPI
 * document cannot drift from the rules that are actually applied.
 */

const id = z.guid();
const serverId = id
  .optional()
  .describe("Identifiant choisi par le client. S'il est omis, le serveur en génère un.");

// ── Requests ────────────────────────────────────────────────────────────────

export const HubUpdate = hubSchema.omit({ id: true });
export const HubCreate = HubUpdate.extend({ id: serverId }).meta({
  examples: [{ name: "Vie pro", position: 0 }],
});

export const DomainUpdate = domainSchema.omit({ id: true }).extend({
  hubId: domainSchema.shape.hubId.describe(
    "Centre du domaine ; null pour le centre principal. Omis : inchangé (à la création : centre principal).",
  ),
});
export const DomainCreate = DomainUpdate.extend({ id: serverId }).meta({
  examples: [{ name: "Sportif", color: "#7dd3fc", position: 0, hubId: null }],
});

export const StarUpdate = starFields.omit({ id: true, createdAt: true }).extend({
  secondaryDomainId: starFields.shape.secondaryDomainId.describe(
    "Second domaine facultatif, différent du premier : le palier fait le pont entre deux branches.",
  ),
  achievedAt: starFields.shape.achievedAt.describe(
    "Date à laquelle le palier a été atteint ; null tant qu'il ne l'est pas. " +
      "Refusé (409) tant qu'un prérequis n'est pas atteint.",
  ),
  prerequisiteIds: starFields.shape.prerequisiteIds.describe(
    "Paliers à atteindre avant celui-ci. Refusé (409) s'ils créent une boucle.",
  ),
});
export const StarCreate = StarUpdate.extend({ id: serverId }).meta({
  examples: [
    {
      domainId: "00000000-0000-4000-8000-0000000000d4",
      secondaryDomainId: null,
      title: "Courir 10 km",
      description: "",
      tier: "major",
      achievedAt: null,
      currentValue: 4,
      targetValue: 10,
      unit: "km",
      prerequisiteIds: [],
    },
  ],
});

export const DomainOrder = arrangementSchema.describe(
  "Nouvel ordre des domaines et, pour ceux qui ont changé de centre, leur nouveau centre.",
);
export const HubPlacement = hubPlacementSchema.describe(
  'Positions des centres dans le ciel ; "main" désigne le centre principal.',
);

const scope = z
  .string()
  .max(200)
  .optional()
  .describe(
    "Scopes demandés, séparés par une espace : sky:read, sky:write (qui donne aussi sky:read). " +
      "Tous si absent. Au renouvellement, le jeton garde le scope accordé à sa première émission.",
  );

export const TokenRequest = z.discriminatedUnion("grant_type", [
  z.object({
    grant_type: z.literal("password"),
    username: z.email().describe("Email du compte."),
    password: passwordSchema.describe(
      "8 caractères au moins, 72 octets au plus en UTF-8 (limite de bcrypt, avec lequel Supabase Auth hache les mots de passe).",
    ),
    scope,
  }),
  z.object({
    grant_type: z.literal("refresh_token"),
    refresh_token: z.string().min(1).max(4096),
    scope,
  }),
]);

// ── Responses ───────────────────────────────────────────────────────────────

const coordinate = z.number().nullable();

export const User = z.object({ id, email: z.string() }) satisfies z.ZodType<AccountUser>;

export const Hub = hubSchema.extend({
  x: coordinate.describe("Position placée à la main ; null quand le ciel se range seul."),
  y: coordinate,
}) satisfies z.ZodType<HubView>;

export const DomainOut = domainSchema.extend({
  hubId: id.nullable().describe("Centre du domaine ; null pour le centre principal."),
}) satisfies z.ZodType<Domain>;

const status = z
  .enum(["achieved", "available", "locked"])
  .describe(
    "Calculé par le serveur : achieved (atteint), available (tous les prérequis sont atteints), locked (verrouillé).",
  ) satisfies z.ZodType<StarStatus>;

export const Star = starFields.extend({ status }) satisfies z.ZodType<StarView>;

export const Sky = z.object({
  user: User,
  features: z
    .object({ hubs: z.boolean(), positions: z.boolean() })
    .describe("Fonctionnalités actives selon les migrations Supabase exécutées."),
  mainPosition: z
    .object({ x: z.number(), y: z.number() })
    .nullable()
    .describe("Position du centre principal s'il a été placé à la main."),
  hubs: z.array(Hub),
  domains: z.array(DomainOut),
  stars: z.array(Star),
}) satisfies z.ZodType<SkyView>;

export const Token = z.object({
  access_token: z.string().describe("À envoyer dans l'en-tête Authorization: Bearer <jeton>."),
  token_type: z.literal("bearer"),
  expires_in: z.number().int().describe("Durée de validité du jeton, en secondes."),
  refresh_token: z.string().describe("Permet d'obtenir un nouveau jeton (grant_type=refresh_token)."),
  scope: z.string().describe("Scopes accordés, séparés par une espace (RFC 6749 §3.3)."),
  user: User,
});

export const TokenError = z.object({
  error: z.enum([
    "invalid_request",
    "invalid_grant",
    "unsupported_grant_type",
    "invalid_scope",
    "temporarily_unavailable",
  ]),
  error_description: z.string(),
});

export const Problem = z
  .object({
    type: z.string(),
    title: z.string(),
    status: z.number().int(),
    detail: z.string().describe("Message lisible, en français."),
    code: z.enum([
      "invalid",
      "unauthenticated",
      "forbidden",
      "insufficient_scope",
      "not_found",
      "conflict",
      "failed",
      "unavailable",
      "payload_too_large",
      "unsupported_media_type",
    ]),
    errors: z
      .array(z.object({ path: z.string(), message: z.string() }))
      .optional()
      .describe("Un élément par champ refusé."),
  })
  .describe("Erreur au format « problem details » (RFC 9457).");

/** Named schemas of the document, by io: request bodies are read as inputs. */
export const REQUEST_SCHEMAS = {
  HubCreate,
  HubUpdate,
  HubPlacement,
  DomainCreate,
  DomainUpdate,
  DomainOrder,
  StarCreate,
  StarUpdate,
  TokenRequest,
};

export const RESPONSE_SCHEMAS = {
  User,
  Hub,
  Domain: DomainOut,
  Star,
  Sky,
  Token,
  TokenError,
  Problem,
};
