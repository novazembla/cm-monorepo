import { useEffect } from "react";
import { useNavigate } from "react-router";
import { useTypedSelector } from ".";

type TypeLoginStatus = "logged-in" | "logged-out";

export const STORAGE_ITEM_NAME = "loginStatus";

let eventAttached = false;

// The storage listener is attached once per window; it navigates through the
// router of the layout that was mounted last.
let navigateTo: ((to: string) => void) | null = null;

export const setTabWideAccessStatus = (loginStatus: TypeLoginStatus) => {
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_ITEM_NAME, loginStatus);
  }
};

export const useAuthTabWideLogInOutReload = () => {
  const authenticated = useTypedSelector(({ user }) => user.authenticated);
  const status = authenticated ? "logged-in":"logged-out";
  const navigate = useNavigate();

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
          navigateTo?.("/locations");
        }
      }
    });
  }

  return [status] as const;
};

export default useAuthTabWideLogInOutReload;
