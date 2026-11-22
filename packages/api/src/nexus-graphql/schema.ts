/// <reference path="../types/nexus-typegen.ts" />

import { makeSchema } from "nexus";
// Nexus 1.3's named ESM export of the plugin is not detected by Node, so it is imported from its file;
// the built API runs as native ESM, which resolves a package subpath only with its extension
// eslint-disable-next-line import/extensions
import { fieldAuthorizePlugin } from "nexus/dist/plugins/fieldAuthorizePlugin.js";
import type { core } from "nexus";

import { join } from "path";

import { getApiConfig } from "../config";
import { authorizeRefusal } from "../errors";

import * as types from "./types";

/**
 * The types still written with Nexus. They are not served on their own: the
 * Pothos builder (`src/schema/builder.ts`) takes them in, and its types
 * replace the Nexus types of the same name.
 */
export const nexusSchemaConfig: core.SchemaConfig = {
  types,
  plugins: [fieldAuthorizePlugin({ formatError: authorizeRefusal })],
  // the typings are written by `npm run generate:schema`, never when the schema is loaded
  shouldGenerateArtifacts: false,
};

/** Where `npm run generate:schema` writes the Nexus typings. */
export const nexusTypegenOutputs = () => {
  const { packageBaseDir } = getApiConfig();
  return {
    outputs: {
      typegen: join(packageBaseDir, "src/types/nexus-typegen.ts"),
      schema: false as const,
    },
    contextType: {
      module: join(packageBaseDir, "src/nexus-graphql/context.ts"),
      export: "NexusResolverContext",
    },
  };
};

export const nexusSchema = makeSchema(nexusSchemaConfig);
