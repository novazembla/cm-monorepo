/**
 * Relative markdown links in docs/ and README.md point to files that exist. Read-only.
 * Links inside code blocks and inline code are ignored; anchors are not checked.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO_ROOT, repoPath } from "./support";

const markdownFiles = (): string[] => {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (name.endsWith(".md")) out.push(p);
    }
  };
  walk(repoPath("docs"));
  out.push(repoPath("README.md"));
  return out;
};

const LINK_RE =
  /\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)|^\s*\[[^\]]+\]:\s*(\S+)/gm;

describe("markdown links", () => {
  it("every relative link in docs/ and README.md resolves to an existing file", () => {
    const files = markdownFiles();
    expect(files.length).toBeGreaterThan(5);
    const dangling: string[] = [];
    let checked = 0;
    for (const file of files) {
      const text = readFileSync(file, "utf8")
        .replace(/```[\s\S]*?```/g, "")
        .replace(/`[^`\n]*`/g, "");
      for (const m of text.matchAll(LINK_RE)) {
        const raw = m[1] ?? m[2];
        if (/^[a-z][a-z0-9+.-]*:/i.test(raw) || raw.startsWith("#")) continue;
        const target = decodeURIComponent(raw.split("#")[0].split("?")[0]);
        const abs = target.startsWith("/")
          ? join(REPO_ROOT, target)
          : resolve(dirname(file), target);
        checked++;
        if (!existsSync(abs))
          dangling.push(`${relative(REPO_ROOT, file)} -> ${raw}`);
      }
    }
    expect(checked).toBeGreaterThan(10);
    expect(dangling).toEqual([]);
  });
});
