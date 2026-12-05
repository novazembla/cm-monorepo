import type { File } from "../generated/prisma/client.js";
import { fileCreate, fileGetUploadInfo } from "../services/serviceFile.js";
import { sessionApiUser } from "../uploads/createUploadRoute.js";
import type { UploadRouteSpec } from "../uploads/createUploadRoute.js";
import { createFileMetaInfo } from "./shared.js";

/** documents are only stored; linking one to an import goes through the import route */
export const fileUploadSpec: UploadRouteSpec<File> = {
  kind: "documents",
  field: "file",
  access: "session",
  mayUpload: (ability) => ability.can("create", "File"),
  destination: async () => (await fileGetUploadInfo(false)).path,
  connectWith: { model: "File", keys: [] },
  handle: async ({ caller, file, connectWith, keep }) => {
    const created = await fileCreate(
      caller.ability,
      sessionApiUser(caller).id,
      file.nanoid,
      createFileMetaInfo(file, false),
      connectWith
    );
    keep();
    return created;
  },
};
