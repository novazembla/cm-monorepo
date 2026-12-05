/**
 * Taxonomies form validation (modules/Taxonomies/forms/ValidationSchemas.ts): the taxonomy schema and
 * the term schema with its conditional icon key and colours (`when` on `hasIcons` and `hasColor`).
 *
 * Every field is probed with "", null, " ", 0 and "untouched" (never set); see
 * test/support/schema-matrix.ts for the expected messages. The schema imports the `~/config` barrel
 * (UI stack); it is replaced by the leaf modules with the languages and the yup rules.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { AnyObjectSchema, ValidationError } from "yup";
import {
  ROWS,
  expectField,
  outcomeAt,
  expectedOutcome,
  type Row,
} from "../../support/schema-matrix";

vi.mock("~/config", async () => ({
  ...(await vi.importActual<Record<string, unknown>>(
    "~/config/internationalization"
  )),
  ...(await vi.importActual<Record<string, unknown>>("~/config/validation")),
}));

let Taxonomy: AnyObjectSchema;
let Term: AnyObjectSchema;
const languages = ["de", "en"];

beforeAll(async () => {
  await import("~/config/translations");
  ({ ModuleTaxonomySchema: Taxonomy, ModuleTermSchema: Term } = await import(
    "~/modules/Taxonomies/forms/ValidationSchemas"
  ));
});

const names = () => ({
  name_de: "Name",
  name_en: "Name",
  slug_de: "name",
  slug_en: "name",
});

describe("Taxonomies validation schema: taxonomy", () => {
  it("has exactly these fields", () => {
    expect(Object.keys(Taxonomy.fields).sort()).toEqual(
      [
        "hasIcons",
        "hasReducedVisibility",
        "hasColor",
        "collectPrimaryTerm",
        "isRequired",
        ...languages.flatMap((l) => [`name_${l}`, `slug_${l}`]),
      ].sort()
    );
  });

  for (const lang of languages) {
    it(`name_${lang} and slug_${lang}: required; the slug only a-z, digits and '-'`, async () => {
      await expectField(Taxonomy, `name_${lang}`, names(), ROWS.requiredString);
      await expectField(Taxonomy, `slug_${lang}`, names(), ROWS.requiredSlug);
    });
  }

  it("the five switches are optional booleans", async () => {
    for (const path of [
      "hasIcons",
      "hasReducedVisibility",
      "hasColor",
      "collectPrimaryTerm",
      "isRequired",
    ])
      await expectField(Taxonomy, path, names(), ROWS.optionalBoolean);
  });

  it("slugs: upper case letters are lower-cased before the check, spaces and underscores are refused", async () => {
    expect(
      await outcomeAt(Taxonomy, "slug_en", {
        ...names(),
        slug_en: "Event-Type-2",
      })
    ).toBe("valid");
    for (const slug of ["event type", "event_type", "event/type"])
      expect(
        await outcomeAt(Taxonomy, "slug_en", { ...names(), slug_en: slug }),
        slug
      ).toEqual(expectedOutcome("slug", "slug_en"));
  });

  it("an empty form reports the names and slugs of both languages", async () => {
    const err: ValidationError = await Taxonomy.validate(
      {},
      { abortEarly: false }
    ).catch((e) => e);
    expect([...new Set(err.inner.map((e) => e.path))].sort()).toEqual([
      "name_de",
      "name_en",
      "slug_de",
      "slug_en",
    ]);
  });
});

describe("Taxonomies validation schema: term", () => {
  const off = () => ({ ...names(), hasIcons: false, hasColor: false });
  const on = () => ({
    ...names(),
    hasIcons: true,
    hasColor: true,
    iconKey: "icon",
    color: "#a8f",
    colorDark: "#000000",
  });

  /** colour rules when `hasColor` is true: required (`color`) / optional (`colorDark`) hex colour */
  const hexRequired: Row = [
    "required",
    "type:string",
    "hex",
    "hex",
    "required",
  ];
  const hexOptional: Row = ["ok", "type:string", "hex", "hex", "ok"];

  it("has exactly these fields", () => {
    expect(Object.keys(Term.fields).sort()).toEqual(
      [
        "hasIcons",
        "hasColor",
        "iconKey",
        "berlinDeKey",
        "color",
        "colorDark",
        ...languages.flatMap((l) => [`name_${l}`, `slug_${l}`]),
      ].sort()
    );
  });

  for (const lang of languages) {
    it(`name_${lang} and slug_${lang}: same rules as in the taxonomy`, async () => {
      await expectField(Term, `name_${lang}`, off(), ROWS.requiredString);
      await expectField(Term, `slug_${lang}`, off(), ROWS.requiredSlug);
    });
  }

  it("hasIcons, hasColor: optional booleans; berlinDeKey: anything, null included", async () => {
    await expectField(Term, "hasIcons", off(), ROWS.optionalBoolean);
    await expectField(Term, "hasColor", off(), ROWS.optionalBoolean);
    await expectField(Term, "berlinDeKey", off(), ROWS.anything);
  });

  it("hasIcons true: the icon key is a required string", async () => {
    await expectField(Term, "iconKey", on(), ROWS.requiredString);
  });

  it("hasIcons false, or never set: the icon key is free, null included", async () => {
    await expectField(Term, "iconKey", off(), ROWS.anything);
    const untouched = { ...off(), hasIcons: undefined };
    await expectField(Term, "iconKey", untouched, ROWS.anything);
  });

  it("hasColor true: color is a required hex colour (#rgb or #rrggbb), colorDark an optional one", async () => {
    await expectField(Term, "color", on(), hexRequired);
    await expectField(Term, "colorDark", on(), hexOptional);
    for (const value of ["#a8f", "#f9ad9f", "#A8F", "#F9AD9F"]) {
      expect(
        await outcomeAt(Term, "color", { ...on(), color: value }),
        value
      ).toBe("valid");
      expect(
        await outcomeAt(Term, "colorDark", { ...on(), colorDark: value }),
        value
      ).toBe("valid");
    }
    for (const value of ["a8f", "#a8", "#a8ff", "#f9ad9", "#ggg", "red"]) {
      expect(
        await outcomeAt(Term, "color", { ...on(), color: value }),
        value
      ).toEqual(expectedOutcome("hex", "color"));
      expect(
        await outcomeAt(Term, "colorDark", { ...on(), colorDark: value }),
        value
      ).toEqual(expectedOutcome("hex", "colorDark"));
    }
  });

  it("hasColor false, or never set: both colours are free, null included", async () => {
    await expectField(Term, "color", off(), ROWS.anything);
    await expectField(Term, "colorDark", off(), ROWS.anything);
    const untouched = { ...off(), hasColor: undefined };
    await expectField(Term, "color", untouched, ROWS.anything);
    await expectField(Term, "colorDark", untouched, ROWS.anything);
  });

  it("a complete term is valid with and without icon and colour", async () => {
    await expect(
      Term.validate(off(), { abortEarly: false })
    ).resolves.toBeTruthy();
    await expect(
      Term.validate(on(), { abortEarly: false })
    ).resolves.toBeTruthy();
    const err: ValidationError = await Term.validate(
      { ...names(), hasIcons: true, hasColor: true },
      { abortEarly: false }
    ).catch((e) => e);
    expect([...new Set(err.inner.map((e) => e.path))].sort()).toEqual([
      "color",
      "iconKey",
    ]);
  });
});
