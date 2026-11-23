import React, { useEffect, useRef } from "react";
import { useNavigate, useLocation } from "react-router";

import { user } from "~/services";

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

  useEffect(() => {
    if (checked.current) return;
    checked.current = true;

    const processLogout = async () => {
      await user.logout();
    };

    const refreshToken = async () => {
      await user.refreshToken();
    };

    if (!user.isLocalSessionValid()) {
      processLogout();

      if (!publicRoutesPaths.includes(pathname.endsWith('/') ? pathname.slice(0, -1) : pathname)) void navigate("/login");
    } else {
      refreshToken();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <>{children}</>;
};
