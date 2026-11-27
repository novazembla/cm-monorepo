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
import deTranslation from "~/locales/de/translation.json";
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

type Row = {
  title: string;
  language: "en" | "de";
  /** every error must match `expected` */
  errors: Message[];
  expected: RegExp | string;
};

const ROWS: Row[] = [
  {
    title: "the German 'too long' message states the limit",
    language: "de",
    errors: [{ key: "validation.string.max", values: { max: 200 } }],
    expected: /200/,
  },
  {
    title: "the English latitude message speaks of latitudes",
    language: "en",
    errors: ["validation.number.nolatitude"],
    expected: /^Latitudes /,
  },
  {
    title: "the German latitude message speaks of Breitengrade",
    language: "de",
    errors: ["validation.number.nolatitude"],
    expected: /^Breitengrade /,
  },
  {
    title: "the German longitude message speaks of Längengrade",
    language: "de",
    errors: ["validation.number.nolongitude"],
    expected: /^Längengrade /,
  },
  {
    title:
      "the English longitude message speaks of longitudes between -180 and 180",
    language: "en",
    errors: ["validation.number.nolongitude"],
    expected: "Longitudes are numbers between -180.00 and 180.00",
  },
  {
    title:
      "the signup terms message reads 'Please accept our terms & conditions'",
    language: "en",
    errors: ["validation.page.register.acceptedTermsRequiredError"],
    expected: "Please accept our terms & conditions",
  },
  {
    title: "the Settings latitude message spells 'latitude'",
    language: "en",
    errors: ["form.error.notCorrectLatitude"],
    expected: "This seems not to be a latitude value",
  },
  {
    title: "the 'date too late' message reads 'must be earlier than'",
    language: "en",
    errors: [{ key: "validation.date.max", values: { max: "2030-01-01" } }],
    expected: /must be earlier than 2030-01-01/,
  },
  {
    title: "the upper case message reads 'an upper case string'",
    language: "en",
    errors: [{ key: "validation.string.uppercase", values: {} }],
    expected: /an upper case string/,
  },
  {
    title:
      "the German 'select at least one item' message uses the formal address",
    language: "de",
    errors: ["validation.array.minOneItem"],
    expected: /wählen Sie/,
  },
  {
    title: "the German login password message writes 'Ihr Passwort'",
    language: "de",
    errors: ["validation.page.login.passwordRequiredError"],
    expected: /Ihr Passwort/,
  },
  {
    title: "the German signup password message writes 'Ihr Passwort'",
    language: "de",
    errors: ["validation.page.register.passwordRequiredError"],
    expected: /Ihr Passwort/,
  },
  {
    title:
      "the German email required message writes 'E-Mail-Adresse' like the email format message",
    language: "de",
    errors: [
      "validation.string.email",
      "validation.page.login.emailRequiredError",
    ],
    expected: /E-Mail-Adresse/,
  },
  {
    title: "the German slug message writes 'ausschließlich'",
    language: "de",
    errors: ["validation.slug.invalidcharacters"],
    expected: /ausschließlich/,
  },
  {
    title:
      "the German 'greater than' message writes 'größer' like the 'at least' message",
    language: "de",
    errors: [
      { key: "validation.number.min", values: { min: 1 } },
      { key: "validation.number.moreThan", values: { more: 1 } },
    ],
    expected: /größer/,
  },
  {
    title: "the German 'must not be one of' message says 'nicht'",
    language: "de",
    errors: [{ key: "validation.mixed.notOneOf", values: { values: "a, b" } }],
    expected: /nicht/,
  },
  {
    title: "the German array length message reads 'Dieses Feld muss'",
    language: "de",
    errors: [{ key: "validation.array.length", values: { length: 2 } }],
    expected: /^Dieses Feld muss/,
  },
  {
    title: "the German text length message names the field ('in diesem Feld')",
    language: "de",
    errors: [{ key: "validation.string.length", values: { length: 5 } }],
    expected: /in diesem Feld/,
  },
  {
    title: "the German ticket fee message spells 'Veranstaltung'",
    language: "de",
    errors: ["validation.slug.ticketFee"],
    expected: /Veranstaltung/,
  },
];

describe("message texts", () => {
  it.each(ROWS)("$title", async (row) => {
    for (const error of row.errors) {
      const text = await shown(error, row.language);
      if (typeof row.expected === "string") expect(text).toBe(row.expected);
      else expect(text).toMatch(row.expected);
    }
  });
});

// the account screens (login, password request and reset, profile, users, suggestion) in German
const ACCOUNT_KEYS = [
  "page.passwordreset.title",
  "page.passwordreset.youCanNowLogin",
  "page.passwordreset.form_field_password_placeholder",
  "page.passwordreset.form_field_password_confirm_placeholder",
  "page.passwordreset.form_field_password_confirmation_label",
  "module.profile.data.title.emailverificationstatus.notverified",
  "page.login.form_field_login_label",
  "page.login.form_field_login_placeholder",
  "page.passwordrequest.error",
  "page.passwordrequest.form_field_email_label",
  "page.passwordrequest.form_field_email_placeholder",
  "page.register.form_field_registration_placeholder",
  "users.fields.label.email",
  "users.fields.label.email verified",
  "location.suggestion.fieldName.email",
];

describe("German account texts", () => {
  it("the German account texts use the formal Sie and spell 'E-Mail-Adresse' one way", async () => {
    const informal = /\b[Dd]ein\w*|\b(Setze|Überprüfe|versuche)\b|\bihr\b/;
    const wrongSpelling = /(?<!E-)Email-?[Aa]dresse/;
    const offending: string[] = [];
    for (const key of ACCOUNT_KEYS) {
      const text = await shown(key, "de");
      if (informal.test(text) || wrongSpelling.test(text))
        offending.push(`${key}: ${text}`);
    }
    expect(offending).toEqual([]);
  });

  it("no German text spells the address 'Email Adresse', 'Email-Adresse' or 'Emailadresse'", () => {
    const texts: string[] = [];
    const collect = (node: unknown, path: string) => {
      if (typeof node === "string") texts.push(`${path}: ${node}`);
      else if (node && typeof node === "object")
        for (const [key, child] of Object.entries(node))
          collect(child, path ? `${path}.${key}` : key);
    };
    collect(deTranslation, "");

    expect(
      texts.filter((text) => /(?<!E-)Email[- ]?[Aa]dresse/.test(text))
    ).toEqual([]);
  });
});
