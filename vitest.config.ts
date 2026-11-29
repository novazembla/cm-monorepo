/**
 * Root Vitest config: projects `unit` | `integration` | `browser`
 * See packages/api/test/support/README.md.
 *
 * - Every project runs with TEST_ENV (no developer `.env` is ever read):
 *   `envDir: "test-env"` (empty) and `test.env`. TEST_ENV is also written into
 *   this (main) process before any worker is forked, so the network-guard
 *   variables (NODE_USE_ENV_PROXY, HTTP(S)_PROXY) are active from worker start.
 * - unit / integration run in `forks` (sandbox cwd needs process.chdir).
 * - Parallel runs in one working tree: each run has its own container
 *   (globalSetup), its own sandbox dirs and ephemeral ports. Set
 *   CM_TEST_RUN_ID to give a run its own Vite cache dir and report dir.
 * - Project order (sequence.groupOrder): browser runs first and alone, then unit
 *   alone, then integration. Beside the integration forks the browser tests ran 3-5x slower
 *   and hit their 15 s limit (docs/testing/flaky-tests.md FLAKE-8), and the first heavy
 *   imports of unit files hit the 5 s default.
 */
import { defineConfig } from "vitest/config";
import { playwright } from "@vitest/browser-playwright";
import react from "@vitejs/plugin-react";
import { resolve } from "node:path";
import { TEST_ENV, TEST_VITE_ENV } from "./packages/api/test/support/env.ts";
import { servedCodeRecorder } from "./scripts/test/served-code-recorder.mjs";

const r = (p: string) => resolve(import.meta.dirname, p);

Object.assign(process.env, TEST_ENV, TEST_VITE_ENV);

const runId = (process.env.CM_TEST_RUN_ID ?? "").replace(/[^\w.-]/g, "_");
// The run id names directories under test-results/ that get cleaned: "." or ".." would point outside them.
if (runId === "." || runId === "..") {
  throw new Error(`refusing CM_TEST_RUN_ID ${JSON.stringify(runId)}: use a plain name`);
}
const cacheDir = runId ? r(`node_modules/.vite/vitest-${runId}`) : r("node_modules/.vite/vitest");

