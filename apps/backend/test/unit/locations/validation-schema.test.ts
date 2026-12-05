/**
 * Locations form validation (modules/Locations/forms/ModuleLocationValidationSchema.ts).
 * The schemas validate the react-hook-form values of the Create and Update screens
 * (multilingual fields flattened to `title_de`, `slug_en`, …).
 *
 * The `html()` rule of the description fields parses the value with the browser's DOMParser.
 * The unit project runs in node, so the test provides jsdom's DOMParser (the same parser
 * semantics as the browser; the API package already depends on jsdom).
 *
 * The schema imports the `~/config` barrel, which also pulls in the routes and with them the
 * whole UI stack (Leaflet needs `window`). The barrel is replaced by the two leaf modules the
 * schema uses: the languages and the yup rules (`html`, `latitude`, `longitude`).
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { JSDOM } from "jsdom";
import type { AnyObjectSchema, ValidationError } from "yup";
import { outcomeAt } from "../../support/schema-matrix";

vi.mock("~/config", async () => ({
  ...(await vi.importActual<Record<string, unknown>>(
    "~/config/internationalization"
  )),
  ...(await vi.importActual<Record<string, unknown>>("~/config/validation")),
}));

let ModuleLocationCreateSchema: AnyObjectSchema;
let ModuleLocationUpdateSchema: AnyObjectSchema;
let ModuleImportCreateSchema: AnyObjectSchema;
let ModuleImportUpdateSchema: AnyObjectSchema;
let defaultLanguage: string;

beforeAll(async () => {
  (globalThis as unknown as { DOMParser?: unknown }).DOMParser ??= new JSDOM(
    ""
  ).window.DOMParser;
  ({ defaultLanguage } = await import("~/config/internationalization"));
  ({
    ModuleLocationCreateSchema,
    ModuleLocationUpdateSchema,
    ModuleImportCreateSchema,
    ModuleImportUpdateSchema,
  } = await import("~/modules/Locations/forms/ModuleLocationValidationSchema"));
});

/** A complete, valid set of form values as the Create screen submits them. */
const validValues = (overrides: Record<string, unknown> = {}) => ({
  title_de: "Haus am See",
  title_en: "House by the lake",
  slug_de: "haus-am-see",
  slug_en: "house-by-the-lake",
  description_de: "<p>Beschreibung</p>",
  description_en: "<p>Description</p>",
  offers_de: "",
  offers_en: "",
  accessibilityInformation_de: "",
  accessibilityInformation_en: "",
  lat: 52.52,
  lng: 13.405,
  co: "",
  street1: "Unter den Linden",
  street2: "",
  houseNumber: "1",
  postCode: "10117",
  city: "Berlin",
  email1: "info@example.org",
  email2: "",
  phone1: "+49 30 123456",
  website: "https://example.org",
  facebook: "",
  bluesky: "",
  instagram: "",
  youtube: "",
  ownerId: 2,
  ...overrides,
});

/** Paths of every validation error (abortEarly: false), sorted; [] when valid. */
const errorPaths = async (
  schema: AnyObjectSchema,
  values: Record<string, unknown>
) => {
  try {
    await schema.validate(values, { abortEarly: false });
    return [];
  } catch (err) {
    const inner = (err as ValidationError | undefined)?.inner;
    if (!Array.isArray(inner)) throw err;
    return [...new Set(inner.map((e) => e.path))].sort();
  }
};

