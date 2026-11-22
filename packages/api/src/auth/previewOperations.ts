import { Kind } from "graphql";
import type { DocumentNode, OperationDefinitionNode } from "graphql";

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
 * The operation a request executes: the one named by `operationName`, else the
 * only operation of the document. Anything else (no name and several operations,
 * an unknown name, no operation) selects nothing.
 */
export const selectOperation = (
  document: DocumentNode,
  operationName?: string | null
): OperationDefinitionNode | undefined => {
  const operations = (document?.definitions ?? []).filter(
    (d): d is OperationDefinitionNode => d.kind === Kind.OPERATION_DEFINITION
  );

  if (operationName)
    return operations.find((o) => o.name?.value === operationName);
  return operations.length === 1 ? operations[0] : undefined;
};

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
  const operation = selectOperation(document, operationName);

  if (!operation || operation.operation !== "query") return false;

  const selections = operation.selectionSet?.selections ?? [];
  if (selections.length === 0) return false;

  return selections.every(
    (s) => s.kind === Kind.FIELD && allowed.has(s.name.value)
  );
};
