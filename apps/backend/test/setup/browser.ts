/**
 * Browser setupFile:
 * - clears localStorage/sessionStorage/cookies before every test (the app's Redux
 *   store singleton loads from localStorage at import time; tables persist state there),
 * - unmounts everything rendered by renderWithProviders after every test,
 * - restores window.fetch if a test replaced it via mockWindowFetch().
 */
import { afterEach, beforeEach } from "vitest";
import { cleanup } from "@testing-library/react";
import { i18nReset, restoreWindowFetch } from "../support/render";

localStorage.clear();
sessionStorage.clear();

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  document.cookie.split(";").forEach((c) => {
    const name = c.split("=")[0].trim();
    if (name) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
  });
});

afterEach(async () => {
  cleanup();
  restoreWindowFetch();
  await i18nReset();
});
