/**
 * Vite dev server for the admin SPA in e2e (Playwright webServer[1], port 4498).
 * envDir is the empty e2e/env, so no repo .env is read; VITE_* come from the
 * webServer env (playwright.config.ts). @culturemap/core resolves to dist
 * (test:e2e builds it first), as in production.
 */
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import { resolve } from "node:path";
import { REPO_ROOT, SPA_PORT } from "./paths";

export default defineConfig({
  root: resolve(REPO_ROOT, "apps/backend"),
  envDir: resolve(REPO_ROOT, "e2e/env"),
  cacheDir: resolve(REPO_ROOT, "node_modules/.vite/e2e"),
  resolve: { alias: { "~": resolve(REPO_ROOT, "apps/backend/src") } },
  // No file watching: nothing edits the sources during an e2e run, and a metadata-only change
  // (e.g. a sync client tagging the freshly built packages/core/dist) would otherwise send a hot
  // update that remounts the page in the middle of a test and wipes filled form fields.
  server: { host: "127.0.0.1", port: SPA_PORT, strictPort: true, watch: null },
  clearScreen: false,
  plugins: [react()],
});
