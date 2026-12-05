import { geocodingQueryConfiguredProvider } from "../utils/geocoding/index.js";

import { builder } from "./builder.js";

const GeoCodeResult = builder
  .objectRef<{ geojson: unknown; count: number }>("GeoCodeResult")
  .implement({
    fields: (t) => ({
      geojson: t.field({
        type: "JSON",
        nullable: false,
        resolve: (p) => p.geojson,
      }),
      count: t.exposeInt("count", { nullable: false }),
    }),
  });

builder.queryFields((t) => ({
  geocode: t.field({
    type: GeoCodeResult,
    args: {
      q: t.arg.string({ required: true }),
    },
    resolve: async (_root, args) => {
      const result = await geocodingQueryConfiguredProvider("autocomplete", {
        street1: args.q,
      });
      return {
        geojson: result,
        count: Array.isArray(result?.features) ? result?.features?.length : 0,
      } as any;
    },
  }),
}));
