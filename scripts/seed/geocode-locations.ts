/**
 * One-off authoring script: coordinates for the addresses in packages/api/src/db/seed/dev/data/locations.ts.
 * Not run by the seed. Needs network (Nominatim, 1 request/s, generic User-Agent) only for addresses that are
 * not yet in the output file, so reruns are offline.
 *
 *   node node_modules/tsx/dist/cli.mjs scripts/seed/geocode-locations.ts
 *
 * Writes packages/api/src/db/seed/dev/assets/coordinates.json:
 *   { "<street> <number>[, <postCode>]": { lat, lng, postCode, suburb, inArea } }
 * Fails when an address is not found, lies outside Berlin-Lichtenberg, or outside the seed area.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ALL_ADDRESSES,
  addressKey,
} from "../../packages/api/src/db/seed/dev/data/locations";
import type { Street } from "../../packages/api/src/db/seed/dev/data/locations";
import { inArea } from "./area";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT_FILE = join(
  REPO_ROOT,
  "packages/api/src/db/seed/dev/assets/coordinates.json"
);
const USER_AGENT = "culturemap-dev-seed-build/1.0 (open source dev tooling)";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Hit = {
  lat: number;
  lng: number;
  postCode: string;
  suburb: string;
  borough: string;
  inArea: boolean;
};

async function lookup(a: Street): Promise<Hit | null> {
  const params = new URLSearchParams({
    format: "jsonv2",
    limit: "1",
    addressdetails: "1",
    countrycodes: "de",
    street: `${a.number} ${a.street}`,
    city: "Berlin",
    ...(a.postCode ? { postalcode: a.postCode } : {}),
  });
  const res = await fetch(
    `https://nominatim.openstreetmap.org/search?${params}`,
    { headers: { "User-Agent": USER_AGENT } }
  );
  await sleep(1100);
  if (!res.ok) throw new Error(`Nominatim ${res.status} for ${addressKey(a)}`);
  const hits = (await res.json()) as {
    lat: string;
    lon: string;
    address?: {
      postcode?: string;
      suburb?: string;
      quarter?: string;
      borough?: string;
      city_district?: string;
    };
  }[];
  if (!hits.length) return null;
  const h = hits[0];
  const point = {
    lat: Number(Number(h.lat).toFixed(6)),
    lng: Number(Number(h.lon).toFixed(6)),
  };
  return {
    ...point,
    postCode: h.address?.postcode ?? "",
    suburb: h.address?.suburb ?? h.address?.quarter ?? "",
    borough: h.address?.borough ?? h.address?.city_district ?? "",
    inArea: inArea(point),
  };
}

async function main() {
  const known: Record<string, Hit> = existsSync(OUT_FILE)
    ? JSON.parse(readFileSync(OUT_FILE, "utf8"))
    : {};
  const out: Record<string, Hit> = {};
  const problems: string[] = [];
  const unique = [
    ...new Map(ALL_ADDRESSES.map((a) => [addressKey(a), a])).values(),
  ];
  for (const a of unique) {
    const key = addressKey(a);
    const hit = known[key] ?? (await lookup(a));
    if (!known[key])
      console.log(
        `${key}: ${hit ? `${hit.lat},${hit.lng} ${hit.postCode} ${hit.suburb} (${hit.borough})` : "NOT FOUND"}`
      );
    if (!hit) {
      problems.push(`${key}: not found`);
      continue;
    }
    if (!/lichtenberg/i.test(hit.borough))
      problems.push(`${key}: borough "${hit.borough}"`);
    if (!hit.inArea) problems.push(`${key}: outside the seed area`);
    out[key] = hit;
  }
  writeFileSync(OUT_FILE, `${JSON.stringify(out, null, 2)}\n`);
  console.log(`${Object.keys(out).length} addresses -> ${OUT_FILE}`);
  if (problems.length) {
    console.error(
      `\n${problems.length} problem(s):\n- ${problems.join("\n- ")}`
    );
    process.exit(1);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
