/**
 * One-off authoring script for the dev seed photos (packages/api/src/db/seed/dev/DESIGN.md, "Images").
 * Not run by the seed; run by hand when the photo set should change. Needs network.
 *
 *   node scripts/seed/fetch-images.mjs            # fetch up to TARGET photos
 *   node scripts/seed/fetch-images.mjs --dry-run  # list the candidates, download nothing
 *
 * Reads files from Wikimedia Commons categories (Berlin-Lichtenberg), keeps only
 * Public Domain / CC0 / CC BY / CC BY-SA JPEGs that are at least MIN_WIDTH wide,
 * downscales them to at most MAX_EDGE px with sharp (metadata stripped), and writes
 *   packages/api/src/db/seed/dev/assets/images/<nn>-<slug>.jpg
 *   packages/api/src/db/seed/dev/assets/images/manifest.json
 *   packages/api/src/db/seed/dev/assets/images/CREDITS.md
 * Existing photos in that folder are replaced.
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT_DIR = join(REPO_ROOT, "packages/api/src/db/seed/dev/assets/images");
const API = "https://commons.wikimedia.org/w/api.php";
// generic client name, no personal contact details
const USER_AGENT = "culturemap-dev-seed-fetch/1.0 (open source dev tooling)";

const TARGET = 40;
const MIN_WIDTH = 1200;
const MAX_EDGE = 1600;
const DRY_RUN = process.argv.includes("--dry-run");

/** Categories and how many photos each may contribute (kind = what the photo suits in the seed). */
const CATEGORIES = [
  { title: "Category:Murals in Berlin-Lichtenberg", max: 6, kind: "art" },
  { title: "Category:Graffiti in Berlin-Lichtenberg", max: 3, kind: "art" },
  { title: "Category:Sculptures in Berlin-Lichtenberg", max: 5, kind: "art" },
  { title: "Category:Mosaics in Berlin-Lichtenberg", max: 2, kind: "art" },
  {
    title: "Category:Monuments and memorials in Berlin-Lichtenberg",
    max: 5,
    kind: "memorial",
  },
  {
    title: "Category:Buildings in Berlin-Lichtenberg",
    max: 7,
    kind: "building",
  },
  { title: "Category:Das Weite Theater", max: 2, kind: "venue" },
  { title: "Category:Fountains in Berlin-Lichtenberg", max: 2, kind: "place" },
  { title: "Category:Squares in Berlin-Lichtenberg", max: 3, kind: "place" },
  { title: "Category:Stadtpark Lichtenberg", max: 3, kind: "place" },
  { title: "Category:Streets in Berlin-Lichtenberg", max: 3, kind: "street" },
  { title: "Category:Nature of Berlin-Lichtenberg", max: 2, kind: "place" },
  { title: "Category:Buddy Bears in Berlin-Lichtenberg", max: 1, kind: "art" },
  { title: "Category:Museum Lichtenberg im Stadthaus", max: 2, kind: "venue" },
  { title: "Category:Rathaus Lichtenberg", max: 2, kind: "building" },
  { title: "Category:Stasi Museum", max: 3, kind: "memorial" },
  { title: "Category:Schloss Friedrichsfelde", max: 2, kind: "venue" },
  { title: "Category:Theater an der Parkaue", max: 2, kind: "venue" },
];

/** Files left out by hand: identifiable people (personality rights) or unrelated to Lichtenberg. */
const EXCLUDE = new Set([
  "File:Rangerteam Lichtenberg im Gelände.jpg",
  "File:Architecture of German cities 1701-1800 (69243093).jpg",
]);

const ALLOWED_LICENSE = /^(public domain|pd(\b|-)|cc0|cc[ -]by(-sa)?[ -]\d)/i;

const stripHtml = (s = "") =>
  s
    .replace(/<[^>]*>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();

const slugify = (s) =>
  s
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/, "");

