/**
 * Stops `npm run package:api:db:reset:dev` before it drops every table: the reset runs only
 * against a database on this machine and never with NODE_ENV=production, like the dev seed.
 */
import { assertSafeToSeed } from "./lib.js";

try {
  assertSafeToSeed(process.env.DATABASE_URL, ["--reset"]);
} catch (error) {
  console.error((error as Error).message.replace("[dev-seed]", "[db-reset]"));
  process.exit(1);
}
