import { handle } from "@/lib/api/handler";
import { isObject, noContent, problem, readText } from "@/lib/api/http";
import { logSecurityEvent, requestFacts, withoutQuery } from "@/lib/security/log";

/*
 * Receives the Content-Security-Policy violations the browsers report
 * (lib/security/csp.ts: report-uri and report-to) and writes each one to the
 * security log. Not part of the API contract: only browsers call it.
 */

/** A report is a few hundred bytes; a batch of the Reporting API, a few kB. */
const MAX_REPORT_BYTES = 16 * 1024;
/** Reports logged per request, so that one request cannot flood the log. */
const MAX_REPORTS = 10;

const TYPES = new Set(["application/csp-report", "application/reports+json", "application/json"]);

type Violation = Record<string, string | number | null>;

function text(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/** The fields worth logging, from either format; URLs lose their query string. */
function violation(
  documentUrl: unknown,
  directive: unknown,
  blocked: unknown,
  disposition: unknown,
): Violation {
  const url = text(documentUrl);
  const blockedUrl = text(blocked);
  return {
    document: url && withoutQuery(url),
    directive: text(directive),
    blocked: blockedUrl && withoutQuery(blockedUrl),
    disposition: text(disposition),
  };
}

/**
 * report-uri sends { "csp-report": { … } } (CSP level 2); report-to sends a
 * list of reports of the Reporting API, [{ type: "csp-violation", body: { … } }].
 */
function violations(payload: unknown): Violation[] {
  if (isObject(payload) && isObject(payload["csp-report"])) {
    const report = payload["csp-report"];
    return [
      violation(
        report["document-uri"],
        report["effective-directive"] ?? report["violated-directive"],
        report["blocked-uri"],
        report.disposition,
      ),
    ];
  }
  if (!Array.isArray(payload)) return [];
  return payload
    .filter((report) => isObject(report) && report.type === "csp-violation" && isObject(report.body))
    .map((report) => {
      const body = report.body as Record<string, unknown>;
      return violation(body.documentURL, body.effectiveDirective, body.blockedURL, body.disposition);
    });
}

export const POST = handle(async (request) => {
  const type = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!TYPES.has(type)) {
    return problem(415, "unsupported_media_type", "Envoie un rapport CSP.");
  }
  const body = await readText(request, MAX_REPORT_BYTES);
  if (body === null) {
    return problem(413, "payload_too_large", `Le rapport dépasse ${MAX_REPORT_BYTES / 1024} ko.`);
  }
  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return problem(400, "invalid", "Le rapport n'est pas un JSON valide.");
  }
  const facts = requestFacts(request);
  for (const report of violations(payload).slice(0, MAX_REPORTS)) {
    logSecurityEvent("csp.violation", facts, report);
  }
  return noContent();
});
