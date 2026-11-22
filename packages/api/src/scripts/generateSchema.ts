import { writeFileSync } from "node:fs";
import { join } from "node:path";
// Nexus is a CommonJS package: Node sees only some of its named exports, so the
// default import is used (`generateSchema` is `nexus.core.generateSchema`)
import nexus from "nexus";

import { getApiConfig } from "../config";
import {
  nexusSchemaConfig,
  nexusTypegenOutputs,
} from "../nexus-graphql/schema";
import { printSchemaFile } from "../schema/printSchema";
import { schema } from "../schema/schema";
import { isMainModule } from "../utils/isMainModule";

/**
 * Writes the two generated GraphQL files: `graphql/schema.graphql` (the schema
 * the API serves, printed sorted) and the Nexus typings. Run `npm run generate:schema`.
 */
export const run = async () => {
  await nexus.core.generateSchema({
    ...nexusSchemaConfig,
    ...nexusTypegenOutputs(),
    shouldGenerateArtifacts: true,
  });
  const file = join(getApiConfig().packageBaseDir, "graphql/schema.graphql");
  writeFileSync(file, printSchemaFile(schema));
  console.log(`generate:schema: wrote ${file} and the Nexus typings`);
};

if (isMainModule(import.meta.url)) {
  run()
    .then(() => process.exit(0))
    .catch((error) => {
      // an error here must fail the command (a rejected top-level await can end tsx with code 0)
      console.error(error);
      process.exit(1);
    });
}
