import { createDecipheriv } from "node:crypto";

import {
  PREVIEW_TICKET_AAD,
  PREVIEW_TICKET_VERSION,
  type PreviewTicketPayload,
} from "../../src/services/servicePreviewTicket";

/** The test value of PREVIEW_KEY, as bytes. */
export const TEST_PREVIEW_KEY = Buffer.from(
  "7e577e577e577e577e577e577e577e577e577e577e577e577e577e577e577e57",
  "hex"
);

/**
 * Opens a ticket the way the website does, written apart from the seal. Any
 * failure gives null. It does not check `exp`: the caller compares it.
 */
export const openPreviewTicket = (
  ticket: string,
  key: Buffer
): PreviewTicketPayload | null => {
  const dot = ticket.indexOf(".");
  if (dot < 0 || ticket.slice(0, dot) !== PREVIEW_TICKET_VERSION) return null;
  const body = ticket.slice(dot + 1);
  // Buffer.from(…, "base64url") silently skips foreign characters
  if (!/^[A-Za-z0-9_-]+$/.test(body)) return null;
  const raw = Buffer.from(body, "base64url");
  if (raw.length < 12 + 16 + 1) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12), {
      authTagLength: 16,
    });
    decipher.setAAD(Buffer.from(PREVIEW_TICKET_AAD));
    decipher.setAuthTag(raw.subarray(raw.length - 16));
    const plain = Buffer.concat([
      decipher.update(raw.subarray(12, raw.length - 16)),
      decipher.final(),
    ]).toString("utf8");
    const parsed = JSON.parse(plain) as PreviewTicketPayload;
    if (
      typeof parsed?.token !== "string" ||
      typeof parsed?.path !== "string" ||
      typeof parsed?.exp !== "number"
    )
      return null;
    return { token: parsed.token, path: parsed.path, exp: parsed.exp };
  } catch {
    return null;
  }
};