const coreAndApiAliases = [
  { find: /^@culturemap\/core$/, replacement: r("packages/core/src/index.ts") },
  { find: /^@culturemap\/api$/, replacement: r("packages/api/src/index.ts") },
];
// One copy of graphql for the API code and for GraphQL Yoga (an ES module): without it Vite resolves the API's
// `graphql` imports on its own conditions while Node loads Yoga and Pothos from `index.mjs` (the `module-sync`
// condition comes before `node` in graphql's export map), so `instanceof GraphQLError` and the schema check fail
// between them. The alias names the file Node picks.
const graphqlAlias = { find: /^graphql$/, replacement: r("node_modules/graphql/index.mjs") };
const backendAlias = { find: /^~\//, replacement: `${r("apps/backend/src")}/` };

const envDir = r("test-env");
// failure screenshots / annotations: never into the repo (default would be .vitest/attachments)
const attachmentsDir = r(`test-results/${runId || "local"}/vitest-attachments`);

export default defineConfig({
  envDir,
  cacheDir,
  test: {
    attachmentsDir,
    projects: [
      {
        envDir,
        cacheDir,
        resolve: { alias: [...coreAndApiAliases, backendAlias, graphqlAlias] },
        test: {
          name: "unit",
          attachmentsDir,
          sequence: { groupOrder: 1 },
          environment: "node",
          pool: "forks",
          env: TEST_ENV,
          include: [
            "packages/*/test/unit/**/*.test.ts",
            "packages/*/test/contract/**/*.test.ts",
            "apps/backend/test/unit/**/*.test.ts",
            // read-only repo / tooling checks (round two WP0; WP7's KB-6, F43, F44, F9)
            "scripts/test/repo-checks/**/*.test.ts",
          ],
          globalSetup: ["packages/api/test/global/prisma-client.global-setup.ts"],
          setupFiles: ["packages/api/test/setup/sandbox.ts"],
        },
      },
      {
        envDir,
        cacheDir,
        resolve: { alias: [...coreAndApiAliases, graphqlAlias] },
        test: {
          name: "integration",
          attachmentsDir,
          sequence: { groupOrder: 2 },
          environment: "node",
          pool: "forks",
          env: TEST_ENV,
          include: ["packages/api/test/integration/**/*.test.ts"],
          globalSetup: ["packages/api/test/global/db.global-setup.ts", "packages/api/test/global/mail.global-setup.ts"],
          setupFiles: ["packages/api/test/setup/sandbox.ts", "packages/api/test/setup/db.worker.ts"],
          testTimeout: 20_000,
          hookTimeout: 120_000,
        },
      },
      {
        envDir,
        cacheDir,
        // the recorder keeps the evidence if the server ever sends a module that does not parse
        // (scripts/test/served-code-recorder.mjs; output in test-results/<run id>/served-code/)
        plugins: [react(), servedCodeRecorder({ reportDir: r(`test-results/${runId || "local"}`) })],
        resolve: { alias: [...coreAndApiAliases, backendAlias] },
        optimizeDeps: {
          include: [
            "react",
            "react-dom",
            "react/jsx-dev-runtime",
            "react/jsx-runtime",
            "@chakra-ui/react",
            "react-i18next",
            "i18next",
            "backend > @apollo/client",
            "backend > @apollo/client/react",
            "backend > @apollo/client/link/error",
            "backend > @apollo/client/link/retry",
            "rxjs",
            "backend > @testing-library/react",
            "backend > @tiptap/react",
            "react-redux",
            "@reduxjs/toolkit",
            "backend > react-router",
            "backend > react-router/dom",
            "@tanstack/react-table",
            "react-icons/ai",
            "graphql-tag",
            "graphql",
          ],
        },
        test: {
          name: "browser",
          attachmentsDir,
          sequence: { groupOrder: 0 },
          // every test file gets its own page and module graph: module state such as the map layer's
          // remembered WebGL2 answer must not leak between files (the default, pinned on purpose)
          isolate: true,
          include: ["apps/backend/test/browser/**/*.browser.test.tsx"],
          // storage-first.ts must stay first: it empties the session's storage before any app module (the store) loads
          setupFiles: [
            "apps/backend/test/setup/storage-first.ts",
            "apps/backend/test/setup/i18n.ts",
            "apps/backend/test/setup/browser.ts",
          ],
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({
              contextOptions: { timezoneId: "Europe/Berlin", locale: "en-GB" },
            }),
            instances: [{ browser: "chromium" }],
            viewport: { width: 1280, height: 900 },
          },
        },
      },
    ],
    // `npm run test:coverage` (docs/testing/coverage-exclusions.md lists every excluded path and why)
    coverage: {
      provider: "v8",
      reportOnFailure: true,
      reportsDirectory: r(`test-results/${runId || "local"}/coverage`),
      // html: browsable report (coverage/index.html); lcovonly: lcov.info for editor gutters
      reporter: ["json-summary", "json", "text-summary", "html", "lcovonly"],
      include: [
        "packages/api/src/**/*.ts",
        "packages/core/src/**/*.ts",
        "apps/backend/src/**/*.{ts,tsx}",
        "apps/api/src/processHandlers.ts",
      ],
      exclude: [
        "packages/api/src/generated/**",
        // API: dev, template and unused files, the process entry that tests never start
        "packages/api/src/scripts/generateSchema.ts",
        "packages/api/src/startApi.ts",
        "packages/core/src/plugins/index.ts",
        // API seeds (init.ts stays in the include)
        "packages/api/src/db/seed/{init.dev,accessibility}.ts",
        // admin app: example config, type declarations, entry point
        "apps/backend/src/config/appconfig.example.ts",
        "apps/backend/src/@types/*.d.ts",
        "apps/backend/src/index.tsx",
        // admin app: components and hooks that no file uses
        "apps/backend/src/components/forms/{Select,RadioGroup,NumberStepper,FieldRadioGroup,FieldSingleDate,FieldCheckbox,FieldHiddenShow}.tsx",
        "apps/backend/src/components/ui/Map.tsx",
        "apps/backend/src/hooks/{useAsync,useDebounce,useOnScreen,useWhyDidYouUpdate}.tsx",
        "apps/backend/src/hooks/useSuspendableQuery.ts",
      ],
    },
  },
});
