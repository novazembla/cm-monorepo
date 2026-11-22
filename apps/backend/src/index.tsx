import React from "react";
import { createRoot } from "react-dom/client";

import "./index.scss";
import App from "./app/App";

import "./i18n";

createRoot(document.getElementById("root") as HTMLElement).render(
  // <App/>,
  <React.StrictMode>
    <App/>
  </React.StrictMode>
);
