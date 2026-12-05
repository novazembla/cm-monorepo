import { createHmac, timingSafeEqual } from "node:crypto";
import httpStatus from "http-status";
import { getApiConfig } from "../config/index.js";
import { ApiError } from "./ApiError.js";

const CLAIM_LABEL = "suggestion-image-claim";

/**
 * The key that proves who uploaded a suggestion image: only the upload's own
 * answer carries it. The id and the `nanoid` of an image are readable by
 * everybody, so the key is derived from them with the server's secret and is
 * never stored. Without a secret nobody could tell a key from a guess, so
 * there is no key at all.
 */
export const imageClaimKey = (image: {
  id: number;
  nanoid: string;
}): string => {
  const { secret } = getApiConfig().jwt;
  if (!secret)
    throw new ApiError(
      httpStatus.INTERNAL_SERVER_ERROR,
      "Image claim key needs a configured secret"
    );

  return createHmac("sha256", secret)
    .update(`${CLAIM_LABEL}:${image.id}:${image.nanoid}`)
    .digest("base64url");
};

/** compares in constant time; anything but the exact key is refused */
export const imageClaimKeyMatches = async (
  image: { id: number; nanoid: string },
  claimKey: unknown
): Promise<boolean> => {
  if (typeof claimKey !== "string") return false;

  const expected = Buffer.from(imageClaimKey(image));
  const given = Buffer.from(claimKey);

  return given.length === expected.length && timingSafeEqual(given, expected);
};
