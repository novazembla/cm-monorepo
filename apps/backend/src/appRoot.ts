import type { ComponentType } from "react";

import { isShareEntry } from "./share/shareEntry";

/**
 * The app a page load starts: the edit link page on its own path, the admin app everywhere else. Each
 * is loaded only when chosen, so the admin router, store and session never start on the edit link page.
 */
export const loadRoot = async (pathname?: string): Promise<ComponentType> =>
  isShareEntry(pathname)
    ? (await import("./share/ShareApp")).ShareApp
    : (await import("./app/App")).App;
