/**
 * Settings form validation (config/settings.ts): the field definitions' `validationSchema`s and the
 * schema `getSettingsValidationSchema()` that the Settings screen builds by concatenating them.
 *
 * Every field is probed with "", null, " ", 0 and "untouched" (never set); see
 * test/support/schema-matrix.ts for the expected messages. The map and picker components that
 * config/settings.ts imports (Leaflet needs `window`) are replaced by stubs; they are not used by the
 * schemas.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { JSDOM } from "jsdom";
import type { AnyObjectSchema, ValidationError } from "yup";
import {
  activeLanguages,
  defaultLanguage,
} from "~/config/internationalization";
import {
  ROWS,
  expectField,
  outcomeAt,
  expectedOutcome,
  type Row,
} from "../../support/schema-matrix";

vi.mock("~/components/ui", () => ({
  MapLocation: () => null,
  MappedTaxonomies: () => null,
  EventPlaceTerm: () => null,
}));
vi.mock("~/components/forms", () => ({
  LocationPicker: () => null,
  MappedTaxonomiesPicker: () => null,
  EventPlaceTermPicker: () => null,
}));

const DEF = defaultLanguage as string;
const OTHER = activeLanguages.find((l) => l !== DEF) as string;

let settingFields: Record<string, { validationSchema: AnyObjectSchema }>;
let getSettingsValidationSchema: () => AnyObjectSchema;

beforeAll(async () => {
  // the HTML rules parse the value with DOMParser; the unit project runs in node
  (globalThis as unknown as { DOMParser?: unknown }).DOMParser ??= new JSDOM(
    ""
  ).window.DOMParser;
  await import("~/config/translations");
  ({ settingFields, getSettingsValidationSchema } = (await import(
    "~/config/settings"
  )) as unknown as {
    settingFields: typeof settingFields;
    getSettingsValidationSchema: typeof getSettingsValidationSchema;
  });
});

const schemaOf = (key: string) => settingFields[key].validationSchema;

describe("Settings validation schemas: text settings", () => {
  // Only the default language is required; the other active language is optional.
  const html = [
    "suggestionsIntro",
    "suggestionsIntroEvent",
    "suggestionsTandCInfo",
    "quickSearchInfo",
    "defaultMetaDesc",
  ];

  it("contactEmail: a required e-mail address", async () => {
    expect(Object.keys(schemaOf("contactEmail").fields)).toEqual([
      "contactEmail",
    ]);
    // blank text and 0 are no address, so they are not probed
    await expectField(
      schemaOf("contactEmail"),
      "contactEmail",
      {},
      ROWS.requiredString,
      ["space", "zero"]
    );
    expect(
      await outcomeAt(schemaOf("contactEmail"), "contactEmail", {
        contactEmail: "nobody",
      })
    ).toEqual(expectedOutcome("email", "contactEmail"));
  });

  it("contactEmail: accepts several addresses separated by commas, each a valid address", async () => {
    for (const value of [
      "kultur@lichtenberg.example.org",
      "a@example.org,b@example.org",
      "a@example.org, b@example.org , c@example.org",
    ])
      expect(
        await outcomeAt(schemaOf("contactEmail"), "contactEmail", {
          contactEmail: value,
        }),
        value
      ).toBe("valid");
    for (const value of [
      "a@example.org, nobody",
      "a@example.org,",
      "a@example.org,,b@example.org",
      "a@example.org; b@example.org",
      "a@example.org b@example.org",
    ])
      expect(
        await outcomeAt(schemaOf("contactEmail"), "contactEmail", {
          contactEmail: value,
        }),
        value
      ).toEqual(expectedOutcome("email", "contactEmail"));
  });

  it("contactInfo: required HTML with visible text", async () => {
    expect(Object.keys(schemaOf("contactInfo").fields)).toEqual([
      "contactInfo",
    ]);
    for (const value of ["", "<p></p>", undefined])
      expect(
        await outcomeAt(schemaOf("contactInfo"), "contactInfo", {
          contactInfo: value,
        }),
        String(value)
      ).toEqual(expectedOutcome("requiredKey", "contactInfo"));
    expect(
      await outcomeAt(schemaOf("contactInfo"), "contactInfo", {
        contactInfo: "<p>Kulturamt</p>",
      })
    ).toBe("valid");
  });

  for (const setting of html) {
    it(`${setting}: one field per language, the default language required HTML`, async () => {
      expect(Object.keys(schemaOf(setting).fields).sort()).toEqual(
        [`${setting}_${DEF}`, `${setting}_${OTHER}`].sort()
      );
      for (const value of ["", "<p></p>", undefined])
        expect(
          await outcomeAt(schemaOf(setting), `${setting}_${DEF}`, {
            [`${setting}_${DEF}`]: value,
          }),
          String(value)
        ).toEqual(expectedOutcome("requiredKey", `${setting}_${DEF}`));
      expect(
        await outcomeAt(schemaOf(setting), `${setting}_${DEF}`, {
          [`${setting}_${DEF}`]: "<p>Text</p>",
        })
      ).toBe("valid");
      await expectField(
        schemaOf(setting),
        `${setting}_${OTHER}`,
        {},
        ROWS.optionalString
      );
    });
  }

  it("suggestionsMetaDesc: one field per language, the default language required text", async () => {
    const schema = schemaOf("suggestionsMetaDesc");
    expect(Object.keys(schema.fields).sort()).toEqual(
      [`suggestionsMetaDesc_${DEF}`, `suggestionsMetaDesc_${OTHER}`].sort()
    );
    await expectField(
      schema,
      `suggestionsMetaDesc_${DEF}`,
      {},
      ROWS.requiredString
    );
    await expectField(
      schema,
      `suggestionsMetaDesc_${OTHER}`,
      {},
      ROWS.optionalString
    );
  });
});

describe("Settings validation schemas: map centre", () => {
  const schema = () => schemaOf("centerOfGravity");
  // an empty or blank field is required, 0 is a coordinate
  const row: Row = ["required", "type:number", "required", "ok", "required"];

  it("latitude and longitude are required numbers", async () => {
    expect(Object.keys(schema().fields).sort()).toEqual(["lat", "lng"]);
    await expectField(schema(), "lat", { lng: 13.4 }, row);
    await expectField(schema(), "lng", { lat: 52.5 }, row);
  });

  it("accepts values up to ±90 and ±180 and refuses beyond them", async () => {
    for (const [path, ok, bad] of [
      ["lat", [52.52, -90, 90, -0.1], [90.01, -91]],
      ["lng", [13.4, -180, 180, 0.1], [180.01, -181]],
    ] as const) {
      for (const value of ok)
        expect(
          await outcomeAt(schema(), path, { lat: 1, lng: 1, [path]: value }),
          `${path} ${value}`
        ).toBe("valid");
      for (const value of bad)
        expect(
          await outcomeAt(schema(), path, { lat: 1, lng: 1, [path]: value }),
          `${path} ${value}`
        ).toEqual(expectedOutcome(path, path));
    }
  });

  it("a numeric string is converted, text that is no number is a type error", async () => {
    expect(await outcomeAt(schema(), "lat", { lat: "52.5" })).toBe("valid");
    expect(await outcomeAt(schema(), "lat", { lat: "abc" })).toEqual({
      path: "lat",
      message: "validation.number.notANumber",
    });
  });
});

describe("Settings validation schemas: mapped taxonomies", () => {
  const keys = [
    "typeOfInstitution",
    "typeOfOrganisation",
    "targetAudience",
    "eventType",
    "accessibility",
  ];
  const complete = () => Object.fromEntries(keys.map((k) => [k, "taxonomy"]));

  it("the five mappings are required strings", async () => {
    const schema = schemaOf("taxMapping");
    expect(Object.keys(schema.fields).sort()).toEqual([...keys].sort());
    for (const key of keys)
      await expectField(schema, key, complete(), ROWS.requiredString);
  });

  it("an empty form reports all five", async () => {
    const err: ValidationError = await schemaOf("taxMapping")
      .validate({}, { abortEarly: false })
      .catch((e) => e);
    expect([...new Set(err.inner.map((e) => e.path))].sort()).toEqual(
      [...keys].sort()
    );
  });
});

describe("Settings validation schema: the term for event locations", () => {
  it("is optional text: empty, unset and an id are valid", async () => {
    const schema = schemaOf("eventPlaceTermId");
    expect(Object.keys(schema.fields)).toEqual(["eventPlaceTermId"]);
    await expectField(schema, "eventPlaceTermId", {}, ROWS.optionalString);
    expect(
      await outcomeAt(schema, "eventPlaceTermId", { eventPlaceTermId: "17" })
    ).toBe("valid");
  });

  it("its definition is not required and starts empty", () => {
    const def = (
      settingFields as unknown as Record<
        string,
        {
          required: boolean;
          defaultValue: unknown;
          getFormComponentProps(def: unknown, value: unknown): unknown;
          getUpdateValue(
            def: unknown,
            values: Record<string, unknown>
          ): unknown;
        }
      >
    ).eventPlaceTermId;
    expect(def.required).toBe(false);
    expect(def.defaultValue).toBe("");
    expect(def.getFormComponentProps(def, undefined)).toEqual({ value: "" });
    expect(def.getFormComponentProps(def, 17)).toEqual({ value: "17" });
    expect(def.getUpdateValue(def, { eventPlaceTermId: "17" })).toBe("17");
    expect(def.getUpdateValue(def, {})).toBe("");
  });
});

describe("Settings validation schema: the Settings screen's combined schema", () => {
  it("joins the fields of all settings: the multilingual ones per language", () => {
    expect(Object.keys(getSettingsValidationSchema().fields).sort()).toEqual(
      [
        "contactEmail",
        "contactInfo",
        ...[
          "suggestionsIntro",
          "suggestionsIntroEvent",
          "suggestionsTandCInfo",
          "suggestionsMetaDesc",
          "quickSearchInfo",
          "defaultMetaDesc",
        ].flatMap((key) => [`${key}_${DEF}`, `${key}_${OTHER}`]),
        "lat",
        "lng",
        "typeOfInstitution",
        "typeOfOrganisation",
        "targetAudience",
        "eventType",
        "accessibility",
        "eventPlaceTermId",
      ].sort()
    );
  });

  it("an empty submit reports every required setting: the default language of the multilingual ones, the map centre and the five mappings", async () => {
    const err: ValidationError = await getSettingsValidationSchema()
      .validate({}, { abortEarly: false })
      .catch((e) => e);
    expect([...new Set(err.inner.map((e) => e.path))].sort()).toEqual(
      [
        "contactEmail",
        "contactInfo",
        ...[
          "suggestionsIntro",
          "suggestionsIntroEvent",
          "suggestionsTandCInfo",
          "suggestionsMetaDesc",
          "quickSearchInfo",
          "defaultMetaDesc",
        ].map((key) => `${key}_${DEF}`),
        "accessibility",
        "eventType",
        "lat",
        "lng",
        "targetAudience",
        "typeOfInstitution",
        "typeOfOrganisation",
      ].sort()
    );
  });

  it("a complete submit is valid", async () => {
    const values = {
      contactEmail: "a@example.org",
      contactInfo: "<p>Contact</p>",
      ...Object.fromEntries(
        [
          "suggestionsIntro",
          "suggestionsIntroEvent",
          "suggestionsTandCInfo",
          "suggestionsMetaDesc",
          "quickSearchInfo",
          "defaultMetaDesc",
        ].map((key) => [`${key}_${DEF}`, "<p>Text</p>"])
      ),
      lat: 52.5,
      lng: 13.4,
      typeOfInstitution: "a",
      typeOfOrganisation: "b",
      targetAudience: "c",
      eventType: "d",
      accessibility: "e",
    };
    await expect(
      getSettingsValidationSchema().validate(values, { abortEarly: false })
    ).resolves.toBeTruthy();
  });
});
