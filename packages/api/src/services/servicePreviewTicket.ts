import { createCipheriv, randomBytes } from "node:crypto";

export const PREVIEW_TICKET_VERSION = "v1";
export const PREVIEW_TICKET_AAD = "cm-preview-ticket:v1";
export const PREVIEW_TICKET_SECONDS = 120;
export const PREVIEW_PATH_MAX_LENGTH = 512;

export interface PreviewTicketPayload {
  token: string;
  path: string;
  /** Unix seconds, an integer */
  exp: number;
}

const isPrintableAscii = (value: string): boolean =>
  [...value].every((char) => {
    const code = char.codePointAt(0) ?? 0;
    return code >= 0x20 && code <= 0x7e;
  });

/**
 * A site path starts with a single slash (not `//` or `/\`), has printable ASCII
 * characters only and a bounded length: the website puts it in a Location header,
 * which Node refuses when it holds other characters.
 */
export const isPreviewPath = (path: string): boolean =>
  path.length <= PREVIEW_PATH_MAX_LENGTH &&
  isPrintableAscii(path) &&
  path.startsWith("/") &&
  !path.startsWith("//") &&
  !path.startsWith("/\\");

/**
 * Seals the payload so that only the website server, which holds the same key,
 * can read it: the version prefix, then base64url (no padding) of the IV, the
 * ciphertext and the tag (AES-256-GCM).
 */
export const sealPreviewTicket = (
  payload: PreviewTicketPayload,
  key: Buffer
): string => {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv, {
    authTagLength: 16,
  });
  cipher.setAAD(Buffer.from(PREVIEW_TICKET_AAD));
  const ciphertext = Buffer.concat([
    cipher.update(
      JSON.stringify({
        token: payload.token,
        path: payload.path,
        exp: payload.exp,
      }),
      "utf8"
    ),
    cipher.final(),
  ]);
  const body = Buffer.concat([iv, ciphertext, cipher.getAuthTag()]);
  return `${PREVIEW_TICKET_VERSION}.${body.toString("base64url")}`;
};
