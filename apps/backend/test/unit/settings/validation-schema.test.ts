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
import type { AnyObjectSchema } from "yup";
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
}));
vi.mock("~/components/forms", () => ({
  LocationPicker: () => null,
  MappedTaxonomiesPicker: () => null,
}));

let settingFields: Record<string, { validationSchema: AnyObjectSchema }>;
let getSettingsValidationSchema: () => AnyObjectSchema;

beforeAll(async () => {
  await import("~/config/translations");
  ({ settingFields, getSettingsValidationSchema } = (await import(
    "~/config/settings"
  )) as any);
});

const schemaOf = (key: string) => settingFields[key].validationSchema;

describe("Settings validation schemas: text settings", () => {
  // Each schema validates one field: the value of the setting, optional text. The field names of
  // suggestionsIntroEvent and defaultMetaDesc are "suggestionsIntro" (copied schema, pinned as it is).
  const textFields: Record<string, string> = {
    contactEmail: "contactEmail",
    contactInfo: "contactInfo",
    suggestionsIntro: "suggestionsIntro",
    suggestionsIntroEvent: "suggestionsIntro",
    suggestionsTandCInfo: "suggestionsTandCInfo",
    suggestionsMetaDesc: "suggestionsMetaDesc",
    quickSearchInfo: "quickSearchInfo",
    defaultMetaDesc: "suggestionsIntro",
  };

  for (const [setting, field] of Object.entries(textFields)) {
    it(`${setting}: validates the field "${field}" as optional text`, async () => {
      expect(Object.keys(schemaOf(setting).fields)).toEqual([field]);
      // the e-mail setting is not asserted for text that is no address (known bug KB-10451)
      await expectField(
        schemaOf(setting),
        field,
        {},
        ROWS.optionalString,
        setting === "contactEmail" ? ["space", "zero"] : []
      );
    });
  }
});

describe("Settings validation schemas: map centre", () => {
  const schema = () => schemaOf("centerOfGravity");
  const row = (code: "lat" | "lng"): Row => [
    "type:number",
    "type:number",
    "type:number",
    code,
    "required",
  ];

  it("latitude and longitude are required numbers (the value 0 is not asserted: known bug KB-10412)", async () => {
    expect(Object.keys(schema().fields).sort()).toEqual(["lat", "lng"]);
    await expectField(schema(), "lat", { lng: 13.4 }, row("lat"), ["zero"]);
    await expectField(schema(), "lng", { lat: 52.5 }, row("lng"), ["zero"]);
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
      message: {
        key: "validation.mixed.notType",
        values: { path: "lat", type: "number" },
      },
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
    const err: any = await schemaOf("taxMapping")
      .validate({}, { abortEarly: false })
      .catch((e) => e);
    expect(
      [...new Set<string>(err.inner.map((e: any) => e.path))].sort()
    ).toEqual([...keys].sort());
  });
});

describe("Settings validation schema: the Settings screen's combined schema", () => {
  it("joins the fields of all settings; the two copies of 'suggestionsIntro' become one field", () => {
    expect(Object.keys(getSettingsValidationSchema().fields).sort()).toEqual(
      [
        "contactEmail",
        "contactInfo",
        "suggestionsIntro",
        "suggestionsTandCInfo",
        "suggestionsMetaDesc",
        "quickSearchInfo",
        "lat",
        "lng",
        "typeOfInstitution",
        "typeOfOrganisation",
        "targetAudience",
        "eventType",
        "accessibility",
      ].sort()
    );
  });

  it("an empty submit reports the map centre and the five mappings", async () => {
    const err: any = await getSettingsValidationSchema()
      .validate({}, { abortEarly: false })
      .catch((e) => e);
    expect(
      [...new Set<string>(err.inner.map((e: any) => e.path))].sort()
    ).toEqual(
      [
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
