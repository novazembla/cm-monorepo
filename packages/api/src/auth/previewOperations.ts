import { Kind } from "graphql";
import type { DocumentNode, OperationDefinitionNode } from "graphql";
import type { Request } from "express";

/**
 * The root fields the public frontend reads with the preview token. A preview
 * token is accepted only on a query whose root selections are all in this list.
 */
export const PREVIEW_ROOT_FIELDS = [
  "event",
  "frontendSettings",
  "homepage",
  "location",
  "page",
  "tour",
] as const;

const allowed = new Set<string>([...PREVIEW_ROOT_FIELDS, "__typename"]);

/**
 * True when the selected operation is a query and every root selection is a
 * plain field (by its name, not its alias) of the preview list. Fragment
 * spreads and inline fragments at the root, mutations, an unnamed choice
 * between several operations and anything that did not parse are refused.
 */
export const isPreviewOperation = (
  document: DocumentNode,
  operationName?: string | null
): boolean => {
  const operations = (document?.definitions ?? []).filter(
    (d): d is OperationDefinitionNode => d.kind === Kind.OPERATION_DEFINITION
  );

  let operation: OperationDefinitionNode | undefined;
  if (operationName) {
    operation = operations.find((o) => o.name?.value === operationName);
  } else if (operations.length === 1) {
    [operation] = operations;
  }

  if (!operation || operation.operation !== "query") return false;

  const selections = operation.selectionSet?.selections ?? [];
  if (selections.length === 0) return false;

  return selections.every(
    (s) => s.kind === Kind.FIELD && allowed.has(s.name.value)
  );
};

/**
 * The query text and operation name of a GraphQL request, read from the same
 * place the server executes it from: the JSON body of a POST, the query string
 * of any other method. A batched (array) body has none.
 */
export const readGraphQLRequest = (
  req: Pick<Request, "method" | "body" | "query">
): { query?: string; operationName?: string | null } => {
  const source: unknown = req?.method === "POST" ? req.body : req?.query;

  if (!source || typeof source !== "object" || Array.isArray(source)) return {};

  const { query, operationName } = source as Record<string, unknown>;

  return {
    query: typeof query === "string" ? query : undefined,
    operationName: typeof operationName === "string" ? operationName : null,
  };
};
