import { readFileSync } from "node:fs";
import { parseConfigFileTextToJson } from "typescript";
import { describe, expect, it } from "vitest";
import { MAX_TOKEN_LIFETIME } from "../lib/supabase/jwt";

/*
 * supabase/config.jsonc: the local test environment. A journey that passes
 * there says something about production only if both follow the same rules,
 * those of docs/deploiement.md (section 3).
 */

describe("supabase/config.jsonc", () => {
  const source = readFileSync(new URL("../supabase/config.jsonc", import.meta.url), "utf8");
  const { config, error } = parseConfigFileTextToJson("config.jsonc", source);

  it("suit les règles demandées au projet hébergé", () => {
    expect(error).toBeUndefined();
    expect(config.auth.email.enable_confirmations).toBe(true);
    expect(config.auth.jwt_expiry).toBeLessThanOrEqual(MAX_TOKEN_LIFETIME);
    expect(config.auth.minimum_password_length).toBeGreaterThanOrEqual(8);
    expect(config.auth.additional_redirect_urls).toEqual(["http://localhost:3000/auth/callback"]);
  });

  it("ne laisse pas l'inscription révéler les comptes qui existent", () => {
    // Off, Supabase answers "user_already_exists" to a known email.
    expect(config.auth.sms.enable_confirmations).toBe(true);
  });
});
