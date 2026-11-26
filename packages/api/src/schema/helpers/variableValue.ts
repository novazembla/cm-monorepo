import type { GraphQLResolveInfo } from "graphql";

/**
 * The one place that reads the coerced variables of a request. `provided` is
 * false when the caller sent no value for the variable (and it has no default).
 */
export const variableValue = (
  info: GraphQLResolveInfo,
  name: string
): { provided: boolean; value: unknown } => {
  const variables = info.variableValues as Record<string, unknown>;
  const provided = Object.prototype.hasOwnProperty.call(variables, name);
  return { provided, value: provided ? variables[name] : undefined };
};
