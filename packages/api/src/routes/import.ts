import httpStatus from "http-status";
import { DataImportStatus } from "@culturemap/core";
import type { DataImport, File } from "../generated/prisma/client.js";

import { daoDataImport } from "../dao/index.js";
import { fileCreate, fileGetUploadInfo } from "../services/serviceFile.js";
import { dataImportParseInitialCsv } from "../services/serviceDataImport.js";
import { sessionApiUser } from "../uploads/createUploadRoute.js";
import type {
  UploadContext,
  UploadRouteSpec,
} from "../uploads/createUploadRoute.js";
import { ApiError } from "../utils/ApiError.js";
import { createFileMetaInfo } from "./shared.js";

/** the answer when the CSV cannot be used: no file, the reasons as the import screen lists them */
interface ImportAnswer {
  file: File | null;
  initialParseResult: {
    errors: string[];
    log: string[];
    warnings: string[];
    mapping: unknown[];
  };
}

const refusedCsv = (errors: string[]): ImportAnswer => ({
  file: null,
  initialParseResult: { errors, log: [], warnings: [], mapping: [] },
});

const notACsvMessage = (lang: string) =>
  lang === "de"
    ? "Die hochgeladene Datei ist keine gültige CSV-Datei (UTF-8-Text mit Trennzeichen)"
    : "The uploaded file is not a valid CSV file (UTF-8 text with a delimiter)";

const importIdOf = (connectWith: Record<string, unknown>): number => {
  const id = (
    connectWith.dataImports as { connect?: { id?: unknown } } | undefined
  )?.connect?.id;
  if (!Number.isInteger(id))
    throw new ApiError(httpStatus.BAD_REQUEST, "DataImport file upload failed");
  return id as number;
};

/** the import of the form; it must be the caller's own */
const ownImport = async (ctx: UploadContext): Promise<DataImport> => {
  const id = importIdOf(ctx.connectWith);

  let found: DataImport;
  try {
    found = await daoDataImport.getById(ctx.caller.ability, id);
  } catch (err) {
    if (
      (err as { statusCode?: number } | null)?.statusCode ===
      httpStatus.NOT_FOUND
    )
      throw new ApiError(
        httpStatus.BAD_REQUEST,
        "DataImport file upload failed"
      );
    throw err;
  }

  if (found.ownerId !== sessionApiUser(ctx.caller).id)
    throw new ApiError(httpStatus.FORBIDDEN, "Access Denied");

  return found;
};

export const importUploadSpec: UploadRouteSpec<ImportAnswer> = {
  kind: "import",
  field: "file",
  access: "session",
  mayUpload: (ability) => ability.can("update", "DataImport"),
  destination: async () => (await fileGetUploadInfo(true)).path,
  connectWith: { model: "File", keys: ["dataImports"] },
  prepare: async (ctx) => ({ dataImport: await ownImport(ctx) }),
  onContentRefused: async ({ prepared }) =>
    refusedCsv([
      notACsvMessage((prepared.dataImport as DataImport).lang ?? "en"),
    ]),
  handle: async ({ caller, file, connectWith, prepared, keep }) => {
    const dataImport = prepared.dataImport as DataImport;

    const initialParseResult = await dataImportParseInitialCsv(
      dataImport.type ?? "none",
      file.path,
      5,
      dataImport.lang ?? "en"
    );
    if (initialParseResult.errors.length > 0)
      return { file: null, initialParseResult };

    const created = await fileCreate(
      caller.ability,
      sessionApiUser(caller).id,
      file.nanoid,
      createFileMetaInfo(file, true),
      connectWith
    );
    keep();

    await daoDataImport.update(caller.ability, dataImport.id, {
      log: initialParseResult.log,
      errors: initialParseResult.errors,
      warnings: initialParseResult.warnings,
      mapping: initialParseResult.mapping,
      status: DataImportStatus.ASSIGN,
    });

    return { file: created, initialParseResult };
  },
};
