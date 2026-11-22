/**
 * The allowlist of the relation inputs of the data layer: every object is strict (an extra key is
 * rejected, never dropped), the shapes the admin app and the public site send pass, and every
 * model of the layer refuses each relation of its Prisma model that the allowlist does not list.
 *
 * Targets:
 * - packages/api/src/dao/allowlist.ts › allowlist, relation, suggestionInput, parseOrReject
 * - packages/api/src/dao/model.ts › defineModelDao (the key check of create and update)
 *
 * The Prisma data model (`Prisma.dmmf`) is read here only; the production code does not use it.
 */
import { describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import type { z } from "zod";
import { defineSystemAbility } from "@culturemap/core";
import { allowlist, parseOrReject, parseSuggestionInput, relation, suggestionInput } from "../../../src/dao/allowlist";
import {
  daoDataExport,
  daoDataImport,
  daoEvent,
  daoFile,
  daoImage,
  daoLocation,
  daoModule,
  daoPage,
  daoSetting,
  daoTaxonomy,
  daoTerm,
  daoTour,
  daoTourStop,
  daoUser,
} from "../../../src/dao";

/** every Zod node below a schema, found through the definitions Zod 4 keeps */
const nodesOf = (schema: z.ZodType, seen = new Set<unknown>()): z.ZodType[] => {
  if (seen.has(schema)) return [];
  seen.add(schema);

  const def = (schema as any)._zod.def;
  const children: z.ZodType[] = [];

  if (def.shape) children.push(...(Object.values(def.shape) as z.ZodType[]));
  if (def.catchall) children.push(def.catchall);
  if (def.innerType) children.push(def.innerType);
  if (def.element) children.push(def.element);
  if (def.options) children.push(...(def.options as z.ZodType[]));

  return [schema, ...children.flatMap((child) => nodesOf(child, seen))];
};

const allSchemas: Array<[string, z.ZodType]> = [
  ...Object.entries(allowlist).flatMap(([model, { relations }]) =>
    Object.entries(relations).map(([key, rule]): [string, z.ZodType] => [`${model}.${key}`, rule.schema])
  ),
  ...Object.entries(suggestionInput).map(([kind, schema]): [string, z.ZodType] => [`suggestion ${kind}`, schema]),
];

describe("every object of the allowlist is strict", () => {
  it.each(allSchemas)("%s has no loose or stripping object", (_name, schema) => {
    const objects = nodesOf(schema).filter((node) => (node as any)._zod.def.type === "object");

    expect(objects.length).toBeGreaterThan(0);
    objects.forEach((node) => {
      const catchall = (node as any)._zod.def.catchall;
      expect(catchall?._zod.def.type).toBe("never");
    });
  });

  it.each(allSchemas)("%s rejects an extra key at the top level", (_name, schema) => {
    expect(schema.safeParse({ notListed: true }).success).toBe(false);
  });
});

describe("an extra key is rejected at each level", () => {
  const extra = { owner: { update: { role: "administrator" } } };

  it.each([
    ["a reference", relation.toMany(), { connect: [{ id: 1, ...extra }] }],
    ["a single reference", relation.toOne(), { connect: { id: 1, ...extra } }],
    ["the texts of a hero image", relation.heroImage(), { connect: { id: 1 }, update: { ...extra } }],
    ["the status of a hero image", relation.heroImage(), { update: { status: 6 } }],
    ["the meta of a hero image", relation.heroImage(), { update: { meta: {} } }],
    ["a gallery image", relation.images(), { update: [{ where: { id: 1 }, data: { status: 6 } }] }],
    ["the key of a gallery image", relation.images(), { update: [{ where: { id: 1, ...extra }, data: {} }] }],
    ["a new gallery image", relation.images(), { create: [{ alt_de: "x" }] }],
    ["a date row", relation.eventDates(), { create: [{ date: "2030-05-01", begin: "2030-05-01", end: "2030-05-01", eventId: 5 }] }],
    ["a date update", relation.eventDates(), { update: [{ where: { id: 1 }, data: { eventId: 5 } }] }],
    ["a nested write of a connect-only relation", relation.connectOnly(), { create: [{}] }],
  ])("%s", (_name, schema, value) => {
    expect(schema.safeParse(value).success).toBe(false);
  });

  it("refuses the nested writes of a suggestion", () => {
    const refuse = (kind: "Event" | "Location", data: Record<string, unknown>) => () => parseSuggestionInput(kind, data);

    expect(refuse("Event", { terms: { create: [{ name_de: "x" }] } })).toThrow("Invalid terms input");
    expect(refuse("Event", { dates: { update: [] } })).toThrow("Invalid dates input");
    expect(refuse("Event", { heroImage: { connect: { id: 1 }, update: { status: 6 } } })).toThrow("Invalid heroImage input");
    expect(refuse("Location", { heroImage: { connect: { id: 1 }, update: { profileImageUsers: {} } } })).toThrow("Invalid heroImage input");
    expect(refuse("Location", { heroImage: { update: { alt_de: "x" } } })).toThrow("Invalid heroImage input");
  });
});

describe("the shapes the admin app and the public site send", () => {
  const dates = [{ date: "2030-05-01T00:00:00.000Z", begin: "2030-05-01T08:00:00.000Z", end: "2030-05-01T16:00:00.000Z" }];
  const text = { alt_de: "Bild", alt_en: "Image", credits_de: "Foto", credits_en: "Photo", cropPosition: 2 };

  it.each([
    ["terms connect, a list", relation.toMany(), { connect: [{ id: 1 }, { id: 2 }] }],
    ["terms connect, an empty list", relation.toMany(), { connect: [] }],
    ["terms set", relation.toMany(), { set: [{ id: 1 }] }],
    ["locations set, one reference", relation.toMany(), { set: { id: 1 } }],
    ["locations set, empty", relation.toMany(), { set: [] }],
    ["locations connect, one reference", relation.toMany(), { connect: { id: 1 } }],
    ["a to-one connect", relation.toOne(), { connect: { id: 1 } }],
    ["a to-one disconnect", relation.toOne(), { disconnect: true }],
    ["a hero image with texts", relation.heroImage(), { connect: { id: 1 }, update: text }],
    ["a gallery", relation.images(), { set: [{ id: 1 }], update: [{ where: { id: 1 }, data: { orderNumber: 0, alt_de: "a", credits_en: "b" } }] }],
    ["the dates of a new event", relation.eventDates(), { create: dates }],
    ["the dates the update service builds", relation.eventDates(), { update: [{ where: { id: 1 }, data: dates[0] }], create: dates, deleteMany: [{ id: 2 }] }],
    ["no dates at all", relation.eventDates(), { update: [], create: [], deleteMany: [] }],
    ["an upload that connects an image", relation.connectOnly(), { connect: { id: 1 } }],
  ])("%s", (_name, schema, value) => {
    expect(schema.safeParse(value).success).toBe(true);
  });

  it("accepts the suggestions of the public form", () => {
    expect(() => parseSuggestionInput("Event", { terms: { connect: [] }, dates: { create: dates }, heroImage: { connect: { id: 3 }, update: text } })).not.toThrow();
    expect(() => parseSuggestionInput("Location", { terms: { connect: [{ id: 1 }] }, heroImage: null })).not.toThrow();
    expect(() => parseSuggestionInput("Location", { title: { de: "x" } })).not.toThrow();
  });

  it("refuses ids that are not whole numbers", () => {
    [relation.toMany().safeParse({ connect: [{ id: 1.5 }] }), relation.toMany().safeParse({ connect: [{ id: "1" }] }), relation.toOne().safeParse({ connect: { id: null } })].forEach(
      (result) => expect(result.success).toBe(false)
    );
  });
});

describe("parseOrReject", () => {
  it("answers invalid input naming the field, without the details of the schema", () => {
    expect(() => parseOrReject(relation.toMany(), { create: [] }, "terms")).toThrowError(
      expect.objectContaining({ message: "Invalid terms input", statusCode: 422 })
    );
  });
});

describe("every model of the layer refuses the relations that the allowlist does not list", () => {
  const daos = {
    User: daoUser,
    Image: daoImage,
    File: daoFile,
    Event: daoEvent,
    Location: daoLocation,
    Tour: daoTour,
    TourStop: daoTourStop,
    Page: daoPage,
    Taxonomy: daoTaxonomy,
    Term: daoTerm,
    Module: daoModule,
    Setting: daoSetting,
    DataImport: daoDataImport,
    DataExport: daoDataExport,
  } as const;

  const system = defineSystemAbility();

  // the owner and the parent of a row are checked by their own rules and keep their own answers
  const hasOwnRule = (model: string, field: string) => field === "owner" || (model === "TourStop" && field === "tour");

  const relationFieldsOf = (model: string) =>
    Prisma.dmmf.datamodel.models
      .find((m) => m.name === model)!
      .fields.filter((field) => field.kind === "object" && !hasOwnRule(model, field.name))
      .map((field) => field.name);

  it("lists the relation fields of the Prisma models, so the check below is not empty", () => {
    expect(relationFieldsOf("Image")).toContain("profileImageUsers");
    expect(relationFieldsOf("Event")).toEqual(expect.arrayContaining(["terms", "images", "heroImage"]));
  });

  Object.entries(daos).forEach(([model, dao]) => {
    const declared = (action: "create" | "update") =>
      Object.entries(allowlist[model as Prisma.ModelName].relations)
        .filter(([, rule]) => rule.on.includes(action))
        .map(([key]) => key);

    it(`${model}: update and create refuse each other relation`, async () => {
      for (const action of ["create", "update"] as const) {
        const refused = relationFieldsOf(model).filter((field) => !declared(action).includes(field));

        for (const field of refused) {
          const input = { [field]: { connect: [{ id: 1 }] }, owner: { connect: { id: 1 } } };
          const attempt = action === "update" ? (dao as any).update(system, 1, input) : (dao as any).create(system, input);

          await expect(attempt, `${model}.${field} on ${action}`).rejects.toMatchObject({ message: `Invalid ${field} input`, statusCode: 422 });
        }
      }
    });

    it(`${model}: update and create refuse a key that is no column and no relation`, async () => {
      const input = { notAColumn: true, owner: { connect: { id: 1 } } };

      await expect((dao as any).update(system, 1, input)).rejects.toMatchObject({ message: "Invalid notAColumn input", statusCode: 422 });
      await expect((dao as any).create(system, input)).rejects.toMatchObject({ message: "Invalid notAColumn input", statusCode: 422 });
    });
  });
});
