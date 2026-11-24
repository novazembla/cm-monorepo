// !!!! ALWAY REMEMBER TO CLOSE YOU DB CONNECTION !!!

import type { ApiPrismaClient } from "../db/client.js";
import { createPrismaClient } from "../db/client.js";
// import { geocodingGetCenterOfGravity } from "../utils/geocoding";

const doChores = async () => {
  let prisma: ApiPrismaClient | null = null;

  try {
    prisma = createPrismaClient({
      connectionLimit: 1,
      log: ["query", "info", "warn", "error"],
    });

    // const centerOfGravity = await geocodingGetCenterOfGravity(prisma);

    // console.log(centerOfGravity);

    // console.log(
    //   await prisma.event.findMany({
    //     where: {
    //       lastEventDate: {
    //         gt: new Date(new Date().setHours(0, 0, 0, 0)).toISOString(),
    //       },
    //     },
    //     orderBy: [
    //       {
    //         firstEventDate: "asc",
    //       },
    //       {
    //         title_de: "asc",
    //       },
    //     ],
    //     select: {
    //       dates: {
    //         select: {
    //           date: true,
    //           begin: true,
    //           end: true,
    //         },
    //       },
    //     },
    //   })
    // );

    // console.log(await prisma.location.findMany());

    // console.log(await prisma.dataExport.findMany());
  } catch (err: any) {
    console.error(err);
  } finally {
    if (prisma) {
      await prisma.$disconnect();
      console.log("Prisma client disconnected");
    }
  }
};

doChores()
  .then(async () => {
    process.exit(0);
  })
  .catch((/* err: any */) => {
    process.exit(1);
  });
