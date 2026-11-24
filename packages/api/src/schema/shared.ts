import { builder } from "./builder.js";

/** The answer of a mutation that only reports success. */
export const BooleanResult = builder
  .objectRef<{ result: boolean }>("BooleanResult")
  .implement({
    fields: (t) => ({
      result: t.exposeBoolean("result", { nullable: false }),
    }),
  });

export const GeoPoint = builder
  .objectRef<{ lat?: number | null; lng?: number | null }>("GeoPoint")
  .implement({
    fields: (t) => ({
      lat: t.exposeFloat("lat"),
      lng: t.exposeFloat("lng"),
    }),
  });
