import { Kind } from "graphql";
import type { GraphQLResolveInfo } from "graphql";
import { variableValue } from "./variableValue.js";

/**
 * The pageSize the caller sent; undefined when the caller left it out, so the
 * DAO falls back to the configured default page size.
 */
export const requestedPageSize = (
  args: { pageSize?: number | null },
  info: GraphQLResolveInfo
): number | null | undefined => {
  const node = info.fieldNodes[0]?.arguments?.find(
    (a) => a.name.value === "pageSize"
  );
  if (!node) return undefined;
  if (
    node.value.kind === Kind.VARIABLE &&
    !variableValue(info, node.value.name.value).provided
  )
    return undefined;
  return args.pageSize;
};
