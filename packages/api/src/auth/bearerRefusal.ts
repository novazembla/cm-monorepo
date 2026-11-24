import { Kind } from "graphql";
import type { DocumentNode } from "graphql";

import type { RequestAuth } from "./authenticateRequest.js";
import { isPreviewOperation, selectOperation } from "./previewOperations.js";

/** True when every root selection of the operation is `field` or `__typename` and `field` is there at least once. */
const selectsOnly = (
  document: DocumentNode,
  operationName: string | null | undefined,
  field: string
): boolean => {
  const selections =
    selectOperation(document, operationName)?.selectionSet?.selections ?? [];
  return (
    selections.length > 0 &&
    selections.every(
      (s) =>
        s.kind === Kind.FIELD &&
        (s.name.value === field || s.name.value === "__typename")
    ) &&
    selections.some((s) => s.kind === Kind.FIELD && s.name.value === field)
  );
};

/**
 * Whether a request is refused before anything runs because its Bearer token
 * is not accepted. Applies to every operation, public ones included, with two
 * exceptions:
 * - the session refresh reads only the refresh cookie, and the admin app sends
 *   its stored (possibly expired) access token along with it;
 * - an expired preview token on the preview reads runs as an anonymous caller.
 */
export const shouldRefuseBearer = (
  auth: RequestAuth,
  document: DocumentNode,
  operationName?: string | null
): boolean => {
  if (!auth.bearer.provided || auth.bearer.outcome === "accepted") return false;

  if (selectsOnly(document, operationName, "authRefresh")) return false;

  if (
    auth.bearer.outcome === "expired" &&
    auth.bearer.tokenType === "preview" &&
    isPreviewOperation(document, operationName)
  )
    return false;

  return true;
};
