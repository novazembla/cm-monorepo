import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { getApiConfig } from "../config/index.js";
import { printSchemaFile } from "../schema/printSchema.js";
import { schema } from "../schema/schema.js";
import { isMainModule } from "../utils/isMainModule.js";

/**
 * Writes the generated GraphQL file `graphql/schema.graphql` (the schema the API
 * serves, printed sorted). Run `npm run generate:schema`.
 */
export const run = async () => {
  const file = join(getApiConfig().packageBaseDir, "graphql/schema.graphql");
  writeFileSync(file, printSchemaFile(schema));
  console.log(`generate:schema: wrote ${file}`);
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
