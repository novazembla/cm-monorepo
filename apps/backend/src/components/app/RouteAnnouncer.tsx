import { useEffect } from "react";
import { useLocation } from "react-router";

import { useTypedDispatch } from "~/hooks";
import { setPreviousRoute } from "~/redux/slices/router";

/** Records the current path, scrolls to the top and announces the navigation */
export const RouteAnnouncer = ({ scroll }: { scroll: boolean }) => {
  const dispatch = useTypedDispatch();

  const { pathname } = useLocation();

  // TODO: suspense plays not so nicely with that,
  useEffect(() => {
    let mounted = true;

    dispatch(setPreviousRoute(pathname));

    if (mounted && scroll) {
      window.scrollTo({
        top: 0,
        left: 0,
        behavior: "smooth",
      });
    }

    return () => {
      mounted = false;
    };
  }, [pathname, dispatch, scroll]);

  return (
    <span
      className="sr-only"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      Navigated to {pathname}
    </span>
  );
};
