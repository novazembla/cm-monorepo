#!/usr/bin/env node
/**
 * Turns a downloaded visual review (JSON from the review page) into <out>/review.md
 * plus the pasted screenshots as <out>/<shot>-comment-<n>.<ext>.
 * Usage: node scripts/visual-review/extract.mjs <visual-review-*.json> <out dir>
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const [, , file, outArg] = process.argv;
if (!file || !outArg) {
  console.error("usage: extract.mjs <review.json> <out dir>");
  process.exit(1);
}
const review = JSON.parse(readFileSync(file, "utf8"));
const out = resolve(outArg);
mkdirSync(out, { recursive: true });
const safe = (s) => s.replace(/[^\w.-]+/g, "_");
const lines = [
  `# Visual review (exported ${review.exported})`,
  "",
  `Page: ${review.page}`,
  "",
];
const counts = { approve: 0, reject: 0, open: 0 };
for (const s of review.shots) counts[s.verdict ?? "open"] += 1;
lines.push(
  `${counts.approve} approved · ${counts.reject} rejected · ${counts.open} undecided`,
  ""
);
for (const verdict of ["reject", null, "approve"]) {
  const group = review.shots.filter((s) => (s.verdict ?? null) === verdict);
  if (!group.length) continue;
  lines.push(
    `## ${
      verdict === "reject"
        ? "Rejected"
        : verdict === "approve"
          ? "Approved"
          : "Undecided"
    }`,
    ""
  );
  for (const s of group) {
    lines.push(`### ${s.name}`, "", `- actual: \`${s.actual}\``);
    if (s.text?.trim())
      lines.push(
        "",
        ...s.text
          .trim()
          .split("\n")
          .map((l) => `> ${l}`)
      );
    (s.images ?? []).forEach((dataUrl, k) => {
      const m = dataUrl.match(/^data:image\/(\w+);base64,(.*)$/);
      if (!m) return;
      const name = `${safe(s.name)}-comment-${k + 1}.${
        m[1] === "jpeg" ? "jpg" : m[1]
      }`;
      writeFileSync(join(out, name), Buffer.from(m[2], "base64"));
      lines.push("", `![comment image ${k + 1}](${name})`);
    });
    lines.push("");
  }
}
writeFileSync(join(out, "review.md"), lines.join("\n"));
console.log(
  `${join(out, "review.md")}: ${counts.reject} rejected, ${
    counts.approve
  } approved, ${counts.open} undecided`
);
