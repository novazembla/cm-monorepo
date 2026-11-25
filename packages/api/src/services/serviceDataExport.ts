import type { DataExport } from "../generated/prisma/client.js";
import httpStatus from "http-status";
import { ApiError } from "../utils/index.js";
import { daoDataExport, daoFileSetToDelete } from "../dao/index.js";
import { DataExportStatus, defineSystemAbility } from "@culturemap/core";
import type { AppAbility } from "@culturemap/core";

export const dataExportDelete = async (
  ability: AppAbility,
  id: number
): Promise<DataExport> => {
  const dataExportInDb: DataExport = await daoDataExport.getById(ability, id);

  if (!dataExportInDb)
    throw new ApiError(
      httpStatus.INTERNAL_SERVER_ERROR,
      "DataExport could not be deleted"
    );

  if (dataExportInDb.status === DataExportStatus.PROCESSING)
    throw new ApiError(
      httpStatus.INTERNAL_SERVER_ERROR,
      "DataExport could not be deleted"
    );

  // the right to delete the export covers its file
  if (dataExportInDb?.fileId)
    await daoFileSetToDelete(
      defineSystemAbility(),
      dataExportInDb.fileId,
      "dataExports"
    );

  return daoDataExport.delete(ability, id);
};

export default dataExportDelete;