async function api(params) {
  const url = `${API}?${new URLSearchParams({ format: "json", formatversion: "2", ...params })}`;
  return (await politeFetch(url)).json();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** GET with the generic User-Agent; on 429/5xx waits (Retry-After or 5/10/20/40 s) and retries. */
async function politeFetch(url) {
  for (let attempt = 1; attempt <= 5; attempt++) {
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
    if (res.ok) return res;
    if (attempt === 5 || (res.status !== 429 && res.status < 500))
      throw new Error(`Commons ${res.status} for ${url}`);
    const retryAfter = Number(res.headers.get("retry-after"));
    const wait =
      Number.isFinite(retryAfter) && retryAfter > 0
        ? retryAfter * 1000
        : 5000 * 2 ** (attempt - 1);
    console.warn(`  ${res.status}, waiting ${Math.round(wait / 1000)} s`);
    await sleep(wait);
  }
}

async function candidates(category) {
  const out = [];
  let cont = {};
  do {
    const data = await api({
      action: "query",
      generator: "categorymembers",
      gcmtitle: category.title,
      gcmtype: "file",
      gcmlimit: "100",
      prop: "imageinfo",
      iiprop: "url|size|mime|extmetadata",
      iiurlwidth: String(MAX_EDGE),
      ...cont,
    });
    for (const page of data.query?.pages ?? []) {
      const info = page.imageinfo?.[0];
      if (EXCLUDE.has(page.title)) continue;
      if (!info || info.mime !== "image/jpeg" || info.width < MIN_WIDTH)
        continue;
      if (info.height > info.width * 1.6) continue; // very tall portraits crop badly as hero images
      const m = info.extmetadata ?? {};
      const license = stripHtml(m.LicenseShortName?.value);
      if (!ALLOWED_LICENSE.test(license)) continue;
      if (/nd|nc/i.test(license.replace(/^cc[ -]/i, "").split(/[ -]\d/)[0]))
        continue; // no ND/NC variants
      const author = stripHtml(m.Artist?.value) || "unknown";
      if (/unknown/i.test(author) && !/public domain|pd/i.test(license))
        continue; // BY needs a named author
      out.push({
        title: page.title,
        category: category.title,
        kind: category.kind,
        pageUrl: info.descriptionurl,
        downloadUrl: info.thumburl ?? info.url,
        width: info.width,
        height: info.height,
        author,
        license,
        licenseUrl: stripHtml(m.LicenseUrl?.value) || null,
        description: stripHtml(m.ImageDescription?.value).slice(0, 300),
      });
    }
    cont = data.continue ?? null;
  } while (cont && out.length < category.max * 4);
  // deterministic choice: widest first, then title
  return out
    .sort((a, b) => b.width - a.width || a.title.localeCompare(b.title))
    .slice(0, category.max);
}

async function main() {
  const picked = [];
  const seen = new Set();
  for (const category of CATEGORIES) {
    const list = (await candidates(category)).filter((c) => !seen.has(c.title));
    list.forEach((c) => seen.add(c.title));
    console.log(`${category.title}: ${list.length}`);
    picked.push(...list);
    if (picked.length >= TARGET) break;
    await sleep(1500);
  }
  const chosen = picked.slice(0, TARGET);
  if (DRY_RUN) {
    for (const c of chosen)
      console.log(`- ${c.title} | ${c.license} | ${c.author}`);
    console.log(`${chosen.length} photos (dry run)`);
    return;
  }

  mkdirSync(OUT_DIR, { recursive: true });
  for (const f of readdirSync(OUT_DIR))
    if (f.endsWith(".jpg")) rmSync(join(OUT_DIR, f));

  const manifest = [];
  for (const [i, c] of chosen.entries()) {
    const base = c.title.replace(/^File:/, "").replace(/\.[a-z]+$/i, "");
    const file = `${String(i + 1).padStart(2, "0")}-${slugify(base)}.jpg`;
    let res;
    try {
      res = await politeFetch(c.downloadUrl);
    } catch (e) {
      console.warn(`skip ${c.title}: ${e.message}`);
      continue;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    const out = await sharp(buf)
      .rotate()
      .resize({
        width: MAX_EDGE,
        height: MAX_EDGE,
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({ quality: 80, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });
    writeFileSync(join(OUT_DIR, file), out.data);
    manifest.push({
      file,
      title: base,
      kind: c.kind,
      category: c.category,
      width: out.info.width,
      height: out.info.height,
      author: c.author,
      license: c.license,
      licenseUrl: c.licenseUrl,
      source: c.pageUrl,
      description: c.description,
    });
    console.log(`${file}  ${c.license}  ${c.author}`);
    await sleep(1500); // be polite to the Commons servers
  }

  writeFileSync(
    join(OUT_DIR, "manifest.json"),
    `${JSON.stringify(manifest, null, 2)}\n`
  );
  const lines = [
    "# Photo credits",
    "",
    "The photos in this folder are used only as dev seed data. They are **not** covered by the MIT licence",
    "of this repository; each one keeps its own licence, listed below. All come from Wikimedia Commons.",
    "Generated by `scripts/seed/fetch-images.mjs` from `manifest.json`; do not edit by hand.",
    "",
    "| File | Title | Author | Licence | Source |",
    "|---|---|---|---|---|",
    ...manifest.map(
      (m) =>
        `| ${m.file} | ${m.title.replace(/\|/g, "/")} | ${m.author.replace(/\|/g, "/")} | ${m.licenseUrl ? `[${m.license}](${m.licenseUrl})` : m.license} | [Commons](${m.source}) |`
    ),
    "",
    "Changes: downscaled to at most 1600 px and re-encoded as JPEG; metadata removed.",
    "",
  ];
  writeFileSync(join(OUT_DIR, "CREDITS.md"), lines.join("\n"));
  console.log(`${manifest.length} photos written to ${OUT_DIR}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
