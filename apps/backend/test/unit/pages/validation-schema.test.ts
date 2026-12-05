/**
 * Pages form validation (modules/Pages/forms/ValidationSchemas.ts): the create and update schemas.
 * The multilingual fields are flattened to `title_de`, `slug_en`, ... ; the content is required only in
 * the default language, the hero image texts only when a hero image is set (`when`).
 *
 * Every field is probed with "", null, " ", 0 and "untouched" (never set); see
 * test/support/schema-matrix.ts for the expected messages. The schema imports the `~/config` barrel
 * (UI stack); it is replaced by the leaf modules with the languages and the yup rules.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { JSDOM } from "jsdom";
import type { AnyObjectSchema, ValidationError } from "yup";
import {
  ROWS,
  expectField,
  outcomeAt,
  expectedOutcome,
} from "../../support/schema-matrix";

vi.mock("~/config", async () => ({
  ...(await vi.importActual<Record<string, unknown>>(
    "~/config/internationalization"
  )),
  ...(await vi.importActual<Record<string, unknown>>("~/config/validation")),
}));

let Create: AnyObjectSchema;
let Update: AnyObjectSchema;
let defaultLanguage: string;
let otherLanguage: string;
const languages = ["de", "en"];

beforeAll(async () => {
  (globalThis as unknown as { DOMParser?: unknown }).DOMParser ??= new JSDOM(
    ""
  ).window.DOMParser;
  await import("~/config/translations");
  ({ defaultLanguage } = await import("~/config/internationalization"));
  otherLanguage = defaultLanguage === "de" ? "en" : "de";
  ({ ModulePageCreateSchema: Create, ModulePageUpdateSchema: Update } =
    await import("~/modules/Pages/forms/ValidationSchemas"));
});

const base = () => ({
  title_de: "Titel",
  title_en: "Title",
  slug_de: "titel",
  slug_en: "title",
  intro_de: "<p>Anriss</p>",
  intro_en: "<p>Intro</p>",
  content_de: "<p>Inhalt</p>",
  content_en: "<p>Content</p>",
});

describe("Pages validation schema: create", () => {
  it("has exactly these fields", () => {
    expect(Object.keys(Create.fields).sort()).toEqual(
      [
        "ownerId",
        "status",
        ...languages.flatMap((l) => [
          `title_${l}`,
          `slug_${l}`,
          `intro_${l}`,
          `content_${l}`,
        ]),
      ].sort()
    );
  });

  for (const lang of languages) {
    it(`title_${lang} and slug_${lang}: required; the slug only a-z, digits and '-'`, async () => {
      await expectField(Create, `title_${lang}`, base(), ROWS.requiredString);
      await expectField(Create, `slug_${lang}`, base(), ROWS.requiredSlug);
    });
  }

  it("intro of the default language is required (visible text), the other language's intro is optional", async () => {
    await expectField(
      Create,
      `intro_${defaultLanguage}`,
      base(),
      ROWS.requiredHtml
    );
    await expectField(
      Create,
      `intro_${otherLanguage}`,
      base(),
      ROWS.optionalString
    );
  });

  it("content of the default language is required (visible text), the other language's content is optional", async () => {
    await expectField(
      Create,
      `content_${defaultLanguage}`,
      base(),
      ROWS.requiredHtml
    );
    await expectField(
      Create,
      `content_${otherLanguage}`,
      base(),
      ROWS.optionalString
    );
  });

  it("owner and status are optional numbers", async () => {
    await expectField(Create, "ownerId", base(), ROWS.optionalNumber);
    await expectField(Create, "status", base(), ROWS.optionalNumber);
  });

  it("slugs: upper case letters are lower-cased before the check, spaces, slashes and underscores are refused", async () => {
    expect(
      await outcomeAt(Create, "slug_de", { ...base(), slug_de: "Mein-Slug-2" })
    ).toBe("valid");
    for (const slug of ["mein slug", "mein/slug", "mein_slug", "mein-slüg"])
      expect(
        await outcomeAt(Create, "slug_de", { ...base(), slug_de: slug }),
        slug
      ).toEqual(expectedOutcome("slug", "slug_de"));
  });

  it("a complete page is valid; an empty form reports the required fields of both languages", async () => {
    await expect(
      Create.validate(base(), { abortEarly: false })
    ).resolves.toBeTruthy();
    const err: ValidationError = await Create.validate(
      {},
      { abortEarly: false }
    ).catch((e) => e);
    expect([...new Set(err.inner.map((e) => e.path))].sort()).toEqual(
      [
        "slug_de",
        "slug_en",
        "title_de",
        "title_en",
        `intro_${defaultLanguage}`,
        `content_${defaultLanguage}`,
      ].sort()
    );
  });
});

describe("Pages validation schema: update", () => {
  const heroOn = () => ({ ...base(), heroImage: 7 });
  const heroOff = () => ({ ...base(), heroImage: 0 });

  it("has the create fields plus the alt text and the credits of the hero image per language", () => {
    expect(Object.keys(Update.fields).sort()).toEqual(
      [
        ...Object.keys(Create.fields),
        ...languages.flatMap((l) => [
          `heroImage_alt_${l}`,
          `heroImage_credits_${l}`,
        ]),
      ].sort()
    );
  });

  it("keeps the create rules for the title, slug and content", async () => {
    await expectField(Update, "title_de", heroOff(), ROWS.requiredString);
    await expectField(Update, "slug_en", heroOff(), ROWS.requiredSlug);
    await expectField(
      Update,
      `content_${defaultLanguage}`,
      heroOff(),
      ROWS.requiredHtml
    );
  });

  for (const kind of ["alt", "credits"]) {
    it(`hero image ${kind} text of the default language: required when a hero image is set (when branch), free otherwise`, async () => {
      const path = `heroImage_${kind}_${defaultLanguage}`;
      await expectField(Update, path, heroOn(), ROWS.requiredString);
      await expectField(Update, path, heroOff(), ROWS.optionalString);
      await expectField(Update, path, base(), ROWS.optionalString); // no heroImage at all
      await expectField(
        Update,
        path,
        { ...base(), heroImage: null },
        ROWS.optionalString
      );
      await expectField(
        Update,
        path,
        { ...base(), heroImage: -3 },
        ROWS.optionalString
      );
    });

    it(`hero image ${kind} text of the other language: never required`, async () => {
      const path = `heroImage_${kind}_${otherLanguage}`;
      await expectField(Update, path, heroOn(), ROWS.optionalString);
      await expectField(Update, path, heroOff(), ROWS.optionalString);
    });
  }
});
