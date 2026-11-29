/**
 * The claim key of a suggestion image made by a factory, which never went through `/suggestionImage`.
 *
 *   const image = await f.image({ ownerId, type: "suggestion", status: ImageStatus.UPLOADED });
 *   const claimKey = await suggestionClaimKey(image);   // what the upload answer would have carried
 *
 * It calls the production function of the in-process API, so the key matches its secret. Call it
 * after `startTestApi()`. A test that uploads through `/suggestionImage` reads `claimKey` from the
 * answer instead.
 */
import { apiModule } from "./interleave";

export async function suggestionClaimKey(image: {
  id: number;
  nanoid: string;
}): Promise<string> {
  const { imageClaimKey } = await apiModule<
    typeof import("../../src/utils/imageClaimKey")
  >("utils/imageClaimKey");
  return imageClaimKey(image);
}
