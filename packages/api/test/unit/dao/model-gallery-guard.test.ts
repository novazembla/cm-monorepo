/**
 * A model whose allowlist limits a relation (a gallery) must lock its row on update: the limit is
 * counted under that lock, so it holds when two writes meet. Defining such a dao without the lock
 * fails when the module loads, not when two writes happen to meet.
 *
 * Targets:
 * - packages/api/src/dao/model.ts › defineModelDao
 * - packages/api/src/dao/galleryLimit.ts › limitedRelations
 */
import { describe, expect, it } from "vitest";
import { defineModelDao } from "../../../src/dao/model";
import type { ModelDeclaration } from "../../../src/dao/model";
import { limitedRelations } from "../../../src/dao/galleryLimit";

const declaration = (
  prismaModel: ModelDeclaration["prismaModel"],
  lockOnUpdate: boolean
) =>
  ({
    model: "Location",
    prismaModel,
    delegate: () => ({}),
    scalarFields: [],
    privateKeysScope: "location",
    ...(lockOnUpdate ? { lockOnUpdate: true as const } : {}),
  }) as unknown as ModelDeclaration;

describe("defineModelDao and limited relations", () => {
  it("lists the limited relations of the models that have one", () => {
    expect(limitedRelations("Location")).toEqual([{ key: "images", max: 10 }]);
    expect(limitedRelations("Event")).toEqual([{ key: "images", max: 10 }]);
    expect(limitedRelations("TourStop")).toEqual([]);
  });

  it.each(["Location", "Event"] as const)(
    "refuses to define a dao for %s without lockOnUpdate",
    (model) => {
      expect(() => defineModelDao(declaration(model, false))).toThrow(
        `${model} has a limited relation and needs lockOnUpdate`
      );
    }
  );

  it.each(["Location", "Event"] as const)(
    "defines a dao for %s with lockOnUpdate",
    (model) => {
      expect(() => defineModelDao(declaration(model, true))).not.toThrow();
    }
  );

  it("defines a dao for a model without a limited relation, with or without the lock", () => {
    expect(() => defineModelDao(declaration("TourStop", false))).not.toThrow();
    expect(() => defineModelDao(declaration("Tour", false))).not.toThrow();
  });
});
