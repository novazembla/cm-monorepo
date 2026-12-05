import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import type { Term } from "../../generated/prisma/client.js";
import type { ApiPrismaClient } from "../../db/client.js";
import { getApiConfig, updateApiConfig } from "../../config/index.js";
import logger from "../../services/serviceLogging.js";
import { isMainModule } from "../../utils/isMainModule.js";
import { settingJson } from "../../utils/settings.js";

/** The exported `run()` of a job script: resolves when the job is done, rejects when it failed. */
type JobRun = (argv?: string[]) => Promise<unknown>;

/**
 * Merges the site configuration (`apps/api/culturemap.js` below the base directory, which is
 * not in git) into the configuration, as the API does at start-up. A job runs in a process of
 * its own that does not start the API, so without this it would work with the defaults. An
 * install without that file keeps the defaults.
 */
const loadSiteConfig = async () => {
  const file = path.join(getApiConfig().baseDir, "apps/api/culturemap.js");
  if (!fs.existsSync(file)) return;

  const module = await import(pathToFileURL(file).href);
  updateApiConfig(module.default ?? {});
};

/**
 * Wraps a job body into the script's exported `run()` and, when the file is executed
 * directly (`isMainModule(metaUrl)`), runs it: exit code 0 when `run()` resolves, 1 when
 * it rejects. `metaUrl` is the script's own `import.meta.url`, never this file's.
 *
 * The site configuration is loaded once per run, before the body starts.
 *
 * Call it as the last statement of the script, after the body and every module-level
 * constant the body reads: on a direct run the body starts at once.
 */
export const runJobCli = (
  metaUrl: string,
  name: string,
  body: (argv: string[]) => Promise<unknown>
): JobRun => {
  process.on("unhandledRejection", (reason: unknown /* promise */) => {
    logger.error(
      `Unhandled Rejection at: ${(reason as { stack?: string } | null | undefined)?.stack || reason}`
    );
  });

  const run: JobRun = async (argv = process.argv.slice(2)) => {
    await loadSiteConfig();
    return body(argv);
  };
  Object.defineProperty(run, "name", { value: name });

  if (isMainModule(metaUrl)) {
    run().then(
      () => process.exit(0),
      (err) => {
        logger.error(err);
        process.exit(1);
      }
    );
  }

  return run;
};

/** Creates the folder and every missing parent; returns the folder. */
export const ensureDir = (dir: string): string => {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
};

/**
 * A configuration error found before any row: its message is safe to store and to show
 * (no stack, no path).
 */
export class JobSetupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "JobSetupError";
  }
}

export type TaxMappingKey =
  | "eventType"
  | "typeOfInstitution"
  | "targetAudience"
  | "typeOfOrganisation"
  | "accessibility";

/** The labels of the admin settings screen "Mapped taxonomies". */
const TAX_MAPPING_LABELS: Record<TaxMappingKey, { en: string; de: string }> = {
  eventType: { en: "Event type", de: "Veranstaltungsart" },
  typeOfInstitution: { en: "Type of Institution", de: "Einrichtungsart" },
  targetAudience: { en: "Target Audience", de: "Angebote für" },
  typeOfOrganisation: { en: "Type of Organisation", de: "Trägerart" },
  accessibility: {
    en: "Accessibility Information Type",
    de: "Barrierefreiheitinformationen",
  },
};

/** The largest id of a database row (a 32-bit integer). */
const MAX_ID = 2147483647;

const taxMappingMessage = (keys: TaxMappingKey[], lang: string) => {
  const de = lang === "de";
  const list = keys
    .map(
      (key) =>
        `${TAX_MAPPING_LABELS[key][de ? "de" : "en"]} (taxMapping.${key})`
    )
    .join(", ");
  return de
    ? `Die Taxonomiezuweisung fehlt oder ist ungültig für: ${list}. Bitte unter Einstellungen › Taxonomiezuweisung festlegen.`
    : `The taxonomy mapping is missing or invalid for: ${list}. Set it in Settings › Mapped taxonomies.`;
};

/**
 * Reads the `taxMapping` setting and checks every requested key before any taxonomy is
 * read: present, a whole number from 1 to 2147483647 (a string or a number) and a taxonomy that
 * exists. Returns each taxonomy with its terms. When a key is bad it throws ONE
 * JobSetupError that names every bad key.
 */
export const loadMappedTaxonomies = async <K extends TaxMappingKey>(
  prisma: ApiPrismaClient,
  keys: K[],
  lang: string
): Promise<Record<K, { id: number; terms: Term[] }>> => {
  const setting = await prisma.setting.findFirst({
    where: { scope: "settings", key: "taxMapping" },
  });
  const mapping = settingJson<Record<string, unknown>>(setting) ?? {};

  const ids = keys.map((key) => {
    const raw = mapping[key];
    const text = raw === undefined || raw === null ? "" : String(raw).trim();
    const id = /^\d+$/.test(text) ? Number(text) : 0;
    // the id column is a 32-bit integer
    return id > 0 && id <= MAX_ID ? id : null;
  });

  const loaded = {} as Record<K, { id: number; terms: Term[] }>;
  const bad: K[] = [];
  for (const [i, key] of keys.entries()) {
    const id = ids[i];
    const taxonomy =
      id === null
        ? null
        : await prisma.taxonomy.findUnique({
            where: { id },
            include: { terms: { orderBy: { id: "asc" } } },
          });
    if (taxonomy) loaded[key] = { id: taxonomy.id, terms: taxonomy.terms };
    else bad.push(key);
  }

  if (bad.length > 0) throw new JobSetupError(taxMappingMessage(bad, lang));

  return loaded;
};
