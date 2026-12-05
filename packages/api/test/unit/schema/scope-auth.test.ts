/**
 * The authorization scopes of the Pothos builder: what a refused caller is answered, for every
 * kind of caller and every kind of check, through `maskError` as the server answers it. The
 * answers are the ones the Nexus `authorize` callbacks gave (same message, code and data).
 *
 * Targets:
 * - packages/api/src/schema/builder.ts › builder (scopeAuth: permission, permissionOrPublic, ability, rule; unauthorizedError)
 * - packages/api/src/errors/index.ts › authorizeRefusal
 *
 * Test-only mutation fields (and one query field, which a schema needs to execute) are added to the real builder; `src/schema/schema.ts` is not imported.
 * A check that throws a plain error with some other text is left out on purpose: its answer (the
 * raw text under UNAUTHENTICATED) is a recorded bug and has its own `[BUG]` test. The two plain
 * errors below carry the texts `authorizeRefusal` knows, which is what the builder's
 * `treatErrorsAsUnauthorized` setting lets reach it.
 */
import { describe, expect, it } from "vitest";
import { execute, parse } from "graphql";
import type { GraphQLError } from "graphql";
import {
  caslSubject,
  createAuthenticatedApiUser,
  defineAbilityFor,
  roles,
} from "@culturemap/core";
import type { RoleNames } from "@culturemap/core";

import { builder } from "../../../src/schema/builder";
import { AUTH_MESSAGES, refreshRequired } from "../../../src/errors";
import { authorizeApiUser } from "../../../src/schema/helpers/authorizeApiUser";
import isCurrentApiUser from "../../../src/schema/helpers/isCurrentApiUser";
import { maskError } from "../../../src/yoga/maskError";

type Kind = "anonymous" | "refreshOnly" | "badToken" | RoleNames;
const KINDS: Kind[] = [
  "anonymous",
  "refreshOnly",
  "badToken",
  "user",
  "contributor",
  "editor",
  "administrator",
];

/** A resolver context as `src/schema/context.ts` builds it, for one kind of caller. */
const contextFor = (kind: Kind) => {
  const loggedIn = !["anonymous", "refreshOnly", "badToken"].includes(kind);
  const role = (loggedIn ? kind : "user") as RoleNames;
  const user = createAuthenticatedApiUser(
    7,
    role,
    [role],
    roles.getExtendedPermissions(role),
    "backend"
  );
  const validRefresh = kind === "refreshOnly" || loggedIn;
  return {
    req: {},
    res: {},
    queryStartsWith: "",
    apiUser: loggedIn || kind === "refreshOnly" ? user : null,
    ability: defineAbilityFor(loggedIn ? user : null),
    auth: {},
    tokenInfo: {
      accessTokenProvided: loggedIn || kind === "badToken",
      refreshTokenProvided: validRefresh,
      validAccessTokenProvided: loggedIn,
      validRefreshTokenProvided: validRefresh,
    },
  };
};

const OK = "ok";
const DENIED = "Access Denied / FORBIDDEN";
const REFRESH = "Authentication failed (maybe refresh) / UNAUTHENTICATED";
const NOT_AUTHORIZED = "Not authorized / UNAUTHENTICATED";

type ResolverContext = Parameters<typeof authorizeApiUser>[0];

// answers per kind, in the order of KINDS: anonymous, refreshOnly, badToken, user, contributor, editor, administrator
const CHECKS: Record<
  string,
  { scopes: unknown; answers: Record<number, string[]> }
