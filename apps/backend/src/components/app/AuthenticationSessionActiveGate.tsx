import { useEffect, useRef, useState } from "react";
import { useNavigate, useLocation } from "react-router";

import { authentication, user } from "~/services";
import { LoadingIcon } from "~/components/ui";

export const AuthenticationSessionActiveGate = ({
  children,
  publicRoutesPaths,
}: {
  children: React.ReactNode;
  publicRoutesPaths: string[];
}) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  // In StrictMode (the dev server) React runs this effect again without a new mount: right after the mount, and when
  // the Suspense boundary shared with the lazily loaded layout shows its content again. The session check belongs to
  // the mount only; a real remount gets a new ref and checks again.
  const checked = useRef(false);
  // A page load with a refresh cookie that may still be valid shows no route until the refresh has started: a route
  // rendered before it would see a logged-out user and send it to the login.
  const [waiting, setWaiting] = useState(() => user.isLocalSessionValid());

  // biome-ignore lint/correctness/useExhaustiveDependencies: the session check runs once on mount and must not repeat when the route changes
  useEffect(() => {
    if (checked.current) return;
    checked.current = true;

    const processLogout = async () => {
      await user.logout();
    };

    const refreshToken = async () => {
      await user.refreshToken();
    };

    // another tab handed over its tokens before this check: a refresh would only send a second request
    const holdsValidAccessToken = () => {
      const token = authentication.getAuthToken();
      return !!token && !!authentication.getTokenPayload(token);
    };

    if (!user.isLocalSessionValid()) {
      // the gate renders at once; the logout finishes in the background
      void processLogout();

      if (
        !publicRoutesPaths.includes(
          pathname.endsWith("/") ? pathname.slice(0, -1) : pathname
        )
      )
        void navigate("/login");
    } else if (!holdsValidAccessToken()) {
      // sets the refresh flags before it returns, so the first route that renders sees a refresh running
      void refreshToken();
    }
    // after the refresh has started, never before
    setWaiting(false);
  }, []);

  return waiting ? <LoadingIcon type="light" size={120} /> : children;
};
