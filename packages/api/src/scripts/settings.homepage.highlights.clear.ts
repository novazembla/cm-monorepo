import logger from "../services/serviceLogging.js";

// !!!! ALWAY REMEMBER TO CLOSE YOU DB CONNECTION !!!
import { daoHighlightsClean } from "../dao/index.js";
import { createPrismaClient } from "../db/client.js";
import { runJobCli } from "./lib/jobRun.js";

const doChores = async () => {
  const prisma = createPrismaClient({
    connectionLimit: 1,
    log: ["query", "info", "warn", "error"],
  });

  try {
    const removed = await daoHighlightsClean(prisma);

    for (const entry of removed)
      if (entry.reason === "expired")
        logger.info(`Event ${entry.title} expired, removing from highlights`);

    if (removed.length > 0)
      logger.info(`Removing ${removed.length} highlight(s)`);

    logger.info("settings highlights clear: done");
  } catch (err) {
    logger.error(
      `settings highlights clear: ${(err as Error).name} ${(err as Error).message}`
    );
    logger.debug(JSON.stringify(err));
    throw err;
  } finally {
    await prisma.$disconnect();
    console.log("Prisma client disconnected");
  }
};

// exported so one run can be called directly; the CLI runs only when the file is executed
export const run = runJobCli(
  import.meta.url,
  "settings.homepage.highlights.clear",
  doChores
);