describe("Locations validation schema: create", () => {
  it("accepts a complete location", async () => {
    expect(await errorPaths(ModuleLocationCreateSchema, validValues())).toEqual(
      []
    );
  });

  it("requires the title and the slug in German and English", async () => {
    const paths = await errorPaths(
      ModuleLocationCreateSchema,
      validValues({
        title_de: "",
        title_en: undefined,
        slug_de: "",
        slug_en: undefined,
      })
    );
    expect(paths).toEqual(["slug_de", "slug_en", "title_de", "title_en"]);
  });

  it("accepts only a-z, digits and '-' in slugs", async () => {
    expect(
      await errorPaths(
        ModuleLocationCreateSchema,
        validValues({ slug_de: "haus am see" })
      )
    ).toEqual(["slug_de"]);
    expect(
      await errorPaths(
        ModuleLocationCreateSchema,
        validValues({ slug_en: "house_by_the_lake" })
      )
    ).toEqual(["slug_en"]);
    expect(
      await errorPaths(
        ModuleLocationCreateSchema,
        validValues({ slug_de: "haus/am/see" })
      )
    ).toEqual(["slug_de"]);
    expect(
      await errorPaths(
        ModuleLocationCreateSchema,
        validValues({ slug_de: "haus-1-am-see" })
      )
    ).toEqual([]);
  });

  it("requires street, house number, post code and city", async () => {
    const paths = await errorPaths(
      ModuleLocationCreateSchema,
      validValues({
        street1: "",
        houseNumber: "",
        postCode: undefined,
        city: "",
      })
    );
    expect(paths).toEqual(["city", "houseNumber", "postCode", "street1"]);
  });

  it("requires latitude and longitude", async () => {
    const paths = await errorPaths(
      ModuleLocationCreateSchema,
      validValues({ lat: undefined, lng: undefined })
    );
    expect(paths).toEqual(["lat", "lng"]);
  });

  it("rejects a latitude beyond ±90 and a longitude beyond ±180", async () => {
    expect(
      await errorPaths(
        ModuleLocationCreateSchema,
        validValues({ lat: 90.5, lng: 13.4 })
      )
    ).toEqual(["lat"]);
    expect(
      await errorPaths(
        ModuleLocationCreateSchema,
        validValues({ lat: -91, lng: 13.4 })
      )
    ).toEqual(["lat"]);
    expect(
      await errorPaths(
        ModuleLocationCreateSchema,
        validValues({ lat: 52.5, lng: 180.01 })
      )
    ).toEqual(["lng"]);
    expect(
      await errorPaths(
        ModuleLocationCreateSchema,
        validValues({ lat: 52.5, lng: -181 })
      )
    ).toEqual(["lng"]);
    expect(
      await errorPaths(
        ModuleLocationCreateSchema,
        validValues({ lat: -89.9, lng: 179.9 })
      )
    ).toEqual([]);
  });

  it("checks both email addresses", async () => {
    const paths = await errorPaths(
      ModuleLocationCreateSchema,
      validValues({ email1: "not-an-email", email2: "also@not" })
    );
    expect(paths).toEqual(["email1", "email2"]);
  });

  it("checks the website and social media URLs", async () => {
    const paths = await errorPaths(
      ModuleLocationCreateSchema,
      validValues({
        website: "example.org",
        facebook: "facebook",
        bluesky: "x",
        instagram: "insta gram",
        youtube: "yt",
      })
    );
    expect(paths).toEqual([
      "bluesky",
      "facebook",
      "instagram",
      "website",
      "youtube",
    ]);
    expect(
      await errorPaths(
        ModuleLocationCreateSchema,
        validValues({
          facebook: "https://facebook.com/a",
          instagram: "https://instagram.com/a",
          youtube: "https://youtube.com/a",
        })
      )
    ).toEqual([]);
  });

  it("limits the description to 2000 characters of text", async () => {
    const long = `<p>${"a".repeat(2001)}</p>`;
    expect(
      await errorPaths(
        ModuleLocationCreateSchema,
        validValues({ description_de: long })
      )
    ).toEqual(["description_de"]);
    const atLimit = `<p><strong>${"a".repeat(2000)}</strong></p>`;
    expect(
      await errorPaths(
        ModuleLocationCreateSchema,
        validValues({ description_de: atLimit })
      )
    ).toEqual([]);
  });

  it("requires alt text and credits of each gallery image in the default language only", async () => {
    const other = defaultLanguage === "de" ? "en" : "de";
    const image = (o: Record<string, unknown>) => ({
      id: 302,
      [`alt_${defaultLanguage}`]: "Bild",
      [`credits_${defaultLanguage}`]: "Fotograf",
      [`alt_${other}`]: "",
      [`credits_${other}`]: "",
      ...o,
    });

    expect(
      await errorPaths(
        ModuleLocationCreateSchema,
        validValues({ images: [image({})] })
      )
    ).toEqual([]);
    expect(
      await errorPaths(
        ModuleLocationCreateSchema,
        validValues({
          images: [
            image({
              [`alt_${defaultLanguage}`]: "",
              [`credits_${defaultLanguage}`]: "",
            }),
          ],
        })
      )
    ).toEqual([
      `images[0].alt_${defaultLanguage}`,
      `images[0].credits_${defaultLanguage}`,
    ]);
  });

  it("requires an uploaded image in every gallery slot", async () => {
    const images = [
      {
        id: undefined,
        [`alt_${defaultLanguage}`]: "Bild",
        [`credits_${defaultLanguage}`]: "Fotograf",
      },
    ];
    expect(
      await errorPaths(ModuleLocationCreateSchema, validValues({ images }))
    ).toEqual(["images[0].id"]);
  });
});

