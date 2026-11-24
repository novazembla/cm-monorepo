import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router";
import { useTypedSelector } from ".";
import { setOnAdopted } from "~/services/sessionShare";
import { store } from "~/redux/store";

type TypeLoginStatus = "logged-in" | "logged-out";

export const STORAGE_ITEM_NAME = "loginStatus";

let eventAttached = false;

// The listeners are attached once per window; they navigate through the router of the layout that was mounted last.
let navigateTo: ((to: string) => void) | null = null;
// The path of that router: a tab on the email confirmation page keeps its page when it takes over a session.
let currentPath = "";

export const setTabWideAccessStatus = (loginStatus: TypeLoginStatus) => {
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_ITEM_NAME, loginStatus);
  }
};

/** The page a plain user may open (the same rule as the start route), else the first module. */
const landingOf = (role: string | undefined) =>
  role === "user" ? "/profile" : "/locations";

export const useAuthTabWideLogInOutReload = () => {
  const authenticated = useTypedSelector(({ user }) => user.authenticated);
  const status = authenticated ? "logged-in" : "logged-out";
  const navigate = useNavigate();
  const { pathname } = useLocation();

  useEffect(() => {
    currentPath = pathname;
  }, [pathname]);

  useEffect(() => {
    navigateTo = (to: string) => {
      void navigate(to);
    };
  }, [navigate]);

  if (typeof window !== "undefined" && !eventAttached) {
    eventAttached = true;

    // tokens that another tab sent: a logged-out tab starts at "/" (the start route picks the page by role), a tab
    // that follows another user goes to that user's page
    setOnAdopted((target, appUser) => {
      if (target === "role") navigateTo?.(landingOf(appUser.role));
      else if (currentPath !== "/email-confirmation") navigateTo?.("/");
    });

    window.addEventListener("storage", (event) => {
      if (event.key === STORAGE_ITEM_NAME) {
        if (event.newValue === "logged-out") {
          document.location.reload();
        } else if (typeof window.BroadcastChannel !== "function") {
          // without the channel no tokens arrive: a tab with a user goes to the page of its role
          const { authenticated: known, appUserData } = store.getState().user;
          if (known) navigateTo?.(landingOf(appUserData?.role));
        }
      }
    });
  }

  return [status] as const;
};

export default useAuthTabWideLogInOutReload;
