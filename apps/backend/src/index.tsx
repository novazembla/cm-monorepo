import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { loadRoot } from "./appRoot";

import "./i18n";

const start = async () => {
  const Root = await loadRoot();

  createRoot(document.getElementById("root") as HTMLElement).render(
    <StrictMode>
      <Root />
    </StrictMode>
  );
};

void start();
