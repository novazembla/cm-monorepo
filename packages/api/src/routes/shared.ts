import type {
  ApiFileMetaInformation,
  ApiImageMetaInformation,
} from "@culturemap/core";
import { getApiConfig } from "../config/index.js";
import type { StoredUpload } from "../uploads/createUploadRoute.js";

/** the folder of a stored upload as the URLs and the meta carry it: below the public or the import folder, with a leading slash */
const uploadFolderOf = (file: StoredUpload, isPrivate: boolean): string => {
  const apiConfig = getApiConfig();
  return file.dir.replace(
    `${apiConfig.baseDir}/${
      isPrivate ? apiConfig.importDir : apiConfig.publicDir
    }`,
    ""
  );
};

export const createFileMetaInfo = (
  file: StoredUpload,
  isPrivate: boolean
): ApiFileMetaInformation => {
  const apiConfig = getApiConfig();
  const uploadFolder = uploadFolderOf(file, isPrivate);

  return {
    uploadFolder,
    originalFileName: file.fileName,
    originalFileUrl: `${apiConfig.baseUrl.api}${uploadFolder}/${file.fileName}`,
    originalFilePath: file.path,
    mimeType: file.mimeType,
    size: file.size,
  };
};

export const createImageMetaInfo = (
  file: StoredUpload,
  imageType: "normal" | "square"
): ApiImageMetaInformation => ({
  ...createFileMetaInfo(file, false),
  imageType,
});
