import { Kind } from "graphql";
import type { DocumentNode } from "graphql";

import { selectOperation } from "./previewOperations.js";

/**
 * The root fields the holder of an edit link may run: what the stripped-down edit form reads and
 * saves, and the operations of the share session itself. Everything else is refused before it runs.
 */
export const SHARE_ROOT_FIELDS = {
  query: [
    "location",
    "event",
    "locations",
    "taxonomies",
    "moduleTaxonomies",
    "settings",
    "modules",
    "geocode",
    "imageStatus",
  ],
  mutation: [
    "locationUpdate",
    "eventUpdate",
    "imageDelete",
    "previewTicket",
    "authShareRefresh",
    "authShareLogout",
  ],
} as const;

const allowedByOperation: Record<string, Set<string>> = {
  query: new Set<string>([...SHARE_ROOT_FIELDS.query, "__typename"]),
  mutation: new Set<string>([...SHARE_ROOT_FIELDS.mutation, "__typename"]),
};

/**
 * True when the selected operation is a query or a mutation and every root selection is a plain
 * field (by its name, not its alias) of the list for that kind. Fragment spreads and inline
 * fragments at the root, subscriptions, an unnamed choice between several operations and anything
 * that did not parse are refused.
 */
export const isShareOperation = (
  document: DocumentNode,
  operationName?: string | null
): boolean => {
  const operation = selectOperation(document, operationName);
  if (!operation) return false;

  const allowed = allowedByOperation[operation.operation];
  if (!allowed) return false;

  const selections = operation.selectionSet?.selections ?? [];
  if (selections.length === 0) return false;

  return selections.every(
    (s) => s.kind === Kind.FIELD && allowed.has(s.name.value)
  );
};
