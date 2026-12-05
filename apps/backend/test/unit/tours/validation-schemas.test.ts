/**
 * Tours form validation (modules/Tours/forms/ValidationSchemas.ts): the tour Create and Update
 * schemas and the tour stop Create and Update schemas. They validate the react-hook-form values
 * (multilingual fields flattened to `title_de`, `slug_en`, …).
 *
 * The "default language" rules (intro and description required, hero image alt text and
 * credits) follow `defaultLanguage` of `~/config`, which comes from VITE_DEFAULT_LANGUAGE; the
 * tests read it instead of assuming a language.
 *
 * The `html()`/`nonEmptyHtml()` rules parse the value with DOMParser; the unit project runs in
 * node, so jsdom's DOMParser is provided. The `~/config` barrel pulls in the routes and the whole
 * UI stack, so it is replaced by the two leaf modules the schemas use (as in the Locations
 * schema test).
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { JSDOM } from "jsdom";
import type { AnyObjectSchema, ValidationError } from "yup";

vi.mock("~/config", async () => ({
  ...(await vi.importActual<Record<string, unknown>>(
    "~/config/internationalization"
  )),
  ...(await vi.importActual<Record<string, unknown>>("~/config/validation")),
}));

let ModuleTourSchemaCreate: AnyObjectSchema;
let ModuleTourSchemaUpdate: AnyObjectSchema;
let ModuleTourStopCreateSchema: AnyObjectSchema;
let ModuleTourStopUpdateSchema: AnyObjectSchema;
let defaultLanguage: string;
let other: string;

beforeAll(async () => {
  (globalThis as unknown as { DOMParser?: unknown }).DOMParser ??= new JSDOM(
    ""
  ).window.DOMParser;
  ({ defaultLanguage } = await import("~/config/internationalization"));
  other = defaultLanguage === "de" ? "en" : "de";
  ({
    ModuleTourSchemaCreate,
    ModuleTourSchemaUpdate,
    ModuleTourStopCreateSchema,
    ModuleTourStopUpdateSchema,
  } = await import("~/modules/Tours/forms/ValidationSchemas"));
});

/** A complete, valid set of tour form values as the Create screen submits them. */
const tourValues = (overrides: Record<string, unknown> = {}) => ({
  title_de: "Rundgang Mitte",
  title_en: "Walk Mitte",
  slug_de: "rundgang-mitte",
  slug_en: "walk-mitte",
  teaser_de: "<p>Anriss</p>",
  teaser_en: "<p>Teaser</p>",
  description_de: "<p>Beschreibung</p>",
  description_en: "<p>Description</p>",
  orderNumber: "1",
  path: "{}",
  ...overrides,
});

/** Tour values as the Update screen submits them (duration and distance filled). */
const tourUpdateValues = (overrides: Record<string, unknown> = {}) =>
  tourValues({
    duration_de: "2 Stunden",
    duration_en: "2 hours",
    distance_de: "3 km",
    distance_en: "3 km",
    status: 3,
    ownerId: 2,
    ...overrides,
  });

/** Tour stop values as the CreateTourStop screen submits them. */
const stopValues = (overrides: Record<string, unknown> = {}) => ({
  title_de: "Halt 1",
  title_en: "Stop 1",
  teaser_de: "<p>Anriss</p>",
  teaser_en: "<p>Teaser</p>",
  description_de: "<p>Beschreibung</p>",
  description_en: "<p>Description</p>",
  locationId: 21,
  ...overrides,
});

/** Every validation error (abortEarly: false) as path → message; {} when valid. */
const errors = async (
  schema: AnyObjectSchema,
  values: Record<string, unknown>
) => {
  try {
    await schema.validate(values, { abortEarly: false });
    return {};
  } catch (err) {
    const inner = (err as ValidationError | undefined)?.inner;
    if (!Array.isArray(inner)) throw err;
    return Object.fromEntries(inner.map((e) => [e.path, e.message])) as Record<
      string,
      string
    >;
  }
};
const errorPaths = async (
  schema: AnyObjectSchema,
  values: Record<string, unknown>
) => Object.keys(await errors(schema, values)).sort();

