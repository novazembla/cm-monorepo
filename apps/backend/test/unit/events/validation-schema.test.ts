/**
 * Events form validation (modules/Events/forms/ModuleEventValidationSchema.ts): the create and
 * update schemas of the event form and the schemas of the data export and the import screens.
 *
 * Every field is probed with "", null, " ", 0 and "untouched" (never set); the expected result is the
 * validation message exactly as the app shows it (`{ key, values }` from `config/translations.ts ›
 * setLocale`, or a plain translation key) at the field's path. The rows are listed in
 * test/support/schema-matrix.ts. The schema imports the `~/config` barrel (UI stack, Leaflet needs
 * `window`); it is replaced by the leaf modules with the languages and the yup rules.
 *
 * Not covered: the rules the Create and Update screens add inline (`locationId`/`ticketFee` handling in
 * modules/Events/forms/ModuleForm.tsx) – they are not exported.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { JSDOM } from "jsdom";
import type { AnyObjectSchema, ValidationError } from "yup";
import {
  ROWS,
  expectField,
  outcomeAt,
  expectedOutcome,
  matrixAt,
  type Row,
} from "../../support/schema-matrix";

vi.mock("~/config", async () => ({
  ...(await vi.importActual<Record<string, unknown>>(
    "~/config/internationalization"
  )),
  ...(await vi.importActual<Record<string, unknown>>("~/config/validation")),
}));

let Create: AnyObjectSchema;
let Update: AnyObjectSchema;
let ExportCreate: AnyObjectSchema;
let ImportCreate: AnyObjectSchema;
let ImportUpdate: AnyObjectSchema;
// the event form shows the German fields only
const formLanguage = "de";
const otherLanguage = "en";

beforeAll(async () => {
  (globalThis as unknown as { DOMParser?: unknown }).DOMParser ??= new JSDOM(
    ""
  ).window.DOMParser;
  await import("~/config/translations");
  ({
    ModuleEventCreateSchema: Create,
    ModuleEventUpdateSchema: Update,
    ModuleDataExportCreateSchema: ExportCreate,
    ModuleImportCreateSchema: ImportCreate,
    ModuleImportUpdateSchema: ImportUpdate,
  } = await import("~/modules/Events/forms/ModuleEventValidationSchema"));
});

const base = {
  title_de: "Titel",
  slug_de: "titel",
  description_de: "<p>Text</p>",
};

const CREATE_ROWS: Record<string, Row> = {
  title_de: ROWS.requiredString,
  slug_de: ROWS.requiredSlug,
  description_de: ROWS.requiredHtml,
  ownerId: ROWS.optionalNumber,
  isImported: ROWS.optionalBoolean,
  locationId: ROWS.anything,
  status: ROWS.optionalNumber,
  isFree: ROWS.optionalBoolean,
  ticketFee: ROWS.optionalString,
  address: ROWS.optionalString,
  organiser: ROWS.optionalString,
  // the place fields without an own place (hasOwnPlace not set): free text and coordinates that may stay empty
  hasOwnPlace: ROWS.optionalBoolean,
  street1: ROWS.optionalString,
  houseNumber: ROWS.optionalString,
  postCode: ROWS.optionalString,
  city: ROWS.optionalString,
  street2: ROWS.optionalString,
  co: ROWS.optionalString,
  lat: ROWS.anything,
  lng: ROWS.anything,
  directions: ROWS.optionalString,
  facebook: ROWS.url,
  instagram: ROWS.url,
  website: ROWS.url,
};

describe("Events validation schema: create", () => {
  it("has exactly these fields", () => {
    // `dates` is the list of date rows: its rule is tested below
    expect(Object.keys(Create.fields).sort()).toEqual(
      [...Object.keys(CREATE_ROWS), "dates"].sort()
    );
  });

  for (const [path, row] of Object.entries(CREATE_ROWS)) {
    it(`${path}: "", null, " ", 0 and untouched`, async () => {
      await expectField(Create, path, base, row);
    });
  }

  it("a complete event is valid and the whole form reports every required field at once", async () => {
    await expect(
      Create.validate(
        { ...base, website: "https://example.org" },
        { abortEarly: false }
      )
    ).resolves.toBeTruthy();
    const err: ValidationError = await Create.validate(
      {},
      { abortEarly: false }
    ).catch((e) => e);
    expect([...new Set(err.inner.map((e) => e.path))].sort()).toEqual([
      "description_de",
      "slug_de",
      "title_de",
    ]);
  });

  it("a description with only an empty paragraph is refused (no text)", async () => {
    expect(
      await outcomeAt(Create, "description_de", {
        ...base,
        description_de: "<p></p>",
      })
    ).toEqual(expectedOutcome("requiredKey", "description_de"));
  });

  it("the description may hold 2000 characters of text but not 2001", async () => {
    expect(
      await outcomeAt(Create, "description_de", {
        ...base,
        description_de: `<p>${"x".repeat(2000)}</p>`,
      })
    ).toBe("valid");
    expect(
      await outcomeAt(Create, "description_de", {
        ...base,
        description_de: `<p>${"x".repeat(2001)}</p>`,
      })
    ).toEqual({
      path: "description_de",
      message: {
        key: "validation.string.max",
        values: { path: "description_de", max: 2000 },
      },
    });
  });
});

describe("Events validation schema: update", () => {
  const heroOn = { ...base, heroImage: 7 };
  const heroOff = { ...base, heroImage: 0 };

  it("has the create fields plus the alt text and the credits of the hero image per language, and the gallery", () => {
    expect(Object.keys(Update.fields).sort()).toEqual(
      [
        ...Object.keys(CREATE_ROWS),
        "dates",
        "heroImage_alt_de",
        "heroImage_alt_en",
        "heroImage_credits_de",
        "heroImage_credits_en",
        "images",
      ].sort()
    );
  });

  for (const [path, row] of Object.entries(CREATE_ROWS)) {
    if (path === "ownerId") continue; // required in update, see below
    it(`${path}: same rules as in create`, async () => {
      await expectField(Update, path, heroOff, row);
    });
  }

  it("ownerId: a number is required in update (the owner select), 0 counts as a number", async () => {
    const required = { path: "ownerId", message: "validation.owner.required" };
    expect(await matrixAt(Update, "ownerId", heroOff)).toEqual({
      empty: required,
      null: required,
      space: required,
      zero: "valid",
      untouched: required,
    });
  });

  it("a null in an optional text field says which type the field must have (null is not a string)", async () => {
    expect(
      await outcomeAt(Update, "website", { ...heroOff, website: null })
    ).toEqual(expectedOutcome("type:string", "website"));
  });

  for (const kind of ["alt", "credits"]) {
    it(`hero image ${kind} text of the language the form shows (de): required when a hero image is set (when branch), free otherwise`, async () => {
      const path = `heroImage_${kind}_${formLanguage}`;
      await expectField(Update, path, heroOn, ROWS.requiredString);
      await expectField(Update, path, heroOff, ROWS.optionalString);
      await expectField(Update, path, { ...base }, ROWS.optionalString); // no heroImage at all
      await expectField(
        Update,
        path,
        { ...base, heroImage: null },
        ROWS.optionalString
      );
      await expectField(
        Update,
        path,
        { ...base, heroImage: -3 },
        ROWS.optionalString
      );
    });

    it(`hero image ${kind} text of the other language: never required`, async () => {
      const path = `heroImage_${kind}_${otherLanguage}`;
      await expectField(Update, path, heroOn, ROWS.optionalString);
      await expectField(Update, path, heroOff, ROWS.optionalString);
    });
  }
});

describe("Events validation schema: data export and import", () => {
  it("the export title is required", async () => {
    await expectField(ExportCreate, "title", {}, ROWS.requiredString);
  });

  it("the import title is required", async () => {
    await expectField(ImportCreate, "title", {}, ROWS.requiredString);
  });

  it("the import update adds a required numeric status", async () => {
    await expectField(
      ImportUpdate,
      "title",
      { status: 1 },
      ROWS.requiredString
    );
    await expectField(ImportUpdate, "status", { title: "x" }, [
      "type:number",
      "type:number",
      "type:number",
      "ok",
      "required",
    ]);
  });
});

describe("Events validation schema: the date rows", () => {
  const rowOf = (begin: Date | undefined, end: Date | undefined) => ({
    ...base,
    dates: [
      {
        begin: new Date("2030-05-01T08:00:00Z"),
        end: new Date("2030-05-01T16:00:00Z"),
      },
      { begin, end },
    ],
  });
  const END_BEFORE_BEGIN = {
    path: "dates[1].end",
    message: "validation.dates.endBeforeBegin",
  };
  const atEnd = (schema: AnyObjectSchema, values: Record<string, unknown>) =>
    outcomeAt(schema, "dates[1].end", values);

  for (const [name, getSchema] of [
    ["create", () => Create],
    ["update", () => Update],
  ] as const) {
    it(`${name}: an end before the begin is refused at the End of that row (D13)`, async () => {
      expect(
        await atEnd(
          getSchema(),
          rowOf(
            new Date("2030-05-02T18:00:00Z"),
            new Date("2030-05-02T16:00:00Z")
          )
        )
      ).toEqual(END_BEFORE_BEGIN);
    });

    it(`${name}: an end after the begin, and an end equal to the begin, are accepted`, async () => {
      const begin = new Date("2030-05-02T10:00:00Z");
      expect(
        await atEnd(getSchema(), rowOf(begin, new Date("2030-05-02T16:00:00Z")))
      ).toBe("valid");
      expect(await atEnd(getSchema(), rowOf(begin, new Date(begin)))).toBe(
        "valid"
      );
    });

    it(`${name}: the End time decides, whatever day the stored end carries`, async () => {
      // 15:00 and an end of 14:00 on the next day: the form shows 14:00, which is before the begin
      expect(
        await atEnd(
          getSchema(),
          rowOf(
            new Date("2027-02-06T14:00:00Z"),
            new Date("2027-02-07T13:00:00Z")
          )
        )
      ).toEqual(END_BEFORE_BEGIN);
      // 22:00 to 01:30 is the next night, whether stored on the row's day or the next
      for (const end of ["2030-05-02T23:30:00Z", "2030-05-01T23:30:00Z"])
        expect(
          await atEnd(
            getSchema(),
            rowOf(new Date("2030-05-02T20:00:00Z"), new Date(end))
          )
        ).toBe("valid");
      // 05:59 is still the night, 06:00 is not
      expect(
        await atEnd(
          getSchema(),
          rowOf(
            new Date("2030-05-02T20:00:00Z"),
            new Date("2030-05-03T04:00:00Z")
          )
        )
      ).toEqual(END_BEFORE_BEGIN);
    });

    it(`${name}: a row without a usable begin or end is left to the other rules`, async () => {
      expect(
        await atEnd(
          getSchema(),
          rowOf(undefined, new Date("2030-05-02T16:00:00Z"))
        )
      ).toBe("valid");
      expect(
        await atEnd(
          getSchema(),
          rowOf(new Date("2030-05-02T10:00:00Z"), undefined)
        )
      ).toBe("valid");
    });
  }

  it("an event without date rows is valid (the form may be saved without dates)", async () => {
    await expect(Create.validate(base)).resolves.toBeTruthy();
  });
});

describe("Events validation schema: the place", () => {
  const REQUIRED_TEXT = (path: string) => ({
    path,
    message: { key: "validation.mixed.required", values: { path } },
  });
  const own = { ...base, hasOwnPlace: true };
  const filled = {
    street1: "Hauptstrasse",
    houseNumber: "12a",
    postCode: "10115",
    city: "Berlin",
    lat: 52.52,
    lng: 13.4,
  };

  it("an own place needs street, house number, post code, city and a point", async () => {
    const err: ValidationError = await Create.validate(own, {
      abortEarly: false,
    }).catch((e) => e);
    expect([...new Set(err.inner.map((e) => e.path))].sort()).toEqual(
      ["city", "houseNumber", "lat", "lng", "postCode", "street1"].sort()
    );
  });

  it("an own place with every required field is valid; street (2) and c/o stay optional", async () => {
    await expect(
      Create.validate({ ...own, ...filled }, { abortEarly: false })
    ).resolves.toBeTruthy();
  });

  for (const path of ["street1", "houseNumber", "postCode", "city"]) {
    it(`${path} is required while the own place is on, and blank text does not count`, async () => {
      for (const value of [undefined, "", "   "])
        expect(
          await outcomeAt(Create, path, { ...own, ...filled, [path]: value })
        ).toEqual(REQUIRED_TEXT(path));
      expect(
        await outcomeAt(Create, path, { ...own, ...filled, [path]: " x " })
      ).toBe("valid");
    });

    it(`${path} may stay empty while the own place is off`, async () => {
      for (const value of [undefined, "", "   "])
        expect(await outcomeAt(Create, path, { ...base, [path]: value })).toBe(
          "valid"
        );
    });
  }

  it("the point is required while the own place is on, 0 counts as a coordinate", async () => {
    for (const path of ["lat", "lng"])
      for (const value of [undefined, "", null, Number.NaN])
        expect(
          await outcomeAt(Create, path, { ...own, ...filled, [path]: value })
        ).toEqual(REQUIRED_TEXT(path));
    expect(await outcomeAt(Create, "lat", { ...own, ...filled, lat: 0 })).toBe(
      "valid"
    );
    expect(await outcomeAt(Create, "lng", { ...own, ...filled, lng: 0 })).toBe(
      "valid"
    );
  });

  it("the range of the point holds whether the own place is on or off", async () => {
    for (const hasOwnPlace of [true, false]) {
      const form = { ...base, ...filled, hasOwnPlace };
      expect(await outcomeAt(Create, "lat", { ...form, lat: 90.5 })).toEqual({
        path: "lat",
        message: "validation.number.nolatitude",
      });
      expect(await outcomeAt(Create, "lng", { ...form, lng: -180.5 })).toEqual({
        path: "lng",
        message: "validation.number.nolongitude",
      });
      expect(await outcomeAt(Create, "lat", { ...form, lat: 90 })).toBe(
        "valid"
      );
    }
  });

  it("an empty point is valid while the own place is off; text that is no number is not", async () => {
    for (const value of [undefined, "", null, Number.NaN])
      expect(await outcomeAt(Create, "lat", { ...base, lat: value })).toBe(
        "valid"
      );
    expect(await outcomeAt(Create, "lat", { ...base, lat: "abc" })).toEqual({
      path: "lat",
      message: "validation.number.notANumber",
    });
  });

  it("the directions may show 2000 characters but not 2001", async () => {
    expect(
      await outcomeAt(Create, "directions", {
        ...base,
        directions: "x".repeat(2000),
      })
    ).toBe("valid");
    expect(
      await outcomeAt(Create, "directions", {
        ...base,
        directions: "x".repeat(2001),
      })
    ).toEqual({
      path: "directions",
      message: {
        key: "validation.string.max",
        values: { path: "directions", max: 2000 },
      },
    });
  });

  it("the directions limit counts the visible text, not the tags", async () => {
    const tags = (n: number) =>
      `<p><strong>${"x".repeat(n - 10)}</strong><br><em>${"y".repeat(10)}</em></p>`;
    expect(
      await outcomeAt(Create, "directions", { ...base, directions: tags(2000) })
    ).toBe("valid");
    expect(
      await outcomeAt(Create, "directions", { ...base, directions: tags(2001) })
    ).toEqual({
      path: "directions",
      message: {
        key: "validation.string.max",
        values: { path: "directions", max: 2000 },
      },
    });
  });

  it("the update schema has the same place rules", async () => {
    expect(
      await outcomeAt(Update, "street1", { ...base, hasOwnPlace: true })
    ).toEqual(REQUIRED_TEXT("street1"));
    expect(await outcomeAt(Update, "street1", { ...base })).toBe("valid");
  });
});

describe("Events validation schema: the import file", () => {
  it("the import update requires the uploaded file, with its own message", async () => {
    const REQUIRED = { path: "file", message: "validation.file.required" };
    const base = { title: "x", status: 1 };
    expect(await outcomeAt(ImportUpdate, "file", { ...base })).toEqual(
      REQUIRED
    );
    expect(
      await outcomeAt(ImportUpdate, "file", { ...base, file: null })
    ).toEqual(REQUIRED);
    expect(
      await outcomeAt(ImportUpdate, "file", { ...base, file: "" })
    ).toEqual(REQUIRED);
    expect(await outcomeAt(ImportUpdate, "file", { ...base, file: 32 })).toBe(
      "valid"
    );
  });

  it("the import create asks for no file (the file is uploaded after the draft is saved)", async () => {
    await expect(ImportCreate.validate({ title: "x" })).resolves.toBeTruthy();
  });
});
