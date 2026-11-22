/// <reference path="../../types/nexus-typegen.ts" />

import { objectType, asNexusMethod } from "nexus";
import {
  GraphQLDateTime,
  GraphQLJSON,
  GraphQLJWT,
  GraphQLEmailAddress,
} from "graphql-scalars";

export const GQLDateTime = asNexusMethod(GraphQLDateTime, "date");
export const GQLJson = asNexusMethod(GraphQLJSON, "json");
export const GQLJwt = asNexusMethod(GraphQLJWT, "jwt");
export const GQLEmailAddress = asNexusMethod(GraphQLEmailAddress, "email");

// Served by the Pothos schema (src/schema/shared.ts); kept because Nexus types
// still refer to these two. The Pothos types replace them when the schemas merge.
export const BooleanResult = objectType({
  name: "BooleanResult",
  definition(t) {
    t.nonNull.boolean("result");
  },
});

export const GeoPoint = objectType({
  name: "GeoPoint",
  definition(t) {
    t.float("lat");
    t.float("lng");
  },
});
