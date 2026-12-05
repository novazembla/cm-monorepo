import SchemaBuilder from "@pothos/core";
import ScopeAuthPlugin from "@pothos/plugin-scope-auth";
import type { AuthFailure } from "@pothos/plugin-scope-auth";
import {
  GraphQLDateTime,
  GraphQLEmailAddress,
  GraphQLJSON,
  GraphQLJWT,
} from "graphql-scalars";
import type {
  AppAction,
  AppSubjectName,
  PermissionNames,
} from "@culturemap/core";

import { AUTH_MESSAGES, authorizeRefusal } from "../errors/index.js";
import type { ResolverContext } from "./context.js";
import {
  authorizeAbility,
  authorizeApiUser,
} from "./helpers/authorizeApiUser.js";

/** A check of the caller's ability: may they do `action` on `subject` at all. */
export interface AbilityCheck {
  action: AppAction;
  subject: AppSubjectName | Record<string, unknown>;
}

export interface ApiSchemaTypes {
  Context: ResolverContext;
  AuthScopes: {
    /** the caller holds the permission (a valid access token is needed) */
    permission: PermissionNames;
    /** everyone may call the field; a caller who must refresh first is refused */
    permissionOrPublic: PermissionNames;
    /** the caller's rules allow the action on the subject */
    ability: AbilityCheck;
    /**
     * any other check (several helpers, the arguments, a lookup): true lets the
     * caller through, false or a thrown error refuses the field
     */
    rule: () => boolean | Promise<boolean>;
  };
  // outputs accept what the resolvers return
  Scalars: {
    // The JSON input is an `any` because the filter arguments (`where`,
    // `orderBy`) of the list resolvers are JSON; they are handed on to the
    // DAOs, which check them against the allowlist at runtime. `unknown` would
    // need a cast in every one of those resolvers.
    // biome-ignore lint/suspicious/noExplicitAny: JSON filter arguments are checked by the DAO allowlist, not by the type
    JSON: { Input: any; Output: unknown };
    DateTime: { Input: Date; Output: Date | string };
    JWT: { Input: string; Output: string };
    EmailAddress: { Input: string; Output: string };
  };
}

/** The first error a refused check raised, if any. */
const raisedError = (failure: AuthFailure): Error | null => {
  if ("error" in failure && failure.error) return failure.error;
  if ("failures" in failure)
    for (const inner of failure.failures) {
      const error = raisedError(inner);
      if (error) return error;
    }
  return null;
};

export const builder = new SchemaBuilder<ApiSchemaTypes>({
  plugins: [ScopeAuthPlugin],
  scopeAuth: {
    // a check that throws refuses the field with the error it threw, as the
    // checks always did (the error tells "refresh" from "forbidden")
    treatErrorsAsUnauthorized: true,
    unauthorizedError: (_parent, ctx, _info, result) =>
      authorizeRefusal({
        error:
          raisedError(result.failure) ?? new Error(AUTH_MESSAGES.notAuthorized),
        ctx,
      }),
    authScopes: (ctx) => ({
      permission: (name) => authorizeApiUser(ctx, name),
      permissionOrPublic: (name) => authorizeApiUser(ctx, name, true),
      ability: ({ action, subject }) => authorizeAbility(ctx, action, subject),
      rule: (check) => check(),
    }),
  },
});

builder.addScalarType("JSON", GraphQLJSON);
builder.addScalarType("DateTime", GraphQLDateTime);
builder.addScalarType("JWT", GraphQLJWT);
builder.addScalarType("EmailAddress", GraphQLEmailAddress);

// the root fields come from the modules (queryFields/mutationFields); a name
// defined twice fails the build
builder.queryType({});
builder.mutationType({});