describe("Locations validation schema: update (hero image)", () => {
  it("requires hero image alt text and credits in the default language once a hero image is set", async () => {
    const other = defaultLanguage === "de" ? "en" : "de";
    const paths = await errorPaths(
      ModuleLocationUpdateSchema,
      validValues({
        heroImage: 301,
        [`heroImage_alt_${defaultLanguage}`]: "",
        [`heroImage_credits_${defaultLanguage}`]: "",
      })
    );
    expect(paths).toEqual([
      `heroImage_alt_${defaultLanguage}`,
      `heroImage_credits_${defaultLanguage}`,
    ]);

    // the other language stays optional
    expect(
      await errorPaths(
        ModuleLocationUpdateSchema,
        validValues({
          heroImage: 301,
          [`heroImage_alt_${defaultLanguage}`]: "Bild",
          [`heroImage_credits_${defaultLanguage}`]: "Fotograf",
          [`heroImage_alt_${other}`]: "",
          [`heroImage_credits_${other}`]: "",
        })
      )
    ).toEqual([]);
  });

  it("does not require hero image alt text or credits without a hero image", async () => {
    for (const heroImage of [undefined, null, 0]) {
      const paths = await errorPaths(
        ModuleLocationUpdateSchema,
        validValues({
          heroImage,
          [`heroImage_alt_${defaultLanguage}`]: "",
          [`heroImage_credits_${defaultLanguage}`]: "",
        })
      );
      expect(paths, `heroImage = ${heroImage}`).toEqual([]);
    }
  });

  it("requires an owner: an empty owner select says so, 0 counts as a number", async () => {
    for (const ownerId of [undefined, null, "", " "])
      expect(
        await outcomeAt(ModuleLocationUpdateSchema, "ownerId", {
          ...validValues(),
          ownerId,
        }),
        String(ownerId)
      ).toEqual({ path: "ownerId", message: "validation.owner.required" });
    expect(
      await outcomeAt(ModuleLocationUpdateSchema, "ownerId", {
        ...validValues(),
        ownerId: 0,
      })
    ).toBe("valid");
  });

  it("keeps every create rule", async () => {
    const paths = await errorPaths(
      ModuleLocationUpdateSchema,
      validValues({ title_de: "", street1: "", lat: undefined })
    );
    expect(paths).toEqual(["lat", "street1", "title_de"]);
  });
});

describe("Locations validation schema: the agency", () => {
  it("an empty agency never blocks the save: NULL, an empty string and no value are all valid", async () => {
    for (const agency of [null, "", undefined])
      expect(
        await outcomeAt(ModuleLocationUpdateSchema, "agency", {
          ...validValues(),
          agency,
        })
      ).toBe("valid");
  });

  it("an agency that is not text is still refused", async () => {
    expect(
      await outcomeAt(ModuleLocationUpdateSchema, "agency", {
        ...validValues(),
        agency: { x: 1 },
      })
    ).not.toBe("valid");
  });
});

describe("Locations validation schema: the import file", () => {
  it("the import update requires the uploaded file, with its own message", async () => {
    const REQUIRED = { path: "file", message: "validation.file.required" };
    const base = { title: "x", status: 1 };
    expect(await outcomeAt(ModuleImportUpdateSchema, "file", base)).toEqual(
      REQUIRED
    );
    expect(
      await outcomeAt(ModuleImportUpdateSchema, "file", { ...base, file: null })
    ).toEqual(REQUIRED);
    expect(
      await outcomeAt(ModuleImportUpdateSchema, "file", { ...base, file: 32 })
    ).toBe("valid");
  });

  it("the import create asks for no file (the file is uploaded after the draft is saved)", async () => {
    await expect(
      ModuleImportCreateSchema.validate({ title: "x" })
    ).resolves.toBeTruthy();
  });
});
