/**
 * WP6 unit: multilingual JSON <-> react-hook-form data (utils/formDataHelper.ts).
 * The tests pin how the module forms map translated fields (moduleConfig `multiLangFields`).
 * Imports the leaf file directly (the ~/utils barrel pulls ~/config and the UI stack).
 */
import { describe, expect, it } from "vitest";
import {
  multiLangImageMetaRHFormDataToJson,
  multiLangJsonToRHFormData,
  multiLangRHFormDataToJson,
  multiLangTranslationsJsonRHFormData,
} from "~/utils/formDataHelper";

const multiLangFields = ["title", "slug", "description", "metaDesc"];
const langs = ["de", "en"];

describe("multiLangJsonToRHFormData", () => {
  it("flattens { title: { de, en } } into title_de / title_en, drops the JSON keys and keeps other fields", () => {
    const out = multiLangJsonToRHFormData(
      {
        title: { de: "Jazz", en: "Jazz EN" },
        slug: { de: "jazz", en: "jazz-en" },
        ownerId: 2,
        status: 4,
      },
      multiLangFields,
      langs
    );
    expect(out).toEqual({
      title_de: "Jazz",
      title_en: "Jazz EN",
      slug_de: "jazz",
      slug_en: "jazz-en",
      ownerId: 2,
      status: 4,
    });
  });

  it("skips empty and missing translations", () => {
    const out = multiLangJsonToRHFormData(
      { title: { de: "Jazz", en: "" }, description: null },
      multiLangFields,
      langs
    );
    expect(out).toEqual({ title_de: "Jazz" });
  });
});

describe("multiLangRHFormDataToJson", () => {
  it("builds { field: { lang } } objects, removes every <field>_<lang> key and keeps other fields", () => {
    const out = multiLangRHFormDataToJson(
      {
        title_de: "Jazz",
        title_en: "Jazz EN",
        slug_de: "jazz",
        description_de: "<p>x</p>",
        metaDesc_de: "",
        status: 1,
        address: "",
      },
      multiLangFields,
      langs
    );
    expect(out).toEqual({
      title: { de: "Jazz", en: "Jazz EN" },
      slug: { de: "jazz" },
      description: { de: "<p>x</p>" },
      metaDesc: { de: "" },
      status: 1,
      address: "",
    });
  });

  it("round-trips with multiLangJsonToRHFormData for filled translations", () => {
    const json = {
      title: { de: "Titel", en: "Title" },
      slug: { de: "titel", en: "title" },
      description: { de: "<p>d</p>", en: "<p>e</p>" },
      metaDesc: { de: "m", en: "n" },
    };
    expect(
      multiLangRHFormDataToJson(
        multiLangJsonToRHFormData(json, multiLangFields, langs),
        multiLangFields,
        langs
      )
    ).toEqual(json);
  });
});

describe("multiLangImageMetaRHFormDataToJson", () => {
  it('maps heroImage_<field>_<lang> to <field>_<lang> for every field and language, "" when missing', () => {
    const out = multiLangImageMetaRHFormDataToJson(
      {
        heroImage_alt_de: "Bühne",
        heroImage_credits_en: "Photo: X",
        heroImage: 5,
        title_de: "ignored",
      },
      "heroImage",
      ["alt", "credits"],
      langs
    );
    expect(out).toEqual({
      alt_de: "Bühne",
      alt_en: "",
      credits_de: "",
      credits_en: "Photo: X",
    });
  });
});

describe("multiLangTranslationsJsonRHFormData", () => {
  it("maps { alt: { de } } to prefixed form keys and keeps empty strings that are present", () => {
    const out = multiLangTranslationsJsonRHFormData(
      { id: 5, alt: { de: "Bühne", en: "" }, credits: { de: "Foto: X" } },
      ["alt", "credits"],
      langs,
      "heroImage"
    );
    expect(out).toEqual({
      heroImage_alt_de: "Bühne",
      heroImage_alt_en: "",
      heroImage_credits_de: "Foto: X",
    });
  });

  it("uses unprefixed keys without a prefix and returns {} for no data", () => {
    expect(
      multiLangTranslationsJsonRHFormData(
        { alt: { en: "Stage" } },
        ["alt", "credits"],
        langs
      )
    ).toEqual({ alt_en: "Stage" });
    expect(
      multiLangTranslationsJsonRHFormData(null, ["alt"], langs, "heroImage")
    ).toEqual({});
  });
});
