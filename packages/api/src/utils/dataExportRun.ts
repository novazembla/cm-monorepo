import { DataExportStatus } from "@culturemap/core";
import type { ApiPrismaClient } from "../db/client.js";

/**
 * Shared parts of the export scripts (location and event export).
 *
 * Batches: a run reads the ids of every matching row in the requested order first, then
 * loads the rows with their relations EXPORT_BATCH_SIZE at a time and writes each batch
 * before loading the next one, so memory does not grow with the size of the export.
 *
 * Progress: after each batch the run saves its log. The stored log shows how far a run
 * got, and each save moves `updatedAt`, which the housekeeping run uses to spot a run
 * that died.
 */
export const DEFAULT_EXPORT_BATCH_SIZE = 500;

export const exportBatchSize = (): number => {
  const size = parseInt(process.env.EXPORT_BATCH_SIZE ?? "", 10);
  return Number.isFinite(size) && size > 0 ? size : DEFAULT_EXPORT_BATCH_SIZE;
};

/**
 * The stored `orderBy` of an export as a list, with `id` as the last key: rows with
 * equal sort values keep one fixed order, so the order of the file is fully defined.
 */
export const exportOrderBy = (orderBy: unknown): Record<string, unknown>[] => {
  const list = (
    Array.isArray(orderBy) ? orderBy : orderBy ? [orderBy] : []
  ).filter((o): o is Record<string, unknown> => !!o && typeof o === "object");
  return list.some((o) => Object.keys(o).includes("id"))
    ? list
    : [...list, { id: "asc" }];
};

/**
 * Yields the rows in batches: `ids` returns every matching id in export order, `load`
 * returns the rows of one batch of ids (in any order; they are put back into order here).
 * A row deleted after the ids were read is left out.
 */
export async function* exportBatches<T extends { id: number }>(
  ids: number[],
  load: (batchIds: number[]) => Promise<T[]>,
  batchSize: number = exportBatchSize()
): AsyncGenerator<T[]> {
  for (let start = 0; start < ids.length; start += batchSize) {
    const batchIds = ids.slice(start, start + batchSize);
    const rows = await load(batchIds);
    const byId = new Map(rows.map((row) => [row.id, row]));
    yield batchIds.flatMap((id) => {
      const row = byId.get(id);
      return row ? [row] : [];
    });
  }
}

/** saves log and errors only; the status stays as it is */
export const saveExportProgress = (
  prisma: ApiPrismaClient,
  id: number,
  log: string[],
  errors: string[]
) =>
  prisma.dataExport.update({
    data: { log, errors },
    where: { id },
  });

export const exportLoadingMessage = (lang: string, count: number) =>
  lang === "de"
    ? `${count} Einträge gefunden, lade und schreibe sie in Blöcken`
    : `Found ${count} items, loading and writing them in batches`;

export const exportRowsMessage = (lang: string, done: number, total: number) =>
  lang === "de"
    ? `${done} von ${total} Einträgen geschrieben`
    : `Wrote ${done} of ${total} items`;

/**
 * A run that must not touch its export: the export does not exist, or another run owns
 * it. The script ends non-zero and leaves status, log and errors as they are.
 */
export class ExportRunRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExportRunRefused";
  }
}

/**
 * A run may start on an export in PROCESS. Housekeeping claims an export (PROCESS →
 * PROCESSING) before it starts the script and passes `--claimed`; such a run may start
 * on the export in PROCESSING.
 */
export const exportMayRun = (
  status: number | null | undefined,
  claimed: boolean
) =>
  status === DataExportStatus.PROCESS ||
  (claimed && status === DataExportStatus.PROCESSING);
