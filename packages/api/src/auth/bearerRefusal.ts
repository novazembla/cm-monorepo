import { Kind } from "graphql";
import type { DocumentNode } from "graphql";

import type { RequestAuth } from "./authenticateRequest.js";
import { isPreviewOperation, selectOperation } from "./previewOperations.js";
import { isShareOperation } from "./shareOperations.js";
import { TokenTypes } from "../utils/enums.js";

/** True when every root selection of the operation is one of `fields` or `__typename` and one of them is there at least once. */
const selectsOnly = (
  document: DocumentNode,
  operationName: string | null | undefined,
  ...fields: string[]
): boolean => {
  const selections =
    selectOperation(document, operationName)?.selectionSet?.selections ?? [];
  return (
    selections.length > 0 &&
    selections.every(
      (s) =>
        s.kind === Kind.FIELD &&
        (fields.includes(s.name.value) || s.name.value === "__typename")
    ) &&
    selections.some(
      (s) => s.kind === Kind.FIELD && fields.includes(s.name.value)
    )
  );
};

/**
 * Whether a request is refused before anything runs because its Bearer token
 * is not accepted. Applies to every operation, public ones included, with two
 * exceptions:
 * - the session refresh reads only the refresh cookie, and the admin app sends
 *   its stored (possibly expired) access token along with it; the operations of a
 *   share session read only the link token or the share cookie, so they are open the same way;
 * - on the preview reads, a preview token that is not accepted (expired, revoked or with a bad
 *   signature) and a token that cannot be read at all run as an anonymous caller: the public
 *   website has no session to refresh, and an anonymous caller sees published records only.
 *   A token that claims to be an access token is still refused there, so the admin app gets
 *   its refresh hint on the same reads.
 */
export const shouldRefuseBearer = (
  auth: RequestAuth,
  document: DocumentNode,
  operationName?: string | null
): boolean => {
  if (!auth.bearer.provided || auth.bearer.outcome === "accepted") return false;

  if (
    selectsOnly(
      document,
      operationName,
      "authRefresh",
      "authShareLogin",
      "authShareRefresh",
      "authShareLogout"
    )
  )
    return false;

  const previewOrUnreadable =
    auth.bearer.tokenType === "preview" ||
    (auth.bearer.outcome === "invalid" && auth.bearer.tokenType === undefined);
  if (previewOrUnreadable && isPreviewOperation(document, operationName))
    return false;

  return true;
};

/**
 * Whether a request is refused because its accepted access token belongs to an edit link and the
 * operation is not one the link holder may run. Checked before anything runs. The preview token
 * of an edit link is not judged here: it is accepted on the preview reads only.
 */
export const refusesShareOperation = (
  auth: RequestAuth,
  document: DocumentNode,
  operationName?: string | null
): boolean =>
  auth.bearer.outcome === "accepted" &&
  !!auth.share &&
  auth.bearer.tokenType === TokenTypes.SHARE &&
  !isShareOperation(document, operationName);
