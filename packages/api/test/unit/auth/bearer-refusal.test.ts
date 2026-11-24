/**
 * Which requests are refused before execution because of their Bearer token: every outcome that is not "accepted" on
 * every operation, except the session refresh and an expired preview token on a preview read.
 *
 * Targets:
 * - packages/api/src/auth/bearerRefusal.ts › shouldRefuseBearer
 */
import { describe, expect, it } from "vitest";
import { parse } from "graphql";
import { shouldRefuseBearer } from "../../../src/auth/bearerRefusal";
import type { RequestAuth } from "../../../src/auth/authenticateRequest";

type Outcome = RequestAuth["bearer"]["outcome"];

const auth = (outcome: Outcome, tokenType?: string): RequestAuth => ({
  bearer: { provided: outcome !== "none", outcome, tokenType },
  apiUser: null,
  refresh: { provided: false, valid: false, apiUser: null },
});

const PUBLIC_READ = parse("query { events { totalCount } }");
const MUTATION = parse(
  `mutation { authPasswordRequest(scope: "backend", email: "a@b.de") { result } }`
);
const REFRESH = parse(
  `mutation { authRefresh(scope: "backend") { tokens { access { token } } } }`
);
const REFRESH_WITH_TYPENAME = parse(
  `mutation { __typename authRefresh(scope: "backend") { tokens { access { token } } } }`
);
const REFRESH_AND_LOGOUT = parse(
  `mutation { authRefresh(scope: "backend") { tokens { access { token } } } authLogout(userId: 1) { result } }`
);
const PREVIEW_READ = parse("query { event(id: 1) { id } }");

const REFUSED: Outcome[] = [
  "expired",
  "invalid",
  "wrong-type",
  "revoked",
  "preview-not-allowed",
];

describe("shouldRefuseBearer", () => {
  it.each(["none", "accepted"] as Outcome[])(
    "never refuses a request whose Bearer outcome is %s",
    (outcome) => {
      for (const doc of [PUBLIC_READ, MUTATION, REFRESH, PREVIEW_READ])
        expect(shouldRefuseBearer(auth(outcome), doc)).toBe(false);
    }
  );

  it.each(REFUSED)(
    "refuses %s on a public read and on a mutation",
    (outcome) => {
      expect(shouldRefuseBearer(auth(outcome, "access"), PUBLIC_READ)).toBe(
        true
      );
      expect(shouldRefuseBearer(auth(outcome, "access"), MUTATION)).toBe(true);
    }
  );

  it.each(REFUSED)(
    "lets the session refresh through whatever the Bearer outcome is (%s)",
    (outcome) => {
      expect(shouldRefuseBearer(auth(outcome, "access"), REFRESH)).toBe(false);
      expect(
        shouldRefuseBearer(auth(outcome, "access"), REFRESH_WITH_TYPENAME)
      ).toBe(false);
    }
  );

  it("refuses an operation that selects the refresh next to another root field", () => {
    expect(
      shouldRefuseBearer(auth("expired", "access"), REFRESH_AND_LOGOUT)
    ).toBe(true);
  });

  it("lets an expired preview token through on a preview read only", () => {
    expect(shouldRefuseBearer(auth("expired", "preview"), PREVIEW_READ)).toBe(
      false
    );
    expect(shouldRefuseBearer(auth("expired", "preview"), PUBLIC_READ)).toBe(
      true
    );
    expect(shouldRefuseBearer(auth("expired", "access"), PREVIEW_READ)).toBe(
      true
    );
  });

  it("refuses a preview token that is not an expired one, on a preview read too", () => {
    expect(shouldRefuseBearer(auth("revoked", "preview"), PREVIEW_READ)).toBe(
      true
    );
    expect(
      shouldRefuseBearer(auth("preview-not-allowed", "preview"), PUBLIC_READ)
    ).toBe(true);
  });

  it("goes by the selected operation", () => {
    const doc = parse(
      `query A { events { totalCount } } mutation B { authRefresh(scope: "backend") { tokens { access { token } } } }`
    );
    expect(shouldRefuseBearer(auth("expired", "access"), doc, "A")).toBe(true);
    expect(shouldRefuseBearer(auth("expired", "access"), doc, "B")).toBe(false);
    expect(shouldRefuseBearer(auth("expired", "access"), doc)).toBe(true);
  });
});
