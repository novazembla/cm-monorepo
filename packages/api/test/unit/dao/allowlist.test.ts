/**
 * The allowlist of the relation inputs of the data layer: every object is strict (an extra key is
 * rejected, never dropped), the shapes the admin app and the public site send pass, and every
 * model of the layer refuses each relation of its Prisma model that the allowlist does not list.
 *
 * Targets:
 * - packages/api/src/dao/allowlist.ts › allowlist, relation, suggestionInput, parseOrReject
 * - packages/api/src/dao/model.ts › defineModelDao (the key check of create and update)
 *
 * The Prisma data model is read here only; the production code does not use it. The generated client has no
 * `Prisma.dmmf`: the model list comes from the client's runtime data model (`_runtimeDataModel`, an internal
 * of the pinned Prisma version; the helper below fails loudly if its shape changes). An unconnected client
 * is enough, it opens no connection before the first query.
 */
import { describe, expect, it } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  type Prisma,
  PrismaClient,
} from "../../../src/generated/prisma/client";
import type { z } from "zod";
import { defineSystemAbility } from "@culturemap/core";
import { expectFound } from "../../support/graphql-result";
import {
  GALLERY_LIMIT_MESSAGE,
  GALLERY_MAX_IMAGES,
  allowlist,
  mailScopeRule,
  parseFilters,
  parseOrReject,
  parseSuggestionInput,
  passwordRule,
  relation,
  suggestionInput,
  userRoleRule,
} from "../../../src/dao/allowlist";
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

/** the part of the definition Zod 4 keeps on a schema that is read here */
interface ZodDefinition {
  type?: string;
  shape?: Record<string, z.ZodType>;
  catchall?: z.ZodType;
  innerType?: z.ZodType;
  element?: z.ZodType;
  options?: z.ZodType[];
  in?: z.ZodType;
  out?: z.ZodType;
  getter?: () => z.ZodType;
}

const definitionOf = (schema: z.ZodType): ZodDefinition =>
  (schema as unknown as { _zod: { def: ZodDefinition } })._zod.def;

/** every Zod node below a schema, found through the definitions Zod 4 keeps */
const nodesOf = (schema: z.ZodType, seen = new Set<unknown>()): z.ZodType[] => {
  if (seen.has(schema)) return [];
  seen.add(schema);

  const def = definitionOf(schema);
  const children: z.ZodType[] = [];

  if (def.shape) children.push(...Object.values(def.shape));
  if (def.catchall) children.push(def.catchall);
  if (def.innerType) children.push(def.innerType);
  if (def.element) children.push(def.element);
  if (def.options) children.push(...def.options);

  return [schema, ...children.flatMap((child) => nodesOf(child, seen))];
};

const allSchemas: Array<[string, z.ZodType]> = [
  ...Object.entries(allowlist).flatMap(([model, { relations }]) =>
    Object.entries(relations).map(([key, rule]): [string, z.ZodType] => [
      `${model}.${key}`,
      rule.schema,
    ])
  ),
  ...Object.entries(suggestionInput).map(
    ([kind, schema]): [string, z.ZodType] => [`suggestion ${kind}`, schema]
  ),
];

type RuntimeDataModel = {
  models: Record<string, { fields: Array<{ name: string; kind: string }> }>;
};

/** the fields (name, kind) of a Prisma model, as the generated client knows them */
const dataModel = (() => {
  let models: RuntimeDataModel["models"] | undefined;
  return (model: string) => {
    models ??= (
      new PrismaClient({
        adapter: new PrismaPg({
          connectionString: "postgresql://unused:unused@127.0.0.1:1/unused",
        }),
      }) as unknown as { _runtimeDataModel: RuntimeDataModel }
    )._runtimeDataModel.models;
    const found = models?.[model];
    if (!found)
      throw new Error(`Prisma runtime data model has no model ${model}`);
    return found;
  };
})();

describe("every object of the allowlist is strict", () => {
  it.each(allSchemas)(
    "%s has no loose or stripping object",
    (_name, schema) => {
      const objects = nodesOf(schema).filter(
        (node) => definitionOf(node).type === "object"
      );

      expect(objects.length).toBeGreaterThan(0);
      objects.forEach((node) => {
        const catchall = definitionOf(node).catchall;
        expect(catchall && definitionOf(catchall).type).toBe("never");
      });
    }
  );

  it.each(allSchemas)(
    "%s rejects an extra key at the top level",
    (_name, schema) => {
      expect(schema.safeParse({ notListed: true }).success).toBe(false);
    }
  );
});

