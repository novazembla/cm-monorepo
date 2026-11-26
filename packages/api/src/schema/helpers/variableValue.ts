import type { GraphQLResolveInfo, VariableValues } from "graphql";

/**
 * The one place that reads the coerced variables of a request. `provided` is
 * false when the caller sent no value for the variable (and it has no default).
 * The executor hands resolvers the container `{ sources, coerced }`; the values
 * a resolver sees are in `coerced`.
 */
export const variableValue = (
  info: GraphQLResolveInfo,
  name: string
): { provided: boolean; value: unknown } => {
  const { coerced } = info.variableValues as VariableValues;
  const provided = Object.prototype.hasOwnProperty.call(coerced, name);
  return { provided, value: provided ? coerced[name] : undefined };
};
