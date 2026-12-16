import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/*
 * The documents link to each other, to sections of each other and to files of
 * the repository. A link whose file was moved, or whose section was renamed,
 * still renders on GitHub but leads nowhere. This test reads every Markdown
 * document and checks that each relative link reaches an existing file and,
 * when it names a section, an existing heading of that file.
 */

const ROOT = path.join(__dirname, "..");

const DOCUMENTS = [
  "README.md",
  "CHANGELOG.md",
  "http/README.md",
  ...readdirSync(path.join(ROOT, "docs"))
    .filter((file) => file.endsWith(".md"))
    .map((file) => `docs/${file}`),
];

/** The lines of a document, those of fenced code blocks (``` … ```) left blank. */
function prose(markdown: string): string[] {
  let fenced = false;
  return markdown.split(/\r?\n/).map((line) => {
    if (/^\s*```/.test(line)) {
      fenced = !fenced;
      return "";
    }
    return fenced ? "" : line;
  });
}

/**
 * The anchor GitHub gives a heading: lower case, punctuation removed, spaces
 * turned into hyphens, and -1, -2… added to a repeated heading.
 */
function slug(heading: string, seen: Map<string, number>): string {
  const base = heading
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
    .replace(/ /g, "-");
  const count = seen.get(base) ?? 0;
  seen.set(base, count + 1);
  return count === 0 ? base : `${base}-${count}`;
}

/** The anchors of every heading of a Markdown file. */
function anchorsOf(file: string): Set<string> {
  const seen = new Map<string, number>();
  const anchors = new Set<string>();
  for (const line of prose(readFileSync(path.join(ROOT, file), "utf8"))) {
    const heading = /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(line);
    if (heading) anchors.add(slug(heading[1], seen));
  }
  return anchors;
}

interface Link {
  line: number;
  target: string;
}

/** The relative links of a document: neither web addresses nor code. */
function linksOf(file: string): Link[] {
  const links: Link[] = [];
  prose(readFileSync(path.join(ROOT, file), "utf8")).forEach((text, index) => {
    const withoutCode = text.replace(/`[^`]*`/g, "");
    for (const match of withoutCode.matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = match[1];
      if (!/^[a-z]+:/i.test(target)) links.push({ line: index + 1, target });
    }
  });
  return links;
}

/** Why `link` of `file` leads nowhere, or null when it works. */
function brokenReason(file: string, { target }: Link): string | null {
  const [filePart, anchor] = target.split("#");
  const resolved = filePart
    ? path.posix.normalize(path.posix.join(path.posix.dirname(file), decodeURI(filePart)))
    : file;
  const absolute = path.join(ROOT, resolved);
  if (!existsSync(absolute)) return `fichier introuvable : ${resolved}`;
  if (anchor === undefined) return null;
  if (statSync(absolute).isDirectory() || !resolved.endsWith(".md")) {
    return `ancre dans un fichier qui n'est pas du Markdown : ${resolved}`;
  }
  return anchorsOf(resolved).has(decodeURI(anchor)) ? null : `section introuvable : ${resolved}#${anchor}`;
}

describe("Ancres des titres", () => {
  it("suivent la règle de GitHub : minuscules, ponctuation retirée, espaces en tirets", () => {
    const seen = new Map<string, number>();
    expect(slug("1. Vue d'ensemble", seen)).toBe("1-vue-densemble");
    expect(slug("2. Job « Lint, types et tests »", seen)).toBe("2-job--lint-types-et-tests-");
    expect(slug("A02 : Mauvaise configuration (Security Misconfiguration)", seen)).toBe(
      "a02--mauvaise-configuration-security-misconfiguration",
    );
    expect(slug("API REST (`/api/v1`)", seen)).toBe("api-rest-apiv1");
  });

  it("numérotent un titre répété", () => {
    const seen = new Map<string, number>();
    expect([slug("Tests", seen), slug("Tests", seen), slug("Tests", seen)]).toEqual([
      "tests",
      "tests-1",
      "tests-2",
    ]);
  });
});

describe("Liens entre les documents", () => {
  it("lit au moins les manuels d'exploitation", () => {
    expect(DOCUMENTS).toEqual(
      expect.arrayContaining([
        "docs/architecture.md",
        "docs/deploiement.md",
        "docs/manuel-utilisateur.md",
        "docs/mise-a-jour.md",
        "docs/ci-cd.md",
      ]),
    );
  });

  it.each(DOCUMENTS)("%s : chaque lien relatif mène à un fichier et à une section qui existent", (file) => {
    const broken = linksOf(file)
      .map((link) => ({ link, reason: brokenReason(file, link) }))
      .filter(({ reason }) => reason !== null)
      .map(({ link, reason }) => `ligne ${link.line} (${link.target}) : ${reason}`);
    expect(broken).toEqual([]);
  });
});
