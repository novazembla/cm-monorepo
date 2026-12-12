/**
 * The gallery rule (validation/rules.ts › galleryImagesRule) and where the forms apply its limit: locations
 * and events hold at most ten images, the gallery of a tour stop has none. The limit is an explicit
 * argument of the rule, so a call site that passes none is unlimited.
 *
 * The schemas import the `~/config` barrel (UI stack); it is replaced by the leaf modules with the
 * languages and the yup rules, as in the other schema tests.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { JSDOM } from "jsdom";
import type { AnyObjectSchema } from "yup";
import { outcomeAt } from "../../support/schema-matrix";

vi.mock("~/config", async () => ({
  ...(await vi.importActual<Record<string, unknown>>(
    "~/config/internationalization"
  )),
  ...(await vi.importActual<Record<string, unknown>>("~/config/validation")),
}));

let galleryImagesRule: (options?: {
  max?: number;
  languages?: string[];
}) => AnyObjectSchema;
let GALLERY_MAX_IMAGES: number;
let LocationUpdate: AnyObjectSchema;
let EventUpdate: AnyObjectSchema;
let TourStopUpdate: AnyObjectSchema;
let defaultLanguage: string;

beforeAll(async () => {
  (globalThis as unknown as { DOMParser?: unknown }).DOMParser ??= new JSDOM(
    ""
  ).window.DOMParser;
  await import("~/config/translations");
  ({ defaultLanguage } = await import("~/config/internationalization"));
  ({ galleryImagesRule, GALLERY_MAX_IMAGES } = (await import(
    "~/validation/rules"
  )) as unknown as {
    galleryImagesRule: (options?: {
      max?: number;
      languages?: string[];
    }) => AnyObjectSchema;
    GALLERY_MAX_IMAGES: number;
  });
  ({ ModuleLocationUpdateSchema: LocationUpdate } = await import(
    "~/modules/Locations/forms/ModuleLocationValidationSchema"
  ));
  ({ ModuleEventUpdateSchema: EventUpdate } = await import(
    "~/modules/Events/forms/ModuleEventValidationSchema"
  ));
  ({ ModuleTourStopUpdateSchema: TourStopUpdate } = await import(
    "~/modules/Tours/forms/ValidationSchemas"
  ));
});

const image = (id: number, lang = defaultLanguage) => ({
  id,
  [`alt_${lang}`]: "Bild",
  [`credits_${lang}`]: "Fotograf",
});
const gallery = (count: number, lang = defaultLanguage) =>
  Array.from({ length: count }, (_, i) => image(i + 1, lang));

const TOO_MANY = {
  path: "images",
  message: {
    key: "validation.array.max",
    values: { path: "images", max: 10 },
  },
};

describe("galleryImagesRule", () => {
  it("the limit for locations and events is ten", () => {
    expect(GALLERY_MAX_IMAGES).toBe(10);
  });

  it("with a maximum it accepts that many rows and refuses one more, with the max message", async () => {
    const schema = (max: number) =>
      ({ images: galleryImagesRule({ max }) }) as unknown as Record<
        string,
        unknown
      >;
    const object = async (max: number, rows: number) =>
      outcomeAt(
        (await import("yup")).object().shape(schema(max) as never),
        "images",
        { images: gallery(rows) }
      );

    expect(await object(10, 10)).toBe("valid");
    expect(await object(10, 11)).toEqual(TOO_MANY);
    expect(await object(3, 3)).toBe("valid");
    expect(await object(3, 4)).toEqual({
      ...TOO_MANY,
      message: {
        key: "validation.array.max",
        values: { path: "images", max: 3 },
      },
    });
  });

  it("without a maximum it accepts any number of rows", async () => {
    const { object } = await import("yup");
    const schema = object().shape({
      images: galleryImagesRule() as never,
    });
    expect(await outcomeAt(schema, "images", { images: gallery(40) })).toBe(
      "valid"
    );
  });
});

describe("the forms and the gallery limit", () => {
  it.each([
    ["the location form", () => LocationUpdate, () => defaultLanguage],
    ["the event form", () => EventUpdate, () => "de"],
  ])(
    "%s accepts ten images and refuses eleven",
    async (_name, schema, lang) => {
      expect(
        await outcomeAt(schema(), "images", { images: gallery(10, lang()) })
      ).toBe("valid");
      expect(
        await outcomeAt(schema(), "images", { images: gallery(11, lang()) })
      ).toEqual(TOO_MANY);
    }
  );

  it("the tour stop form has no limit", async () => {
    expect(
      await outcomeAt(TourStopUpdate, "images", { images: gallery(11) })
    ).toBe("valid");
    expect(
      await outcomeAt(TourStopUpdate, "images", { images: gallery(25) })
    ).toBe("valid");
  });

  it("every gallery row still needs an uploaded image in the event form", async () => {
    expect(
      await outcomeAt(EventUpdate, "images[0].id", {
        images: [{ ...image(1, "de"), id: undefined }],
      })
    ).toMatchObject({ path: "images[0].id" });
  });

  it("the event form requires German alt text and credits, whatever the default language is", async () => {
    const bare = { id: 1, alt_de: "", credits_de: "" };
    expect(
      await outcomeAt(EventUpdate, "images[0].alt_de", { images: [bare] })
    ).toMatchObject({ path: "images[0].alt_de" });
    expect(
      await outcomeAt(EventUpdate, "images[0].credits_de", { images: [bare] })
    ).toMatchObject({ path: "images[0].credits_de" });
    // German only: the English texts are no fields of the event gallery, nothing is asked of them
    expect(
      await outcomeAt(EventUpdate, "images", {
        images: [{ id: 1, alt_de: "Bild", credits_de: "Foto" }],
      })
    ).toBe("valid");
  });

  it("the location form keeps asking for the default language only", async () => {
    const other = defaultLanguage === "de" ? "en" : "de";
    const row = {
      id: 1,
      [`alt_${defaultLanguage}`]: "Bild",
      [`credits_${defaultLanguage}`]: "Foto",
      [`alt_${other}`]: "",
      [`credits_${other}`]: "",
    };
    expect(await outcomeAt(LocationUpdate, "images", { images: [row] })).toBe(
      "valid"
    );
  });
});
