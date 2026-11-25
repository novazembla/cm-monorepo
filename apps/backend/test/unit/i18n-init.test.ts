/**
 * The app's real i18next init (`src/i18n.ts`, not the browser rig's own init): what `t` gives for an unknown key
 * with a default and interpolation, for a missing interpolation value, for a `null` resource value, for the
 * `editor.count.characters` plural pair in both languages, and what a language outside the active ones does.
 *
 * Targets:
 * - apps/backend/src/i18n.ts (init options: resources, missingInterpolationHandler, fallbackLng, supportedLngs)
 *
 * AD-I6 pins that `supportedLngs` refuses a language outside the active ones (before, the dead `whitelist` option
 * accepted any language; the upgrade changed that on purpose, under an owner decision).
 * - apps/backend/src/config/internationalization.ts (resources, activeLanguages)
 */
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import i18n from "~/i18n";

beforeAll(async () => {
  // the module starts its init without awaiting it
  await new Promise<void>((done) => {
    if (i18n.isInitialized) done();
    else i18n.on("initialized", () => done());
  });
});

afterEach(async () => {
  await i18n.changeLanguage("en");
});

describe("the real i18n init (AD-I)", () => {
  it("an unknown key gives its default with the interpolation values filled in, unescaped (AD-I1)", async () => {
    await i18n.changeLanguage("en");

    expect(
      i18n.t(
        "unit.test.unknown.key",
        "Hello {{name}}, you have {{count}} <b>items</b> & more",
        { name: "Ada", count: 3 }
      )
    ).toBe("Hello Ada, you have 3 <b>items</b> & more");
  });

  it("the same unknown key gives the same default in German (AD-I1)", async () => {
    await i18n.changeLanguage("de");

    expect(
      i18n.t("unit.test.unknown.key", "Hello {{name}}", { name: "Ada" })
    ).toBe("Hello Ada");
  });

  it("a missing interpolation value leaves an empty string in its place (AD-I2)", async () => {
    await i18n.changeLanguage("en");

    expect(i18n.t("unit.test.unknown.key", "Hello {{name}}!")).toBe("Hello !");
    expect(
      i18n.t("unit.test.unknown.key", "{{first}} and {{second}}", {
        first: "one",
      })
    ).toBe("one and ");
  });

  it("a key whose resource value is null gives the default string, not null (AD-I3)", async () => {
    i18n.addResourceBundle(
      "en",
      "translation",
      { unitTestNull: { value: null } },
      true,
      true
    );
    await i18n.changeLanguage("en");

    expect(i18n.t("unitTestNull.value", "the default")).toBe("the default");
  });

  it("a key that is in neither language and has no default is returned as the key, never null (AD-I3)", async () => {
    await i18n.changeLanguage("en");

    expect(i18n.t("unit.test.missing.and.without.default")).toBe(
      "unit.test.missing.and.without.default"
    );
  });

  for (const lng of ["en", "de"]) {
    it(`editor.count.characters (${lng}): one uses the characters_one string and any other count the characters_other string (AD-I4)`, async () => {
      await i18n.changeLanguage(lng);
      const one = String(
        i18n.getResource(lng, "translation", "editor.count.characters_one")
      );
      const other = String(
        i18n.getResource(lng, "translation", "editor.count.characters_other")
      );
      const fill = (text: string, count: number) =>
        text
          .replace("{{count}}", String(count))
          .replace("{{maxLength}}", "750");

      expect(
        i18n.t("editor.count.characters", "x", { count: 1, maxLength: 750 })
      ).toBe(fill(one, 1));
      expect(
        i18n.t("editor.count.characters", "x", { count: 2, maxLength: 750 })
      ).toBe(fill(other, 2));
    });
  }

  it("the English count says '1/750 character' for one character", async () => {
    await i18n.changeLanguage("en");

    expect(
      i18n.t("editor.count.characters", "x", { count: 1, maxLength: 750 })
    ).toBe("1/750 character");
  });

  it("the German count uses the German word, not 'character'", async () => {
    await i18n.changeLanguage("de");

    expect(
      i18n.t("editor.count.characters", "x", { count: 1, maxLength: 750 })
    ).not.toMatch(/character/);
    expect(
      i18n.t("editor.count.characters", "x", { count: 2, maxLength: 750 })
    ).not.toMatch(/character/);
  });

  it("an empty string in the German file is returned as empty text, not as the key or another language (AD-I7)", async () => {
    // a resource added here is the probe: the app's own files hold no empty text
    i18n.addResourceBundle(
      "de",
      "translation",
      { unitTestEmpty: { value: "" } },
      true,
      true
    );
    await i18n.changeLanguage("de");

    expect(i18n.getResource("de", "translation", "unitTestEmpty.value")).toBe(
      ""
    );
    expect(i18n.t("unitTestEmpty.value")).toBe("");
  });

  it("the app's translations are loaded for German and English (AD-I5)", () => {
    expect(i18n.hasResourceBundle("de", "translation")).toBe(true);
    expect(i18n.hasResourceBundle("en", "translation")).toBe(true);
  });

  it("a language outside the active ones is refused: the language falls back to the default (English here) and so does the text (AD-I6)", async () => {
    await i18n.changeLanguage("fr");

    expect(i18n.language).toBe("en");
    expect(i18n.resolvedLanguage).toBe("en");
    expect(
      i18n.t("editor.count.characters", "x", { count: 2, maxLength: 750 })
    ).toBe("2/750 characters");
    expect(
      i18n.t("unit.test.unknown.key", "Bonjour {{name}}", { name: "Ada" })
    ).toBe("Bonjour Ada");
  });
});
