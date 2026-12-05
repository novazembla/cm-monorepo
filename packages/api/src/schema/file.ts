import type { File as FileRow } from "../generated/prisma/client.js";

import { builder } from "./builder.js";
import { translatedField } from "./fields.js";

/** A file row as the data layer returns it (it has no order number: that field answers null). */
export type FileShape = FileRow & { orderNumber?: number | null };

export const File = builder.objectRef<FileShape>("File").implement({
  fields: (t) => ({
    id: t.exposeInt("id", { nullable: false }),
    ownerId: t.exposeInt("ownerId", { nullable: false }),
    nanoid: t.exposeString("nanoid"),
    status: t.exposeInt("status"),
    meta: t.field({
      type: "JSON",
      // we want to prune the meta data from some values that are maybe giving somethis away (like server paths)
      // so only expose save attributes
      resolve: (p) => {
        const meta = (p as { meta?: unknown } | null | undefined)?.meta as
          | {
              originalFileUrl?: string;
              originalFileName?: string;
              mimeType?: string;
              size?: number;
            }
          | null
          | undefined;

        if (meta?.originalFileUrl) {
          return {
            originalFileUrl: meta?.originalFileUrl,
            originalFileName: meta?.originalFileName,
            mimeType: meta?.mimeType,
            size: meta?.size,
          };
        }
        return null;
      },
    }),
    orderNumber: t.exposeInt("orderNumber"),
    title: translatedField(t, "title"),
    credits: translatedField(t, "credits"),
    createdAt: t.expose("createdAt", { type: "DateTime" }),
    updatedAt: t.expose("updatedAt", { type: "DateTime" }),
  }),
});