> = {
  permission: {
    scopes: { permission: "taxCreate" },
    answers: { 1: [DENIED, REFRESH, DENIED, DENIED, DENIED, OK, OK] },
  },
  permissionOrPublic: {
    scopes: { permissionOrPublic: "eventReadOwn" },
    answers: { 1: [OK, REFRESH, OK, OK, OK, OK, OK] },
  },
  // the subject is built from the argument: id 1 is an event import (editors may read it), id 7 is none
  ability: {
    scopes: (_p: unknown, args: { id: number }) => ({
      ability: {
        action: "read",
        subject: caslSubject("DataImport", {
          type: args.id === 1 ? "event" : "none",
        }),
      },
    }),
    answers: {
      1: [DENIED, REFRESH, DENIED, DENIED, DENIED, OK, OK],
      7: [DENIED, REFRESH, DENIED, DENIED, DENIED, DENIED, DENIED],
    },
  },
  // the permission and the caller being the user with that id (the contexts' user has id 7)
  compound: {
    scopes: (_p: unknown, args: { id: number }, ctx: ResolverContext) => ({
      rule: () =>
        authorizeApiUser(ctx, "profileRead") && isCurrentApiUser(ctx, args.id),
    }),
    answers: {
      1: [DENIED, REFRESH, DENIED, DENIED, DENIED, DENIED, DENIED],
      7: [DENIED, REFRESH, DENIED, OK, OK, OK, OK],
    },
  },
  returnsFalse: {
    scopes: { rule: () => false },
    answers: {
      1: [
        NOT_AUTHORIZED,
        NOT_AUTHORIZED,
        NOT_AUTHORIZED,
        DENIED,
        DENIED,
        DENIED,
        DENIED,
      ],
    },
  },
  refreshFlow: {
    scopes: (_p: unknown, _args: unknown, ctx: ResolverContext) => ({
      rule: () => authorizeApiUser(ctx, "canRefreshAccessToken", false, true),
    }),
    answers: { 1: [DENIED, OK, DENIED, OK, OK, OK, OK] },
  },
  plainThrowRejectedText: {
    scopes: {
      rule: () => {
        throw new Error(AUTH_MESSAGES.rejected);
      },
    },
    answers: { 1: [DENIED, DENIED, DENIED, DENIED, DENIED, DENIED, DENIED] },
  },
  plainThrowNotAuthorizedText: {
    scopes: {
      rule: async () => {
        throw new Error(AUTH_MESSAGES.notAuthorized);
      },
    },
    answers: {
      1: [
        NOT_AUTHORIZED,
        NOT_AUTHORIZED,
        NOT_AUTHORIZED,
        DENIED,
        DENIED,
        DENIED,
        DENIED,
      ],
    },
  },
  codedThrow: {
    scopes: {
      rule: async () => {
        throw refreshRequired();
      },
    },
    answers: {
      1: [REFRESH, REFRESH, REFRESH, REFRESH, REFRESH, REFRESH, REFRESH],
    },
  },
};

const field = (name: string) => `scopeAuthTest_${name}`;

builder.mutationFields((t) =>
  Object.fromEntries(
    Object.entries(CHECKS).map(([name, c]) => [
      field(name),
      t.int({
        args: { id: t.arg.int({ required: true }) },
        // the table mixes the static and the function form of a scope definition
        authScopes: c.scopes as never,
        resolve: () => 1,
      }),
    ])
  )
);
// a schema needs a query field to execute: this one is setup only
builder.queryFields((t) => ({
  scopeAuthProbe: t.boolean({ resolve: () => true }),
}));
const schema = builder.toSchema({ sortSchema: false });

const answer = async (name: string, id: number, kind: Kind) => {
  const result = await execute({
    schema,
    document: parse(`mutation { ${field(name)}(id: ${id}) }`),
    contextValue: contextFor(kind),
  });
  const error = result.errors?.[0];
  if (!error)
    return result.data?.[field(name)] === 1
      ? OK
      : `data ${JSON.stringify(result.data)}`;
  const masked = maskError(error, "", false) as GraphQLError;
  return `${masked.message} / ${masked.extensions?.code}`;
};

describe("scope checks answer every kind of caller as the Nexus authorize callbacks did", () => {
  for (const [name, c] of Object.entries(CHECKS))
    for (const [id, expected] of Object.entries(c.answers))
      it.each(KINDS.map((kind, i) => [kind, expected[i]]))(
        `${name} (id ${id}) for %s answers %s`,
        async (kind, want) => {
          expect(await answer(name, Number(id), kind as Kind)).toBe(want);
        }
      );

  it("a refused field answers null and one error", async () => {
    const result = await execute({
      schema,
      document: parse(`mutation { ${field("permission")}(id: 1) }`),
      contextValue: contextFor("contributor"),
    });
    expect(result.data).toEqual({ [field("permission")]: null });
    expect(result.errors).toHaveLength(1);
  });
});
