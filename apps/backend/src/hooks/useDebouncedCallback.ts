import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import debounce from "lodash.debounce";

/**
 * One debounced function per mount: it keeps its timer across renders, always
 * calls the latest version of `fn`, and drops a pending call on unmount.
 */
export function useDebouncedCallback<A extends unknown[]>(
  fn: (...args: A) => void,
  wait: number
) {
  const fnRef = useRef(fn);
  useLayoutEffect(() => {
    fnRef.current = fn;
  });

  const debounced = useMemo(
    () => debounce((...args: A) => fnRef.current(...args), wait),
    [wait]
  );

  useEffect(() => () => debounced.cancel(), [debounced]);

  return debounced;
}
