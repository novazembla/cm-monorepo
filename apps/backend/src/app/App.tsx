import React from "react";
import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { Helmet } from "react-helmet";

import "@fontsource/raleway/400.css";
import "@fontsource/raleway/700.css";
import "@fontsource/open-sans/400.css";
import "@fontsource/open-sans/400-italic.css";
import "@fontsource/open-sans/700.css";
import "@fontsource/open-sans/700-italic.css";

import AppProviders from "./AppProviders";

import { SettingsLoader } from "~/components/app";
import { getAppConfig } from "~/config";
import { createAppRoutes } from "./appRoutes";

const router = createBrowserRouter(createAppRoutes());

// a hot reload of this module builds a new router: release the old one's history listeners
import.meta.hot?.dispose(() => router.dispose());

const App = () => {
  const config = getAppConfig();
  
  return (
    <AppProviders>
      <SettingsLoader />
      <Helmet>
        <meta charSet="utf-8" />
        <title>{config.appName}</title>
      </Helmet>
      <RouterProvider router={router} useTransitions={false} />
    </AppProviders>
  );
};

export default App;
