/**
 * ESLint flat config for the whole repository (one block per file group).
 * The rule lists live in `eslint.rules.mjs`; this file wires parser, plugins, globals and settings.
 *   app    packages/**, apps/api/**   (API, core, API app)
 *   admin  apps/backend/**            (React admin app)
 *   tools  scripts/**, e2e/**
 */
import { fileURLToPath } from "node:url";
import globals from "globals";
import tseslint from "typescript-eslint";
import reactPlugin from "eslint-plugin-react";
import reactHooksPlugin from "eslint-plugin-react-hooks";
import importPlugin from "eslint-plugin-import";
import jsxA11yPlugin from "eslint-plugin-jsx-a11y";
import prettierPlugin from "eslint-plugin-prettier";
import securityPlugin from "eslint-plugin-security";
import reactRefreshPlugin from "eslint-plugin-react-refresh";
import prettierConfig from "eslint-config-prettier";
import * as rules from "./eslint.rules.mjs";

const tsParser = tseslint.parser;
const tsPlugin = tseslint.plugin;

const rootDir = fileURLToPath(new URL(".", import.meta.url));

const TS = "**/*.{ts,tsx}";
const JS = "**/*.{js,jsx,mjs,cjs}";
const within = (dirs, pattern) => dirs.map((d) => `${d}/${pattern}`);

const APP_DIRS = ["packages/**", "apps/api/**"];
const ADMIN_DIRS = ["apps/backend/**"];
const TOOLS_DIRS = ["scripts/**", "e2e/**"];

const appSettings = {
  "import/resolver": { node: { extensions: [".js", ".jsx", ".json", ".ts", ".tsx", ".d.ts"] } },
  "import/parsers": { "@typescript-eslint/parser": [".ts", ".tsx", ".d.ts"] },
  "import/extensions": [".js", ".mjs", ".jsx", ".ts", ".tsx", ".d.ts"],
  "import/external-module-folders": ["node_modules", "node_modules/@types"],
  react: { version: "detect" },
};

const appPlugins = {
  react: reactPlugin,
  "react-hooks": reactHooksPlugin,
  import: importPlugin,
  "@typescript-eslint": tsPlugin,
  "jsx-a11y": jsxA11yPlugin,
  prettier: prettierPlugin,
  security: securityPlugin,
};

const appLanguage = {
  ecmaVersion: 2020,
  sourceType: "module",
  globals: { ...globals.node, ...globals.browser, ...globals.commonjs, ...globals.jest },
};

const appTypeScriptLanguage = {
  ...appLanguage,
  parser: tsParser,
  parserOptions: {
    ecmaFeatures: { jsx: true },
    project: "./tsconfig.eslint.json",
    tsconfigRootDir: rootDir,
  },
};

// JavaScript files are outside the TypeScript project; they get a default project so the type-aware rules still run.
const appJavaScriptLanguage = {
  ...appLanguage,
  parser: tsParser,
  parserOptions: {
    ecmaFeatures: { jsx: true },
    projectService: { allowDefaultProject: ["packages/api/src/middlewares/*.js"], defaultProject: "tsconfig.eslint.json" },
    tsconfigRootDir: rootDir,
  },
};

const PRISMA_CLIENT_MESSAGE =
  "Use the shared client or createPrismaClient from src/db/client; only src/db creates a Prisma client.";

const PRISMA_MESSAGE =
  "Use the data access layer in src/dao. Value imports of the Prisma client are allowed only inside src/db and src/dao (type imports are fine).";

export default [
  { ignores: ["**/node_modules/**", "**/bin/**", "**/dist/**", "**/build/**", "**/.eslintrc.cjs"] },
  { linterOptions: { reportUnusedDisableDirectives: "off" } },

  // app: TypeScript
  {
    files: within(APP_DIRS, TS),
    plugins: appPlugins,
    languageOptions: appTypeScriptLanguage,
    settings: appSettings,
    rules: { ...rules.appTs },
  },
  // app: JavaScript
  {
    files: within(APP_DIRS, JS),
    plugins: appPlugins,
    languageOptions: appJavaScriptLanguage,
    settings: appSettings,
    rules: { ...rules.appJs },
  },
  // app: Prettier config, then the successors of rules removed from the plugins
  {
    files: [...within(APP_DIRS, TS), ...within(APP_DIRS, JS)],
    rules: { ...prettierConfig.rules, "prettier/prettier": "error" },
  },
  { files: within(APP_DIRS, TS), rules: { ...rules.appTsReplacements } },
  { files: within(APP_DIRS, JS), rules: { ...rules.appJsReplacements } },
  // generated typings are not linted
  { ignores: ["packages/api/src/**/nexus-typegen.ts"] },
  // no Prisma client outside the data layer: value imports of the client only in src/db and src/dao,
  // and a client of one's own (new PrismaClient) only in src/db
  {
    files: ["packages/api/src/**/*.{ts,js}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            { name: "@prisma/client", message: PRISMA_MESSAGE, allowTypeImports: true },
            { name: ".prisma/client", message: PRISMA_MESSAGE, allowTypeImports: true },
          ],
          patterns: [{ group: ["@prisma/client/*", ".prisma/client/*"], message: PRISMA_MESSAGE, allowTypeImports: true }],
        },
      ],
      "no-restricted-syntax": [
        "error",
        "WithStatement",
        { selector: "NewExpression[callee.name='PrismaClient']", message: PRISMA_CLIENT_MESSAGE },
        { selector: "NewExpression[callee.property.name='PrismaClient']", message: PRISMA_CLIENT_MESSAGE },
      ],
    },
  },
  { files: ["packages/api/src/db/**", "packages/api/src/dao/**"], rules: { "no-restricted-imports": "off" } },
  { files: ["packages/api/src/db/**"], rules: { "no-restricted-syntax": ["error", "WithStatement"] } },

  // admin app
  {
    files: within(ADMIN_DIRS, TS),
    plugins: { "@typescript-eslint": tsPlugin, "react-hooks": reactHooksPlugin, "react-refresh": reactRefreshPlugin },
    languageOptions: { ecmaVersion: "latest", sourceType: "module", parser: tsParser, globals: { ...globals.browser, ...globals.es2020 } },
    rules: { ...rules.adminTs, ...rules.adminTsReplacements },
  },
  {
    files: within(ADMIN_DIRS, JS),
    plugins: { "@typescript-eslint": tsPlugin, "react-hooks": reactHooksPlugin, "react-refresh": reactRefreshPlugin },
    languageOptions: { ecmaVersion: "latest", sourceType: "module", globals: { ...globals.browser, ...globals.es2020 } },
    rules: { ...rules.adminJs, ...rules.adminJsReplacements },
  },

  // scripts and e2e
  {
    files: within(TOOLS_DIRS, TS),
    plugins: { "@typescript-eslint": tsPlugin },
    languageOptions: { ecmaVersion: 2022, sourceType: "module", parser: tsParser, globals: { ...globals.node, ...globals.es2021 } },
    rules: { ...rules.toolsTs, ...rules.toolsTsReplacements },
  },
  {
    files: within(TOOLS_DIRS, JS),
    plugins: { "@typescript-eslint": tsPlugin },
    languageOptions: { ecmaVersion: 2022, sourceType: "module", globals: { ...globals.node, ...globals.es2021 } },
    rules: { ...rules.toolsJs, ...rules.toolsJsReplacements },
  },
];
