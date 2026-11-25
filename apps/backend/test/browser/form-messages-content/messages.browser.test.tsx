/**
 * Message texts of the translation files (apps/backend/src/locales/{en,de}/translation.json) as
 * the forms show them: each test renders the shared `FieldErrorMessage` in an invalid form control
 * with the key (and values) a validation rule hands it, in the UI language under test.
 *
 * The forms pass built-in yup messages as `{ key, values }` (config/translations.ts › setLocale) and
 * custom messages as a plain key; the tests use the same shapes.
 */
import { describe, expect, it } from "vitest";
import { ChakraProvider, Field } from "@chakra-ui/react";
import i18n from "i18next";
import { FieldErrorMessage } from "~/components/forms/FieldErrorMessage";
import { system } from "~/theme/system";
import { renderWithProviders } from "../../support/render";

type Message = string | { key: string; values: Record<string, unknown> };

/** The text the user sees for `error` in `language` ("" when nothing is rendered). */
const shown = async (error: Message, language: "en" | "de") => {
  const r = renderWithProviders(
    <Field.Root invalid>
      <FieldErrorMessage error={error} />
    </Field.Root>,
    { language }
  );
  await expect.poll(() => i18n.language).toBe(language);
  // the message follows the language change with the next render
  await expect
    .poll(() => r.container.querySelector('[role="group"]') !== null)
    .toBe(true);
  // rerender replaces the whole tree, so the Chakra provider that Field needs comes along
  r.rerender(
    <ChakraProvider value={system}>
      <Field.Root invalid>
        <FieldErrorMessage error={error} />
      </Field.Root>
    </ChakraProvider>
  );
  return r.container.textContent ?? "";
};

describe("German limit in the length message", () => {
  it("[BUG] KB-10415 the German 'too long' message states the limit", async () => {
    expect(
      await shown({ key: "validation.string.max", values: { max: 200 } }, "de")
    ).toMatch(/200/);
  });
});

describe("Latitude and longitude messages", () => {
  it("[BUG] KB-10413 the English latitude message speaks of latitudes", async () => {
    expect(await shown("validation.number.nolatitude", "en")).toMatch(
      /^Latitudes /
    );
  });

  it("[BUG] KB-10413 the German latitude message speaks of Breitengrade", async () => {
    expect(await shown("validation.number.nolatitude", "de")).toMatch(
      /^Breitengrade /
    );
  });

  it("[BUG] KB-10413 the German longitude message speaks of Längengrade", async () => {
    expect(await shown("validation.number.nolongitude", "de")).toMatch(
      /^Längengrade /
    );
  });

  it("the English longitude message speaks of longitudes between -180 and 180", async () => {
    expect(await shown("validation.number.nolongitude", "en")).toBe(
      "Longitudes are numbers between -180.00 and 180.00"
    );
  });
});

describe("English message texts", () => {
  it("[BUG] KB-10418 the signup terms message reads 'Please accept our terms & conditions'", async () => {
    expect(
      await shown("validation.page.register.acceptedTermsRequiredError", "en")
    ).toBe("Please accept our terms & conditions");
  });

  it("[BUG] KB-10418 the Settings latitude message spells 'latitude'", async () => {
    expect(await shown("form.error.notCorrectLatitude", "en")).not.toMatch(
      /latitiude/
    );
  });

  it("[BUG] KB-10418 the 'date too late' message reads 'must be earlier than'", async () => {
    expect(
      await shown(
        { key: "validation.date.max", values: { max: "2030-01-01" } },
        "en"
      )
    ).toMatch(/must be earlier than 2030-01-01/);
  });

  it("[BUG] KB-10418 the upper case message reads 'an upper case string'", async () => {
    expect(
      await shown({ key: "validation.string.uppercase", values: {} }, "en")
    ).toMatch(/an upper case string/);
  });
});

describe("German message texts", () => {
  it("[BUG] KB-10419 the German 'select at least one item' message uses the formal address", async () => {
    expect(await shown("validation.array.minOneItem", "de")).toMatch(
      /wählen Sie/
    );
  });

  it("[BUG] KB-10419 the German login password message writes 'Ihr Passwort'", async () => {
    expect(
      await shown("validation.page.login.passwordRequiredError", "de")
    ).toMatch(/Ihr Passwort/);
  });

  it("[BUG] KB-10419 the German signup password message writes 'Ihr Passwort'", async () => {
    expect(
      await shown("validation.page.register.passwordRequiredError", "de")
    ).toMatch(/Ihr Passwort/);
  });

  it("[BUG] KB-10419 the German email required message writes 'E-Mail-Adresse' like the email format message", async () => {
    expect(await shown("validation.string.email", "de")).toMatch(
      /E-Mail-Adresse/
    );
    expect(
      await shown("validation.page.login.emailRequiredError", "de")
    ).toMatch(/E-Mail-Adresse/);
  });

  it("[BUG] KB-10419 the German slug message writes 'ausschließlich'", async () => {
    expect(await shown("validation.slug.invalidcharacters", "de")).toMatch(
      /ausschließlich/
    );
  });

  it("[BUG] KB-10419 the German 'greater than' message writes 'größer' like the 'at least' message", async () => {
    expect(
      await shown({ key: "validation.number.min", values: { min: 1 } }, "de")
    ).toMatch(/größer/);
    expect(
      await shown(
        { key: "validation.number.moreThan", values: { more: 1 } },
        "de"
      )
    ).toMatch(/größer/);
  });

  it("[BUG] KB-10419 the German 'must not be one of' message says 'nicht'", async () => {
    expect(
      await shown(
        { key: "validation.mixed.notOneOf", values: { values: "a, b" } },
        "de"
      )
    ).toMatch(/nicht/);
  });

  it("[BUG] KB-10419 the German array length message reads 'Dieses Feld muss'", async () => {
    expect(
      await shown(
        { key: "validation.array.length", values: { length: 2 } },
        "de"
      )
    ).toMatch(/^Dieses Feld muss/);
  });

  it("[BUG] KB-10419 the German text length message names the field ('in diesem Feld')", async () => {
    expect(
      await shown(
        { key: "validation.string.length", values: { length: 5 } },
        "de"
      )
    ).toMatch(/in diesem Feld/);
  });

  it("[BUG] KB-10419 the German ticket fee message spells 'Veranstaltung'", async () => {
    expect(await shown("validation.slug.ticketFee", "de")).toMatch(
      /Veranstaltung/
    );
  });
});
