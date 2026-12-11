import { z } from "zod";

// The pages run under a Content-Security-Policy without 'unsafe-eval'
// (lib/security/csp.ts). Zod tries `new Function` to compile its checks; even
// caught, the attempt is reported by the browser as a violation. jitless skips
// both the attempt and the compilation: the same checks, without eval.
z.config({ jitless: true });

const id = z.guid();

export const domainSchema = z.object({
  id,
  name: z.string().trim().min(1, "Donne un nom au domaine.").max(40, "40 caractères maximum."),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  position: z.number().int().min(0).max(999),
  // Left out while the hubs migration has not been run.
  hubId: id.nullable().optional(),
});

export const hubSchema = z.object({
  id,
  name: z.string().trim().min(1, "Donne un nom au centre.").max(40, "40 caractères maximum."),
  position: z.number().int().min(0).max(999),
});

/** The fields of a star, before the rules that compare them (see starSchema). */
export const starFields = z.object({
  id,
  domainId: id,
  secondaryDomainId: id.nullable(),
  title: z.string().trim().min(1, "Donne un titre au palier.").max(80, "80 caractères maximum."),
  description: z.string().trim().max(2000, "2 000 caractères maximum."),
  tier: z.enum(["major", "minor"]),
  achievedAt: z.iso.datetime().nullable(),
  currentValue: z.number().min(0, "La valeur actuelle ne peut pas être négative.").nullable(),
  targetValue: z.number().positive("L'objectif doit être supérieur à zéro.").nullable(),
  unit: z.string().trim().max(12, "12 caractères maximum.").nullable(),
  createdAt: z.iso.datetime(),
  prerequisiteIds: z.array(id).max(20, "20 prérequis maximum."),
});

export const starSchema = starFields
  .refine((star) => star.secondaryDomainId !== star.domainId, {
    message: "Le second domaine doit être différent du premier.",
    path: ["secondaryDomainId"],
  })
  .refine((star) => !star.prerequisiteIds.includes(star.id), {
    message: "Un palier ne peut pas être son propre prérequis.",
    path: ["prerequisiteIds"],
  });

/**
 * Supabase Auth hashes passwords with bcrypt, which only reads the first 72
 * bytes: two passwords that differ after them would give the same hash. The
 * limit is in UTF-8 bytes, so an accented letter counts for two.
 */
export const MAX_PASSWORD_BYTES = 72;

export const passwordSchema = z
  .string()
  .min(8)
  .max(MAX_PASSWORD_BYTES)
  .refine((password) => new TextEncoder().encode(password).length <= MAX_PASSWORD_BYTES, {
    message: `${MAX_PASSWORD_BYTES} octets au plus : une lettre accentuée en compte deux.`,
  });

export const credentialsSchema = z.object({
  email: z.email(),
  password: passwordSchema,
});

export const idSchema = id;

const coordinate = z.number().min(-1_000_000).max(1_000_000);

/** Positions of the centres after one has been dragged ("main" is the main centre). */
export const hubPlacementSchema = z
  .array(z.object({ hubId: z.union([z.literal("main"), id]), x: coordinate, y: coordinate }))
  .max(100);
/** Order and centre of the domains after a drag in the sidebar. */
export const arrangementSchema = z
  .array(
    z.object({
      id,
      position: z.number().int().min(0).max(999),
      // Left out while the hubs migration has not been run.
      hubId: id.nullable().optional(),
    }),
  )
  .max(200);