describe("Tours validation schema: tour create (T-U2)", () => {
  it("accepts a complete tour (T-U2)", async () => {
    expect(await errorPaths(ModuleTourSchemaCreate, tourValues())).toEqual([]);
  });

  it("requires the title and the slug in German and English (T-U2)", async () => {
    const paths = await errorPaths(
      ModuleTourSchemaCreate,
      tourValues({
        title_de: "",
        title_en: undefined,
        slug_de: "",
        slug_en: undefined,
      })
    );
    expect(paths).toEqual(["slug_de", "slug_en", "title_de", "title_en"]);
  });

  it("accepts only a-z, digits and '-' in slugs (T-U2)", async () => {
    expect(
      await errors(
        ModuleTourSchemaCreate,
        tourValues({ slug_de: "rundgang mitte" })
      )
    ).toEqual({
      slug_de: "validation.slug.invalidcharacters",
    });
    expect(
      await errorPaths(
        ModuleTourSchemaCreate,
        tourValues({ slug_en: "walk_mitte" })
      )
    ).toEqual(["slug_en"]);
    expect(
      await errorPaths(
        ModuleTourSchemaCreate,
        tourValues({ slug_de: "rundgang/mitte" })
      )
    ).toEqual(["slug_de"]);
    expect(
      await errorPaths(
        ModuleTourSchemaCreate,
        tourValues({ slug_de: "rundgang-2-mitte" })
      )
    ).toEqual([]);
  });

  it("requires a numeric order number (T-U2)", async () => {
    expect(
      await errorPaths(
        ModuleTourSchemaCreate,
        tourValues({ orderNumber: undefined })
      )
    ).toEqual(["orderNumber"]);
    expect(
      await errorPaths(
        ModuleTourSchemaCreate,
        tourValues({ orderNumber: "first" })
      )
    ).toEqual(["orderNumber"]);
    expect(
      await errorPaths(
        ModuleTourSchemaCreate,
        tourValues({ orderNumber: "12" })
      )
    ).toEqual([]);
  });

  it("requires intro and description in the default language only (T-U2)", async () => {
    const paths = await errorPaths(
      ModuleTourSchemaCreate,
      tourValues({
        [`teaser_${defaultLanguage}`]: "<p></p>",
        [`description_${defaultLanguage}`]: "",
      })
    );
    expect(paths).toEqual([
      `description_${defaultLanguage}`,
      `teaser_${defaultLanguage}`,
    ]);
    expect(
      await errorPaths(
        ModuleTourSchemaCreate,
        tourValues({ [`teaser_${other}`]: "", [`description_${other}`]: "" })
      )
    ).toEqual([]);
  });

  it("limits the intro to 200 characters of text (T-U2)", async () => {
    const long = `<p>${"a".repeat(201)}</p>`;
    expect(
      await errorPaths(
        ModuleTourSchemaCreate,
        tourValues({ [`teaser_${defaultLanguage}`]: long })
      )
    ).toEqual([`teaser_${defaultLanguage}`]);
    expect(
      await errorPaths(
        ModuleTourSchemaCreate,
        tourValues({ [`teaser_${other}`]: long })
      )
    ).toEqual([`teaser_${other}`]);
    const atLimit = `<p><strong>${"a".repeat(200)}</strong></p>`;
    expect(
      await errorPaths(
        ModuleTourSchemaCreate,
        tourValues({ [`teaser_${defaultLanguage}`]: atLimit })
      )
    ).toEqual([]);
  });

  it("does not require duration and distance on create (T-U2)", async () => {
    expect(
      await errorPaths(
        ModuleTourSchemaCreate,
        tourValues({ duration_de: "", distance_en: undefined })
      )
    ).toEqual([]);
  });

  it("accepts the empty path {} as object and as the hidden field's string (T-U2)", async () => {
    expect(
      await errorPaths(ModuleTourSchemaCreate, tourValues({ path: {} }))
    ).toEqual([]);
    expect(
      await errorPaths(ModuleTourSchemaUpdate, tourUpdateValues({ path: {} }))
    ).toEqual([]);
    expect(
      await errorPaths(ModuleTourSchemaUpdate, tourUpdateValues({ path: "{}" }))
    ).toEqual([]);
  });
});

