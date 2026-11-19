/**
 * berlin.de fixture recorder (test plan §6). The ONLY code that contacts
 * berlin.de; never runs inside a test.
 *
 *   npm run fixtures:berlin:record                 # fetch the public feed once, then derive the fixture
 *   npx tsx packages/api/test/fixtures/berlin-de/record.ts --from .raw/2026-11-18T21-30-00Z.json   # re-derive, no network
 *
 * Steps: GET the feed with a generic User-Agent (no project name) -> save the
 * raw body to `.raw/<timestamp>.json` (gitignored) -> trim.ts -> anonymise.ts ->
 * write base.json, base.meta.json (recordedAt, url, raw SHA-256, counts,
 * missing roles) and index.json (role -> event_id). The same raw input gives
 * byte-identical output (recordedAt comes from the raw file name).
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { trim, ROLES } from "./trim";
import { anonymise } from "./anonymise";

const HERE = dirname(fileURLToPath(import.meta.url));
const RAW_DIR = resolve(HERE, ".raw");
export const FEED_URL = "https://www.berlin.de/land/kalender/json.php?c=5";
const USER_AGENT = "Mozilla/5.0 (compatible; fixture-recorder)";

const stamp = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "Z").replace(/:/g, "-");
const unstamp = (name: string) => {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})Z\.json$/.exec(name);
  if (!m) throw new Error(`raw file name must look like 2026-11-18T21-30-00Z.json, got ${name}`);
  return `${m[1]}T${m[2]}:${m[3]}:${m[4]}.000Z`;
};

async function fetchRaw(): Promise<string> {
  const res = await fetch(FEED_URL, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" } });
  if (!res.ok) throw new Error(`GET ${FEED_URL} -> HTTP ${res.status}`);
  const text = await res.text();
  JSON.parse(text); // must be JSON
  mkdirSync(RAW_DIR, { recursive: true });
  const file = resolve(RAW_DIR, `${stamp(new Date())}.json`);
  writeFileSync(file, text);
  console.log(`saved raw feed (${text.length} bytes) to ${file}`);
  return file;
}

export function derive(rawFile: string): void {
  const text = readFileSync(rawFile, "utf8");
  const raw = JSON.parse(text);
  const recordedAt = unstamp(basename(rawFile));
  const { feed: trimmed, index, missingRoles } = trim(raw);
  const { feed, replacedKeys } = anonymise(trimmed);

  const count = (o: unknown) => (o && typeof o === "object" ? Object.keys(o).length : 0);
  const termine = (f: any) => Object.values(f?.events ?? {}).reduce((n: number, ev: any) => n + count(ev.termine), 0);
  const meta = {
    recordedAt,
    url: FEED_URL,
    userAgent: USER_AGENT,
    rawSha256: createHash("sha256").update(text).digest("hex"),
    rawCounts: { events: count(raw.events), termine: termine(raw) },
    counts: {
      events: count(feed.events),
      termine: termine(feed),
      veranstaltungsorte: count(feed.veranstaltungsorte),
      veranstalter: count(feed.veranstalter),
      kategorien: count(feed.kategorien),
      barrierefreiheit: count(feed.barrierefreiheit),
      bezirke: count(feed.bezirke),
    },
    roles: ROLES.filter((r) => !missingRoles.includes(r)),
    missingRoles,
    anonymisedKeys: replacedKeys,
  };

  const write = (name: string, data: unknown) => writeFileSync(resolve(HERE, name), `${JSON.stringify(data, null, 2)}\n`);
  write("base.json", feed);
  write("base.meta.json", meta);
  write("index.json", index);
  console.log(`wrote base.json (${meta.counts.events} events, ${meta.counts.termine} termine), missing roles: ${missingRoles.join(", ") || "none"}`);
}

const fromIdx = process.argv.indexOf("--from");
const rawFile = fromIdx > -1 ? resolve(process.argv[fromIdx + 1]) : await fetchRaw();
derive(rawFile);
