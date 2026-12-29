/*
 * What the privacy page (app/confidentialite/page.tsx) says about people and
 * places outside the code: who runs the site, who hosts it, how long the hosts
 * keep their logs. None of it can be read from the code, so it is gathered
 * here: change it when the owner, a host or a plan changes, with the date.
 */

/** Who decides what the site keeps and why, and where to write (GDPR, articles 13 and 14). */
export const CONTROLLER = { name: "Reungoat Nathan", email: "reungoat.nathan@gmail.com" };

/** Last change of the page's content. */
export const PRIVACY_UPDATED = { iso: "2026-12-29", label: "29 décembre 2026" };

/** Runtime logs of Vercel's Hobby plan, where the security log is written (lib/security/log.ts). */
export const VERCEL_LOGS_KEPT = "1 heure";

/** API and database logs of Supabase's Free plan. */
export const SUPABASE_LOGS_KEPT = "1 jour";

/** Copies of the confirmation emails in the site's Gmail account: its owner erases them by hand. */
export const SENT_EMAILS_KEPT = "30 jours";
