/**
 * Unit project globalSetup: the unit tests import the generated Prisma client
 * (`packages/api/src/generated/prisma`, not committed), so make sure it exists and matches the schema.
 */
import { ensurePrismaClient } from "../support/container";

export default function setup() {
  ensurePrismaClient();
}