describe("an extra key is rejected at each level", () => {
  const extra = { owner: { update: { role: "administrator" } } };

  it.each([
    ["a reference", relation.toMany(), { connect: [{ id: 1, ...extra }] }],
    ["a single reference", relation.toOne(), { connect: { id: 1, ...extra } }],
    [
      "the texts of a hero image",
      relation.heroImage(),
      { connect: { id: 1 }, update: { ...extra } },
    ],
    [
      "the status of a hero image",
      relation.heroImage(),
      { update: { status: 6 } },
    ],
    [
      "the meta of a hero image",
      relation.heroImage(),
      { update: { meta: {} } },
    ],
    [
      "a gallery image",
      relation.images(),
      { update: [{ where: { id: 1 }, data: { status: 6 } }] },
    ],
    [
      "the key of a gallery image",
      relation.images(),
      { update: [{ where: { id: 1, ...extra }, data: {} }] },
    ],
    ["a new gallery image", relation.images(), { create: [{ alt_de: "x" }] }],
    [
      "a date row",
      relation.eventDates(),
      {
        create: [
          {
            date: "2030-05-01",
            begin: "2030-05-01",
            end: "2030-05-01",
            eventId: 5,
          },
        ],
      },
    ],
    [
      "a date update",
      relation.eventDates(),
      { update: [{ where: { id: 1 }, data: { eventId: 5 } }] },
    ],
    [
      "a nested write of a connect-only relation",
      relation.connectOnly(),
      { create: [{}] },
    ],
  ])("%s", (_name, schema, value) => {
    expect(schema.safeParse(value).success).toBe(false);
  });

  it("refuses the nested writes of a suggestion", () => {
    const refuse =
      (kind: "Event" | "Location", data: Record<string, unknown>) => () =>
        parseSuggestionInput(kind, data);

    expect(refuse("Event", { terms: { create: [{ name_de: "x" }] } })).toThrow(
      "Invalid terms input"
    );
    expect(refuse("Event", { dates: { update: [] } })).toThrow(
      "Invalid dates input"
    );
    expect(
      refuse("Event", {
        heroImage: { connect: { id: 1 }, update: { status: 6 } },
      })
    ).toThrow("Invalid heroImage input");
    expect(
      refuse("Location", {
        heroImage: { connect: { id: 1 }, update: { profileImageUsers: {} } },
      })
    ).toThrow("Invalid heroImage input");
    expect(
      refuse("Location", { heroImage: { update: { alt_de: "x" } } })
    ).toThrow("Invalid heroImage input");
  });
});

describe("the shapes the admin app and the public site send", () => {
  const dates = [
    {
      date: "2030-05-01T00:00:00.000Z",
      begin: "2030-05-01T08:00:00.000Z",
      end: "2030-05-01T16:00:00.000Z",
    },
  ];
  const text = {
    alt_de: "Bild",
    alt_en: "Image",
    credits_de: "Foto",
    credits_en: "Photo",
    cropPosition: 2,
  };

  it.each([
    [
      "terms connect, a list",
      relation.toMany(),
      { connect: [{ id: 1 }, { id: 2 }] },
    ],
    ["terms connect, an empty list", relation.toMany(), { connect: [] }],
    ["terms set", relation.toMany(), { set: [{ id: 1 }] }],
    ["locations set, one reference", relation.toMany(), { set: { id: 1 } }],
    ["locations set, empty", relation.toMany(), { set: [] }],
    [
      "locations connect, one reference",
      relation.toMany(),
      { connect: { id: 1 } },
    ],
    ["a to-one connect", relation.toOne(), { connect: { id: 1 } }],
    ["a to-one disconnect", relation.toOne(), { disconnect: true }],
    [
      "a hero image with texts",
      relation.heroImage(),
      { connect: { id: 1 }, update: text },
    ],
    [
      "a gallery",
      relation.images(),
      {
        set: [{ id: 1 }],
        update: [
          {
            where: { id: 1 },
            data: { orderNumber: 0, alt_de: "a", credits_en: "b" },
          },
        ],
      },
    ],
    ["the dates of a new event", relation.eventDates(), { create: dates }],
    [
      "the dates the update service builds",
      relation.eventDates(),
      {
        update: [{ where: { id: 1 }, data: dates[0] }],
        create: dates,
        deleteMany: [{ id: 2 }],
      },
    ],
    [
      "no dates at all",
      relation.eventDates(),
      { update: [], create: [], deleteMany: [] },
    ],
    [
      "an upload that connects an image",
      relation.connectOnly(),
      { connect: { id: 1 } },
    ],
  ])("%s", (_name, schema, value) => {
    expect(schema.safeParse(value).success).toBe(true);
  });

  it("accepts the suggestions of the public form", () => {
    expect(() =>
      parseSuggestionInput("Event", {
        terms: { connect: [] },
        dates: { create: dates },
        heroImage: {
          connect: { id: 3, claimKey: "key-of-the-upload" },
          update: text,
        },
      })
    ).not.toThrow();
    expect(() =>
      parseSuggestionInput("Location", {
        terms: { connect: [{ id: 1 }] },
        heroImage: null,
      })
    ).not.toThrow();
    expect(() =>
      parseSuggestionInput("Location", { title: { de: "x" } })
    ).not.toThrow();
  });

  it("refuses ids that are not whole numbers", () => {
    [
      relation.toMany().safeParse({ connect: [{ id: 1.5 }] }),
      relation.toMany().safeParse({ connect: [{ id: "1" }] }),
      relation.toOne().safeParse({ connect: { id: null } }),
    ].forEach((result) => {
      expect(result.success).toBe(false);
    });
  });
});

