import { useEffect } from "react";
import { useNavigate } from "react-router";
import { useTypedSelector } from ".";

type TypeLoginStatus = "logged-in" | "logged-out";

export const STORAGE_ITEM_NAME = "loginStatus";

let eventAttached = false;

// The storage listener is attached once per window; it navigates through the
// router of the layout that was mounted last.
let navigateTo: ((to: string) => void) | null = null;
// The role of the user of the layout that was mounted last: where a login of another tab leads.
let userRole: string | undefined;

export const setTabWideAccessStatus = (loginStatus: TypeLoginStatus) => {
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_ITEM_NAME, loginStatus);
  }
};

export const useAuthTabWideLogInOutReload = () => {
  const authenticated = useTypedSelector(({ user }) => user.authenticated);
  const role = useTypedSelector(({ user }) => user.appUserData?.role);
  const status = authenticated ? "logged-in":"logged-out";
  const navigate = useNavigate();

  useEffect(() => {
    userRole = role;
  }, [role]);

  useEffect(() => {
    navigateTo = (to: string) => {
      void navigate(to);
    };
  }, [navigate]);

  if (typeof window !== "undefined" && !eventAttached) {
    eventAttached = true;

    window.addEventListener("storage", (event) => {
      if (event.key === STORAGE_ITEM_NAME) {
        if (event.newValue === "logged-out") {
          document.location.reload();
        } else {
          // a plain user may only edit the own profile (the same rule as the start route)
          navigateTo?.(userRole === "user" ? "/profile" : "/locations");
        }
      }
    });
  }

  return [status] as const;
};

export default useAuthTabWideLogInOutReload;
