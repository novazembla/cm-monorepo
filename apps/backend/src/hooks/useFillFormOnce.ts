import { useEffect, useRef } from "react";

/**
 * Fills an update form from the loaded record once, not on every emit of the query.
 *
 * A save answer that Apollo merges into the cached record makes the query emit the same
 * record again. The answer holds only some of the fields, so filling the form from that
 * emit would put the values from before the save back into the fields the editor just saved,
 * and the next save would send them again.
 *
 * `fill` runs when the record is first loaded, when `recordId` changes, and when one of
 * `inputs` changes identity. A later emit of the same record does not run it. Pass `ready`
 * as false while something the fill needs is still loading.
 *
 * `inputs` hold only values that come from outside the record's query, such as the active
 * languages, a base schema or taxonomies loaded by their own query. Never put arrays or
 * objects of the query result there: a new emit may hand back new identities for them and
 * the form would be filled again.
 */
export const useFillFormOnce = (
  recordId: number | undefined,
  ready: boolean,
  fill: () => void,
  inputs: readonly unknown[]
): void => {
  const filledFrom = useRef<{ id: number; inputs: readonly unknown[] } | null>(
    null
  );

  // runs after every render so that `fill` always sees the current query data
  useEffect(() => {
    if (recordId === undefined || !ready) return;

    const last = filledFrom.current;
    if (
      last &&
      last.id === recordId &&
      last.inputs.length === inputs.length &&
      last.inputs.every((input, index) => Object.is(input, inputs[index]))
    )
      return;

    filledFrom.current = { id: recordId, inputs };
    fill();
  });
};
