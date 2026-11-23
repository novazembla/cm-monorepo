import React, { useEffect } from "react";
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

  useEffect(() => {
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
