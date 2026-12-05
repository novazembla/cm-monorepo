/**
 * Entry for the location job scripts in e2e (spawned by support/jobs.ts with tsx, cwd e2e/.cwd):
 *   tsx e2e/support/job-entry.ts <processLocationDataImportFile|processLocationDataExportFile> --importId=7
 * Points the job's config at the stack's geocoder stubs (base URLs, both provider keys,
 * throttle 0) BEFORE the script module loads, then calls the script's exported run(argv) and
 * exits like the script's own CLI block (0 when run() resolves, 1 when it rejects). Without
 * this a fresh job process would geocode against the real Nominatim/HERE.
 */
import { e2eGeocoderApiConfig, readGeocoderState } from "./geocoder";

const LOCATION_SCRIPTS = [
  "processLocationDataImportFile",
  "processLocationDataExportFile",
] as const;

const [script, ...argv] = process.argv.slice(2);
if (!(LOCATION_SCRIPTS as readonly string[]).includes(script)) {
  console.error(`[job-entry] unknown location script "${script}"`);
  process.exit(2);
}

// the real update type demands the full config, while the job accepts a partial override
const config = (await import(
  "../../packages/api/src/config/index.ts"
)) as unknown as { updateApiConfig(update: Record<string, unknown>): unknown };
config.updateApiConfig({
  ...e2eGeocoderApiConfig(readGeocoderState()),
  geoCodingThrottle: 0,
});

const mod = (await import(`../../packages/api/src/scripts/${script}.ts`)) as {
  run?: (argv: string[]) => Promise<unknown>;
};
if (typeof mod.run !== "function") {
  console.error(`[job-entry] ${script} exports no run()`);
  process.exit(2);
}
try {
  await mod.run(argv);
  process.exit(0);
} catch (err) {
  console.error(
    `[job-entry] ${script} failed: ${(err as { message?: string })?.message ?? err}`
  );
  process.exit(1);
}
