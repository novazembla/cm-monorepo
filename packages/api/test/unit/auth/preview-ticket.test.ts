/**
 * The preview ticket seal and the path check. The ticket is opened with an opener written apart
 * from the seal (`test/support/preview-ticket.ts`), the way the website opens it.
 */
import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  PREVIEW_PATH_MAX_LENGTH,
  isPreviewPath,
  sealPreviewTicket,
  type PreviewTicketPayload,
} from "../../../src/services/servicePreviewTicket";
import {
  TEST_PREVIEW_KEY,
  openPreviewTicket,
} from "../../support/preview-ticket";

const payload: PreviewTicketPayload = {
  token: "header.payload.signature",
  path: "/de/event/x?y=1",
  exp: 1_900_000_000,
};

/** flips one bit of the byte at `index` of the decoded body */
const flipBit = (ticket: string, index: number): string => {
  const [prefix, body] = ticket.split(".") as [string, string];
  const raw = Buffer.from(body, "base64url");
  raw[index] = (raw[index] ?? 0) ^ 1;
  return `${prefix}.${raw.toString("base64url")}`;
};

describe("sealPreviewTicket", () => {
  it("a sealed ticket opens to the same payload", () => {
    const ticket = sealPreviewTicket(payload, TEST_PREVIEW_KEY);
    expect(ticket.startsWith("v1.")).toBe(true);
    expect(openPreviewTicket(ticket, TEST_PREVIEW_KEY)).toEqual(payload);
  });

  it("two seals of the same payload differ", () => {
    expect(sealPreviewTicket(payload, TEST_PREVIEW_KEY)).not.toBe(
      sealPreviewTicket(payload, TEST_PREVIEW_KEY)
    );
  });

  it("a flipped bit in the IV, the ciphertext or the tag gives null", () => {
    const ticket = sealPreviewTicket(payload, TEST_PREVIEW_KEY);
    const length = Buffer.from(ticket.slice(3), "base64url").length;
    for (const index of [0, 12, length - 1]) {
      expect(
        openPreviewTicket(flipBit(ticket, index), TEST_PREVIEW_KEY)
      ).toBeNull();
    }
  });

  it("another version prefix or none gives null", () => {
    const ticket = sealPreviewTicket(payload, TEST_PREVIEW_KEY);
    expect(
      openPreviewTicket(`v2.${ticket.slice(3)}`, TEST_PREVIEW_KEY)
    ).toBeNull();
    expect(openPreviewTicket(ticket.slice(3), TEST_PREVIEW_KEY)).toBeNull();
  });

  it("a foreign character in the body gives null", () => {
    const ticket = sealPreviewTicket(payload, TEST_PREVIEW_KEY);
    expect(openPreviewTicket(`${ticket}=`, TEST_PREVIEW_KEY)).toBeNull();
    expect(openPreviewTicket(`${ticket}+/`, TEST_PREVIEW_KEY)).toBeNull();
    expect(
      openPreviewTicket(
        `${ticket.slice(0, 20)} ${ticket.slice(20)}`,
        TEST_PREVIEW_KEY
      )
    ).toBeNull();
  });

  it("a truncated ticket gives null", () => {
    const ticket = sealPreviewTicket(payload, TEST_PREVIEW_KEY);
    expect(
      openPreviewTicket(ticket.slice(0, ticket.length - 4), TEST_PREVIEW_KEY)
    ).toBeNull();
    expect(openPreviewTicket("v1.", TEST_PREVIEW_KEY)).toBeNull();
    expect(openPreviewTicket("v1.AAAA", TEST_PREVIEW_KEY)).toBeNull();
  });

  it("another key gives null", () => {
    const ticket = sealPreviewTicket(payload, TEST_PREVIEW_KEY);
    expect(openPreviewTicket(ticket, randomBytes(32))).toBeNull();
  });

  it("an exp in the past survives the round trip, so expiry is detectable by exp", () => {
    const past = { ...payload, exp: 1_000 };
    const opened = openPreviewTicket(
      sealPreviewTicket(past, TEST_PREVIEW_KEY),
      TEST_PREVIEW_KEY
    );
    expect(opened?.exp).toBe(1_000);
  });
});

describe("isPreviewPath", () => {
  it("accepts a root path, a path with a query and a path of the maximal length", () => {
    expect(isPreviewPath("/")).toBe(true);
    expect(isPreviewPath("/de/event/x?y=1")).toBe(true);
    expect(isPreviewPath(`/${"a".repeat(PREVIEW_PATH_MAX_LENGTH - 1)}`)).toBe(
      true
    );
  });

  it("refuses an empty path, a relative path, a path to another host, control characters, DEL, non-ASCII characters and a path that is too long", () => {
    for (const bad of [
      "",
      "foo",
      "//evil.com",
      "/\\evil",
      "/a\nb",
      "/a\u0000",
      "/a\u007f",
      "/€",
      "/ä",
      `/${"a".repeat(PREVIEW_PATH_MAX_LENGTH)}`,
    ]) {
      expect(isPreviewPath(bad), JSON.stringify(bad)).toBe(false);
    }
  });
});