describe("Tours validation schema: tour update (T-U2)", () => {
  it("accepts a complete tour (T-U2)", async () => {
    expect(
      await errorPaths(ModuleTourSchemaUpdate, tourUpdateValues())
    ).toEqual([]);
  });

  it("requires duration and distance in every active language (T-U2)", async () => {
    const paths = await errorPaths(
      ModuleTourSchemaUpdate,
      tourUpdateValues({
        duration_de: "",
        duration_en: undefined,
        distance_de: undefined,
        distance_en: "",
      })
    );
    expect(paths).toEqual([
      "distance_de",
      "distance_en",
      "duration_de",
      "duration_en",
    ]);
  });

  it("keeps the create rules (title, slug, order number) (T-U2)", async () => {
    const paths = await errorPaths(
      ModuleTourSchemaUpdate,
      tourUpdateValues({
        title_en: "",
        slug_de: "Groß",
        orderNumber: undefined,
      })
    );
    expect(paths).toEqual(["orderNumber", "slug_de", "title_en"]);
  });

  it("requires hero image alt text and credits in the default language once a hero image is set (T-U2)", async () => {
    const paths = await errorPaths(
      ModuleTourSchemaUpdate,
      tourUpdateValues({
        heroImage: 311,
        [`heroImage_alt_${defaultLanguage}`]: "",
        [`heroImage_credits_${defaultLanguage}`]: "",
      })
    );
    expect(paths).toEqual([
      `heroImage_alt_${defaultLanguage}`,
      `heroImage_credits_${defaultLanguage}`,
    ]);
    expect(
      await errorPaths(
        ModuleTourSchemaUpdate,
        tourUpdateValues({
          heroImage: 311,
          [`heroImage_alt_${defaultLanguage}`]: "Bild",
          [`heroImage_credits_${defaultLanguage}`]: "Fotograf",
          [`heroImage_alt_${other}`]: "",
          [`heroImage_credits_${other}`]: "",
        })
      )
    ).toEqual([]);
  });

  it("does not require hero image alt text or credits without a hero image (T-U2)", async () => {
    for (const heroImage of [undefined, null, 0, ""]) {
      const paths = await errorPaths(
        ModuleTourSchemaUpdate,
        tourUpdateValues({
          heroImage,
          [`heroImage_alt_${defaultLanguage}`]: "",
          [`heroImage_credits_${defaultLanguage}`]: "",
        })
      );
      expect(paths, `heroImage ${String(heroImage)}`).toEqual([]);
    }
  });
});

describe("Tours validation schema: tour stop (T-U2)", () => {
  it("accepts a complete stop (T-U2)", async () => {
    expect(await errorPaths(ModuleTourStopCreateSchema, stopValues())).toEqual(
      []
    );
    expect(await errorPaths(ModuleTourStopUpdateSchema, stopValues())).toEqual(
      []
    );
  });

  it("requires the title in German and English (T-U2)", async () => {
    expect(
      await errorPaths(
        ModuleTourStopCreateSchema,
        stopValues({ title_de: "", title_en: undefined })
      )
    ).toEqual(["title_de", "title_en"]);
  });

  it("requires intro and description in the default language only (T-U2)", async () => {
    expect(
      await errorPaths(
        ModuleTourStopCreateSchema,
        stopValues({
          [`teaser_${defaultLanguage}`]: "",
          [`description_${defaultLanguage}`]: "<p></p>",
        })
      )
    ).toEqual([`description_${defaultLanguage}`, `teaser_${defaultLanguage}`]);
    expect(
      await errorPaths(
        ModuleTourStopCreateSchema,
        stopValues({ [`teaser_${other}`]: "", [`description_${other}`]: "" })
      )
    ).toEqual([]);
  });

  it("requires a location: an empty choice gives the 'choose a location' message (T-U2)", async () => {
    expect(
      await errors(ModuleTourStopCreateSchema, stopValues({ locationId: "" }))
    ).toEqual({ locationId: "validation.slug.chooselocation" });
    expect(
      await errors(
        ModuleTourStopCreateSchema,
        stopValues({ locationId: Number.NaN })
      )
    ).toEqual({ locationId: "validation.slug.chooselocation" });
    // a field that was never set gets the same message
    expect(
      await errorPaths(
        ModuleTourStopCreateSchema,
        stopValues({ locationId: undefined })
      )
    ).toEqual(["locationId"]);
    expect(
      await errorPaths(
        ModuleTourStopUpdateSchema,
        stopValues({ locationId: "" })
      )
    ).toEqual(["locationId"]);
  });

  it("requires hero image alt text and credits in the default language once a hero image is set (update) (T-U2)", async () => {
    const paths = await errorPaths(
      ModuleTourStopUpdateSchema,
      stopValues({
        heroImage: 321,
        [`heroImage_alt_${defaultLanguage}`]: "",
        [`heroImage_credits_${defaultLanguage}`]: "",
      })
    );
    expect(paths).toEqual([
      `heroImage_alt_${defaultLanguage}`,
      `heroImage_credits_${defaultLanguage}`,
    ]);
    expect(
      await errorPaths(
        ModuleTourStopUpdateSchema,
        stopValues({
          heroImage: undefined,
          [`heroImage_alt_${defaultLanguage}`]: "",
          [`heroImage_credits_${defaultLanguage}`]: "",
        })
      )
    ).toEqual([]);
  });
});
