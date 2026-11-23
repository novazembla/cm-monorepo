/**
 * Watches the writes of the export scripts at the database level (the scripts create
 * their own Prisma client, so spies cannot reach them): a trigger copies the status and
 * log of every update of a DataExport row into `export_audit.writes`.
 *
 * Optionally, the trigger also runs `onFirstWriteMatching.sql` once, on the first write
 * whose log contains `onFirstWriteMatching.logText` – a way to change data while an
 * export run is between two steps.
 *
 * Trigger and table live in their own schema, so the per-test TRUNCATE of the public
 * tables never meets them. Call `installExportAudit()` in `beforeAll`, `resetExportAudit()`
 * in `beforeEach` and `removeExportAudit()` in `afterAll`.
 */
import { sql } from "../../support/db";

export type ExportWrite = { status: number; log: string[] };

export async function installExportAudit(onFirstWriteMatching?: {
  logText: string;
  sql: string;
}) {
  await sql(`CREATE SCHEMA IF NOT EXISTS export_audit`);
  await sql(
    `CREATE TABLE IF NOT EXISTS export_audit.writes (seq serial PRIMARY KEY, export_id int, status int, log jsonb)`
  );
  await sql(`CREATE TABLE IF NOT EXISTS export_audit.fired (done boolean)`);
  const hook = onFirstWriteMatching
    ? `
      IF NEW.log::text LIKE ${quote(
        `%${onFirstWriteMatching.logText}%`
      )} AND NOT EXISTS (SELECT 1 FROM export_audit.fired) THEN
        INSERT INTO export_audit.fired VALUES (true);
        ${onFirstWriteMatching.sql};
      END IF;`
    : "";
  await sql(`
    CREATE OR REPLACE FUNCTION export_audit.record() RETURNS trigger AS $$
    BEGIN
      INSERT INTO export_audit.writes (export_id, status, log) VALUES (NEW.id, NEW.status, NEW.log);
      ${hook}
      RETURN NEW;
    END $$ LANGUAGE plpgsql`);
  await sql(`DROP TRIGGER IF EXISTS export_audit ON "DataExport"`);
  await sql(
    `CREATE TRIGGER export_audit AFTER UPDATE ON "DataExport" FOR EACH ROW EXECUTE FUNCTION export_audit.record()`
  );
}

export async function resetExportAudit() {
  await sql(`TRUNCATE export_audit.writes, export_audit.fired`);
}

export async function removeExportAudit() {
  await sql(`DROP TRIGGER IF EXISTS export_audit ON "DataExport"`);
  await sql(`DROP SCHEMA IF EXISTS export_audit CASCADE`);
}

export const exportWrites = (id: number) =>
  sql<ExportWrite>(
    `SELECT status, log FROM export_audit.writes WHERE export_id = $1 ORDER BY seq`,
    [id]
  );

const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;
