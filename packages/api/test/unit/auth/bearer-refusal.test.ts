/**
 * Which requests are refused before execution because of their Bearer token: every outcome that is not "accepted" on
 * every operation, except the session refresh and, on a preview read, a preview token that is not accepted
 * (expired, revoked, bad signature) or a token that cannot be read at all (both run as an anonymous caller).
 *
 * Targets:
 * - packages/api/src/auth/bearerRefusal.ts › shouldRefuseBearer
 */
import { describe, expect, it } from "vitest";
import { parse } from "graphql";
import {
  refusesShareOperation,
  shouldRefuseBearer,
} from "../../../src/auth/bearerRefusal";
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

  it.each(["expired", "revoked", "invalid"] as const)(
    "lets a %s preview token through on a preview read only",
    (outcome) => {
      expect(shouldRefuseBearer(auth(outcome, "preview"), PREVIEW_READ)).toBe(
        false
      );
      expect(shouldRefuseBearer(auth(outcome, "preview"), PUBLIC_READ)).toBe(
        true
      );
    }
  );

  it("lets a token that cannot be read through on a preview read only", () => {
    expect(shouldRefuseBearer(auth("invalid"), PREVIEW_READ)).toBe(false);
    expect(shouldRefuseBearer(auth("invalid"), PUBLIC_READ)).toBe(true);
  });

  it("refuses an access token that is not accepted on a preview read too (the admin app gets its refresh hint)", () => {
    for (const outcome of ["expired", "revoked", "invalid"] as const)
      expect(shouldRefuseBearer(auth(outcome, "access"), PREVIEW_READ)).toBe(
        true
      );
  });

  it("refuses a refresh token and a token without a type on a preview read", () => {
    expect(
      shouldRefuseBearer(auth("wrong-type", "refresh"), PREVIEW_READ)
    ).toBe(true);
    expect(shouldRefuseBearer(auth("wrong-type"), PREVIEW_READ)).toBe(true);
  });

  it("refuses a preview token outside the preview reads", () => {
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

const SHARE_SESSION_OPERATIONS = [
  `mutation { authShareLogin(token: "x") { recordId } }`,
  `mutation { authShareRefresh { recordId } }`,
  `mutation { authShareLogout { result } }`,
  `mutation { __typename authShareRefresh { recordId } }`,
].map((source) => parse(source));

describe("the operations of a share session", () => {
  it.each(REFUSED)(
    "run whatever the Bearer outcome is (%s), as they read only the link token or the share cookie",
    (outcome) => {
      for (const doc of SHARE_SESSION_OPERATIONS)
        expect(shouldRefuseBearer(auth(outcome, "access"), doc)).toBe(false);
    }
  );

  it("are not exempt next to another root field", () => {
    expect(
      shouldRefuseBearer(
        auth("expired", "access"),
        parse(
          `mutation { authShareRefresh { recordId } authLogout(userId: 1) { result } }`
        )
      )
    ).toBe(true);
  });
});

describe("refusesShareOperation", () => {
  const shareAuth = (outcome: Outcome, withShare = true): RequestAuth => ({
    ...auth(outcome, "share"),
    ...(withShare
      ? {
          share: {
            linkId: 1,
            sessionId: 1,
            linkExpiresAt: new Date(),
            grant: {
              subject: "Location" as const,
              recordId: 1,
              creatorId: 1,
              imageIds: [],
              editableImageIds: [],
            },
          },
        }
      : {}),
  });

  it("refuses an accepted share token on an operation outside the list", () => {
    expect(refusesShareOperation(shareAuth("accepted"), PUBLIC_READ)).toBe(
      true
    );
    expect(refusesShareOperation(shareAuth("accepted"), MUTATION)).toBe(true);
  });

  it("lets an accepted share token run an operation of the list", () => {
    expect(
      refusesShareOperation(
        shareAuth("accepted"),
        parse("query { location(id: 1) { id } }")
      )
    ).toBe(false);
  });

  it("does not judge the preview token of an edit link: it is accepted on the preview reads only", () => {
    const preview: RequestAuth = {
      ...shareAuth("accepted"),
      bearer: { provided: true, outcome: "accepted", tokenType: "preview" },
    };

    expect(refusesShareOperation(preview, PREVIEW_READ)).toBe(false);
  });

  it("does not look at tokens that are not share tokens or not accepted", () => {
    expect(refusesShareOperation(auth("accepted", "access"), MUTATION)).toBe(
      false
    );
    expect(refusesShareOperation(shareAuth("none", false), MUTATION)).toBe(
      false
    );
    expect(refusesShareOperation(shareAuth("revoked"), MUTATION)).toBe(false);
  });
});
