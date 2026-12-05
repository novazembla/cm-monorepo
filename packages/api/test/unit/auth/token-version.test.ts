/**
 * The token version: a token carries the version of its user at issue time, a token without the claim
 * counts as version 0, and an access token whose version differs from the user's is not accepted.
 * The database read is replaced, so no DB is needed.
 *
 * Targets:
 * - packages/api/src/auth/authenticateRequest.ts › authenticateRequest, tokenVersionOf, classifyToken
 * - packages/api/src/services/serviceToken.ts › generateToken
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addMinutes } from "date-fns";

const state = vi.hoisted(() => ({
  current: {
    userBanned: false,
    tokenVersion: 0,
    tokens: [] as { id: number }[],
  } as {
    userBanned: boolean;
    tokenVersion: number;
    tokens: { id: number }[];
  } | null,
}));
vi.mock("../../../src/dao/token", () => ({
  daoTokenAccessState: vi.fn(async () => state.current),
}));

import {
  authenticateRequest,
  tokenVersionOf,
} from "../../../src/auth/authenticateRequest";
import { generateToken } from "../../../src/services/serviceToken";

const access = (tokenVersion?: number) =>
  generateToken(
    "backend",
    { id: 5, scope: "backend" },
    "editor",
    addMinutes(new Date(), 10),
    "access",
    undefined,
    tokenVersion
  );

const outcome = async (token: string) =>
  (
    await authenticateRequest(
      {
        headers: { authorization: `Bearer ${token}` },
        cookies: {},
      } as unknown as Parameters<typeof authenticateRequest>[0],
      { previewAllowed: false }
    )
  ).bearer.outcome;

beforeEach(() => {
  state.current = { userBanned: false, tokenVersion: 0, tokens: [] };
});

describe("token version", () => {
  it("a payload without the claim counts as version 0", () => {
    expect(tokenVersionOf({})).toBe(0);
    expect(tokenVersionOf({ tv: 3 })).toBe(3);
  });

  it("a token without the claim is accepted for a user at version 0", async () => {
    expect(await outcome(access())).toBe("accepted");
  });

  it("a token of version 0 is refused for a user at version 1", async () => {
    state.current = { userBanned: false, tokenVersion: 1, tokens: [] };
    expect(await outcome(access(0))).toBe("revoked");
    expect(await outcome(access())).toBe("revoked");
  });

  it("a token of the user's current version is accepted", async () => {
    state.current = { userBanned: false, tokenVersion: 2, tokens: [] };
    expect(await outcome(access(2))).toBe("accepted");
  });

  it("a banned user, a missing user and a revoked token are refused", async () => {
    state.current = { userBanned: true, tokenVersion: 0, tokens: [] };
    expect(await outcome(access())).toBe("revoked");
    state.current = null;
    expect(await outcome(access())).toBe("revoked");
    state.current = { userBanned: false, tokenVersion: 0, tokens: [{ id: 1 }] };
    expect(await outcome(access())).toBe("revoked");
  });
});
