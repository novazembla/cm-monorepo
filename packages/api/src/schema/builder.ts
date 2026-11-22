import SchemaBuilder from "@pothos/core";
import AddGraphQLPlugin from "@pothos/plugin-add-graphql";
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

import { AUTH_MESSAGES, authorizeRefusal } from "../errors";
import type { NexusResolverContext } from "../nexus-graphql/context";
import {
  authorizeAbility,
  authorizeApiUser,
} from "../nexus-graphql/helpers/authorizeApiUser";
import { nexusSchema } from "../nexus-graphql/schema";

/** A check of the caller's ability: may they do `action` on `subject` at all. */
export interface AbilityCheck {
  action: AppAction;
  subject: AppSubjectName | Record<string, unknown>;
}

/** A type the Nexus schema still serves; Pothos fields may name it. */
type ServedByNexus = Record<string, unknown>;

export interface ApiSchemaTypes {
  Context: NexusResolverContext;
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
  // inputs as loose as the Nexus typings (`any`), so resolver code moves over
  // unchanged; outputs accept what the resolvers return
  Scalars: {
    JSON: { Input: any; Output: unknown };
    DateTime: { Input: any; Output: Date | string };
    JWT: { Input: any; Output: string };
    EmailAddress: { Input: any; Output: string };
  };
  Objects: {
    Image: ServedByNexus;
    Module: ServedByNexus;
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
  plugins: [AddGraphQLPlugin, ScopeAuthPlugin],
  // the Nexus types; a Pothos type of the same name replaces the Nexus one
  add: { schema: nexusSchema },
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

// No queryType()/mutationType() while the Nexus roots are taken in: the modules
// add their root fields with queryFields()/mutationFields(), and a root field that
// Nexus still defines makes the schema build fail ("Duplicate field") instead of
// being replaced silently.
