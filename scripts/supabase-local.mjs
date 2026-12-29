/*
 * The test environment for everything that needs an account: Supabase on this
 * machine, in Docker (settings: supabase/config.jsonc; how-to:
 * docs/environnement-local.md).
 *
 *   npm run local:start   start Supabase; the first time, play the migrations
 *   npm run local:dev     start the site, connected to it
 *   npm run local:reset   empty the database and play the migrations again
 *   npm run local:stop    stop Supabase; the data is kept
 *
 * The site gets the local address through its environment, which wins over
 * .env.local: that file is neither read nor changed, and the hosted project
 * is never reached.
 */
import { spawnSync } from "node:child_process";

/**
 * The Supabase CLI, run through npx at one exact version. Not a dependency of
 * the project: its 112 MB would be installed by the CI and by Vercel too.
 */
const CLI = "supabase@3.8.0";

/** Runs a command and gives back its exit code and, when captured, what it printed. */
function run(command, { env = {}, capture = false } = {}) {
  // A shell, because npx is a .cmd file on Windows. No command holds outside input.
  const { status, stdout } = spawnSync(command, {
    shell: true,
    encoding: "utf8",
    env: { ...process.env, ...env },
    stdio: ["inherit", capture ? "pipe" : "inherit", "inherit"],
  });
  return { code: status ?? 1, output: stdout ?? "" };
}

const supabase = (args, options) => run(`npx --yes ${CLI} ${args}`, options);

function requireDocker() {
  if (run("docker info --format {{.ServerVersion}}", { capture: true }).code === 0) return;
  console.error("Docker ne répond pas : lance Docker Desktop, attends qu'il soit prêt, puis recommence.");
  process.exit(1);
}

/** Address and public key of the local Supabase, or null when it is not running. */
function localSettings() {
  const { code, output } = supabase("status --output env", { capture: true });
  if (code !== 0) return null;
  const read = (name) => output.match(new RegExp(`^${name}="?([^"\\r\\n]+)"?`, "m"))?.[1];
  const url = read("API_URL");
  const key = read("PUBLISHABLE_KEY") ?? read("ANON_KEY");
  return url && key ? { url, key } : null;
}

const actions = {
  start: () => supabase("start").code,
  stop: () => supabase("stop").code,
  reset: () => supabase("db reset --local").code,
  dev() {
    const settings = localSettings();
    if (!settings) {
      console.error("Le Supabase local ne tourne pas : lance d'abord « npm run local:start ».");
      return 1;
    }
    // Whatever .env.local says, the site must not write to the hosted project from here.
    if (!["127.0.0.1", "localhost"].includes(new URL(settings.url).hostname)) {
      console.error(`Adresse inattendue pour un Supabase local : ${settings.url}`);
      return 1;
    }
    console.log(`Site relié au Supabase local (${settings.url}). Emails reçus : http://localhost:54324`);
    return run("npx next dev --port 3000", {
      env: {
        NEXT_PUBLIC_SUPABASE_URL: settings.url,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: settings.key,
      },
    }).code;
  },
};

const action = actions[process.argv[2]];
if (!action) {
  console.error(`Usage : node scripts/supabase-local.mjs ${Object.keys(actions).join(" | ")}`);
  process.exit(1);
}
requireDocker();
process.exit(action());