describe("parseOrReject", () => {
  it("answers invalid input naming the field, without the details of the schema", () => {
    expect(() =>
      parseOrReject(relation.toMany(), { create: [] }, "terms")
    ).toThrowError(
      expect.objectContaining({
        message: "Invalid terms input",
        statusCode: 422,
      })
    );
  });
});

describe("the limit of a gallery", () => {
  it("the galleries of locations and events hold at most ten images, the gallery of a tour stop is unlimited", () => {
    expect({
      location: allowlist.Location.relations.images.max,
      event: allowlist.Event.relations.images.max,
      tourStop: allowlist.TourStop.relations.images.max,
    }).toEqual({
      location: GALLERY_MAX_IMAGES,
      event: 10,
      tourStop: undefined,
    });
    expect(GALLERY_MAX_IMAGES).toBe(10);
  });

  it("an upload into a location or event gallery names the relation its image joins", () => {
    expect({
      locations: allowlist.Image.relations.locations.into,
      events: allowlist.Image.relations.events.into,
      tourStops: allowlist.Image.relations.tourStops.into,
      heroImageEvents: allowlist.Image.relations.heroImageEvents.into,
    }).toEqual({
      locations: "images",
      events: "images",
      tourStops: undefined,
      heroImageEvents: undefined,
    });
  });

  it("every `into` names a relation of its target with a limit", () => {
    for (const rule of Object.values(allowlist.Image.relations)) {
      if (!rule.into || !rule.link) continue;
      expect(
        allowlist[rule.link.target].relations[rule.into]?.max
      ).toBeGreaterThan(0);
    }
  });

  it("the message names the limit", () => {
    expect(GALLERY_LIMIT_MESSAGE).toBe("A gallery holds at most 10 images.");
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
  const hasOwnRule = (model: string, field: string) =>
    field === "owner" || (model === "TourStop" && field === "tour");

  const relationFieldsOf = (model: string) =>
    dataModel(model)
      .fields.filter(
        (field) => field.kind === "object" && !hasOwnRule(model, field.name)
      )
      .map((field) => field.name);

  it("lists the relation fields of the Prisma models, so the check below is not empty", () => {
    expect(relationFieldsOf("Image")).toContain("profileImageUsers");
    expect(relationFieldsOf("Event")).toEqual(
      expect.arrayContaining(["terms", "images", "heroImage"])
    );
  });

  Object.entries(daos).forEach(([model, dao]) => {
    // the dao objects differ in their input types; the test sends deliberately wrong input
    const anyDao = dao as unknown as {
      update(system: unknown, id: number, input: unknown): Promise<unknown>;
      create(system: unknown, input: unknown): Promise<unknown>;
    };
    const declared = (action: "create" | "update") =>
      Object.entries(allowlist[model as Prisma.ModelName].relations)
        .filter(([, rule]) => rule.on.includes(action))
        .map(([key]) => key);

    it(`${model}: update and create refuse each other relation`, async () => {
      for (const action of ["create", "update"] as const) {
        const refused = relationFieldsOf(model).filter(
          (field) => !declared(action).includes(field)
        );

        for (const field of refused) {
          const input = {
            [field]: { connect: [{ id: 1 }] },
            owner: { connect: { id: 1 } },
          };
          const attempt =
            action === "update"
              ? anyDao.update(system, 1, input)
              : anyDao.create(system, input);

          await expect(
            attempt,
            `${model}.${field} on ${action}`
          ).rejects.toMatchObject({
            message: `Invalid ${field} input`,
            statusCode: 422,
          });
        }
      }
    });

    it(`${model}: update and create refuse a key that is no column and no relation`, async () => {
      const input = { notAColumn: true, owner: { connect: { id: 1 } } };

      await expect(anyDao.update(system, 1, input)).rejects.toMatchObject({
        message: "Invalid notAColumn input",
        statusCode: 422,
      });
      await expect(anyDao.create(system, input)).rejects.toMatchObject({
        message: "Invalid notAColumn input",
        statusCode: 422,
      });
    });
  });
});

describe("where and orderBy of the reads", () => {
  const filtered = Object.entries(allowlist).filter(
    ([, a]) => a.filters
  ) as Array<[Prisma.ModelName, Required<typeof allowlist.User>]>;
  const classes = ["public", "editorial"] as const;

  /** the keys of the object a (lazy) where schema describes */
  const keysOf = (schema: z.ZodType): string[] => {
    const def = definitionOf(schema);
    if (def.type === "lazy" && def.getter) return keysOf(def.getter());
    return Object.keys(def.shape ?? {});
  };

  it("lists the models that have where and orderBy, so the checks below are not empty", () => {
    expect(filtered.map(([model]) => model).sort()).toEqual([
      "DataExport",
      "DataImport",
      "Event",
      "Image",
      "Location",
      "Page",
      "Taxonomy",
      "Term",
      "Tour",
      "User",
    ]);
  });

  it.each(
    filtered.flatMap(([model]) => classes.map((c) => [model, c] as const))
  )(
    "%s (%s): every object of where and orderBy is strict",
    (model, callerClass) => {
      const { where, orderBy } = expectFound(
        allowlist[model].filters,
        "filters"
      );
      const seen = new Set<unknown>();
      const objects: ZodDefinition[] = [];
      const visit = (schema: z.ZodType) => {
        if (seen.has(schema)) return;
        seen.add(schema);
        const def = definitionOf(schema);
        if (def.type === "object") objects.push(def);
        if (def.type === "lazy" && def.getter) visit(def.getter());
        Object.values(def.shape ?? {}).forEach((child) => {
          visit(child);
        });
        [def.innerType, def.element, def.in, def.out]
          .filter((node): node is z.ZodType => Boolean(node))
          .forEach(visit);
        (def.options ?? []).forEach(visit);
      };
      visit(where[callerClass]);
      visit(orderBy[callerClass]);

      expect(objects.length).toBeGreaterThan(0);
      objects.forEach((def) => {
        expect(def.catchall && definitionOf(def.catchall).type).toBe("never");
      });
    }
  );

  it.each(
    filtered.flatMap(([model]) => classes.map((c) => [model, c] as const))
  )(
    "%s (%s): every listed column and relation exists in the Prisma model, none is private",
    (model, callerClass) => {
      const fields = dataModel(model).fields.map((f) => f.name);
      const listed = keysOf(
        expectFound(allowlist[model].filters, "filters").where[callerClass]
      ).filter((key) => !["AND", "OR", "NOT"].includes(key));

      listed.forEach((key) => {
        expect(fields, `${model}.${key}`).toContain(key);
      });
      ["password", "tokenVersion", "tokens", "meta", "log", "mapping"].forEach(
        (private_) => {
          expect(listed).not.toContain(private_);
        }
      );
    }
  );

  it("a visitor's class never lists the owner or an owner column on the models that have a status", () => {
    for (const model of ["Event", "Location", "Tour", "Page"] as const) {
      const listed = keysOf(
        expectFound(allowlist[model].filters, "filters").where.public
      );
      expect(listed).not.toContain("owner");
      expect(listed).not.toContain("ownerId");
    }
  });

  it("a relation filter reaches the columns of the related row and no further relation", () => {
    const filters = expectFound(allowlist.Event.filters, "filters");
    const nested = { terms: { some: { events: { some: { id: 1 } } } } };

    expect(() =>
      parseFilters(filters, "public", {
        where: { terms: { some: { id: 1 } } },
      })
    ).not.toThrow();
    expect(() => parseFilters(filters, "public", { where: nested })).toThrow(
      "Invalid where input"
    );
    expect(() =>
      parseFilters(filters, "editorial", { where: { owner: { id: 1 } } })
    ).not.toThrow();
    expect(() =>
      parseFilters(filters, "editorial", {
        where: { owner: { email: "a@b.c" } },
      })
    ).toThrow("Invalid where input");
  });

  it("the password rule, the role rule and the mail scope rule", () => {
    expect(
      ["", "123456789"].map((v) => passwordRule.safeParse(v).success)
    ).toEqual([false, false]);
    expect(passwordRule.safeParse("1234567890").success).toBe(true);
    expect(
      ["administrator", "editor", "contributor", "user"].every(
        (v) => userRoleRule.safeParse(v).success
      )
    ).toBe(true);
    expect(
      ["refresh", "api", "bogus", "Editor"].some(
        (v) => userRoleRule.safeParse(v).success
      )
    ).toBe(false);
    expect(
      ["frontend", "backend"].every((v) => mailScopeRule.safeParse(v).success)
    ).toBe(true);
    expect(mailScopeRule.safeParse("bogus").success).toBe(false);
  });
});
