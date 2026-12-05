import { addMethod, string, number, defaultLocale, Schema } from "yup";
import type { AnyObject, AnySchema, Flags, Maybe } from "yup";

export const passwordMinimumLength = 10;

declare module "yup" {
  interface StringSchema<
    TType extends Maybe<string> = string | undefined,
    TContext = AnyObject,
    TDefault = undefined,
    TFlags extends Flags = "",
  > extends Schema<TType, TContext, TDefault, TFlags> {
    html(options?: {
      errorMessage?: string;
      min?: number;
      max?: number;
      wordCount?: number;
    }): StringSchema<TType, TContext, TDefault, TFlags>;
    emailList(
      message?: string
    ): StringSchema<TType, TContext, TDefault, TFlags>;
    nonEmptyHtml(options?: {
      errorMessage?: string;
      min?: number;
      max?: number;
      wordCount?: number;
    }): StringSchema<TType, TContext, TDefault, TFlags>;
  }

  interface NumberSchema<
    TType extends Maybe<number> = number | undefined,
    TContext = AnyObject,
    TDefault = undefined,
    TFlags extends Flags = "",
  > extends Schema<TType, TContext, TDefault, TFlags> {
    latitude(options?: {
      errorMessage?: string;
    }): NumberSchema<TType, TContext, TDefault, TFlags>;
    longitude(options?: {
      errorMessage?: string;
    }): NumberSchema<TType, TContext, TDefault, TFlags>;
  }
}

// An empty value is left to `required`; 0 is a coordinate.
const isCoordinate = (value: unknown, limit: number) =>
  value === undefined ||
  value === null ||
  (typeof value === "number" &&
    Number.isFinite(value) &&
    Math.abs(value) <= limit);

// t("validation.number.nolatitude", "Latitudes are numbers between -90.00 and 90.00")
addMethod(number, "latitude", function (options?: { errorMessage?: string }) {
  const { errorMessage } = options ?? {};
  const msg = errorMessage ?? "validation.number.nolatitude";

  return this.test("latitude", msg, (value) => isCoordinate(value, 90));
});

// t("validation.number.nolongitude", "Longitudes are numbers between -180.00 and 180.00")
addMethod(number, "longitude", function (options?: { errorMessage?: string }) {
  const { errorMessage } = options ?? {};
  const msg = errorMessage ?? "validation.number.nolongitude";

  return this.test("longitude", msg, (value) => isCoordinate(value, 180));
});

// Fields that use nonEmptyHtml() give their required() rule the explicit message "validation.mixed.required":
// yup 1 checks a missing value before the custom rules, so without it the message would be a message object
// instead of the key this rule returns.
type HtmlOptions = {
  errorMessage?: string;
  min?: number;
  max?: number;
  wordCount?: number;
};

/** The visible text of an HTML string, without surrounding white space (also non-breaking spaces). */
const textLength = (html: string | undefined | null) =>
  (
    new DOMParser().parseFromString(html ?? "", "text/html").body
      ?.textContent ?? ""
  ).trim().length;

addMethod(string, "nonEmptyHtml", function (options?: HtmlOptions) {
  const { errorMessage, min, max } = options ?? {};
  const msg = errorMessage ?? "validation.mixed.required";

  return this.test("html", msg, function (value) {
    const { path, createError } = this;

    try {
      const length = textLength(value);

      if (min !== undefined && min > 0 && length < min)
        return createError({
          path,
          message: { key: "validation.string.min", values: { path, min } },
        });

      if (max !== undefined && length > max)
        return createError({
          path,
          message: { key: "validation.string.max", values: { path, max } },
        });

      return length > 0;
    } catch (err) {
      return false;
    }
  });
});

addMethod(string, "html", function (options?: HtmlOptions) {
  const { errorMessage, min, max } = options ?? {};
  const msg = errorMessage ?? "validation.mixed.required";

  return this.test("html", msg, function (value) {
    const { path, createError } = this;

    try {
      const length = textLength(value);

      if (min !== undefined && min > 0 && length < min)
        return createError({
          path,
          message: { key: "validation.string.min", values: { path, min } },
        });

      if (max !== undefined && length > max)
        return createError({
          path,
          message: { key: "validation.string.max", values: { path, max } },
        });

      return true;
    } catch (err) {
      return false;
    }
  });
});

// yup 1 checks e-mail addresses with the simple browser pattern, which accepts "name@host" without a
// top-level domain. The forms keep the stricter pattern of yup 0.x, which asks for a dot-separated domain.
// The pattern is the one yup 0.x shipped, verbatim: it needs control characters and escapes that the lint rules reject.
const strictEmailPattern =
  // biome-ignore lint/suspicious/noControlCharactersInRegex: the pattern names control characters on purpose
  // biome-ignore lint/complexity/noUselessEscapeInRegex: the escaped characters are kept as written for readability
  /^((([a-z]|\d|[!#\$%&'\*\+\-\/=\?\^_`{\|}~]|[\u00A0-\uD7FF\uF900-\uFDCF\uFDF0-\uFFEF])+(\.([a-z]|\d|[!#\$%&'\*\+\-\/=\?\^_`{\|}~]|[\u00A0-\uD7FF\uF900-\uFDCF\uFDF0-\uFFEF])+)*)|((\x22)((((\x20|\x09)*(\x0d\x0a))?(\x20|\x09)+)?(([\x01-\x08\x0b\x0c\x0e-\x1f\x7f]|\x21|[\x23-\x5b]|[\x5d-\x7e]|[\u00A0-\uD7FF\uF900-\uFDCF\uFDF0-\uFFEF])|(\\([\x01-\x09\x0b\x0c\x0d-\x7f]|[\u00A0-\uD7FF\uF900-\uFDCF\uFDF0-\uFFEF]))))*(((\x20|\x09)*(\x0d\x0a))?(\x20|\x09)+)?(\x22)))@((([a-z]|\d|[\u00A0-\uD7FF\uF900-\uFDCF\uFDF0-\uFFEF])|(([a-z]|\d|[\u00A0-\uD7FF\uF900-\uFDCF\uFDF0-\uFFEF])([a-z]|\d|-|\.|_|~|[\u00A0-\uD7FF\uF900-\uFDCF\uFDF0-\uFFEF])*([a-z]|\d|[\u00A0-\uD7FF\uF900-\uFDCF\uFDF0-\uFFEF])))\.)+(([a-z]|[\u00A0-\uD7FF\uF900-\uFDCF\uFDF0-\uFFEF])|(([a-z]|[\u00A0-\uD7FF\uF900-\uFDCF\uFDF0-\uFFEF])([a-z]|\d|-|\.|_|~|[\u00A0-\uD7FF\uF900-\uFDCF\uFDF0-\uFFEF])*([a-z]|[\u00A0-\uD7FF\uF900-\uFDCF\uFDF0-\uFFEF])))$/i;

addMethod(
  string,
  "email",
  function (message?: Parameters<ReturnType<typeof string>["email"]>[0]) {
    return this.matches(strictEmailPattern, {
      name: "email",
      message: message ?? defaultLocale.string?.email,
      excludeEmptyString: true,
    });
  }
);

// One or more e-mail addresses separated by commas, each checked like a single address; spaces around
// the commas are allowed. An empty value is left to `required`.
addMethod(string, "emailList", function (message?: string) {
  return this.test({
    name: "email",
    message: message ?? defaultLocale.string?.email,
    test: (value) =>
      value === undefined ||
      value === null ||
      value === "" ||
      value.split(",").every((part) => strictEmailPattern.test(part.trim())),
  });
});

// yup 1 gives a null in a non-nullable field its own message without the name of the type, but the form
// message names the type the field must have, so the type is added to the message parameters.
// (`nullability` is protected in the typings, hence the cast)
const nullabilityOfSchema = (
  Schema.prototype as unknown as {
    nullability(nullable: boolean, message?: unknown): AnySchema;
  }
).nullability;

addMethod(
  Schema,
  "nullability",
  function (this: AnySchema, nullable: boolean, message?: unknown) {
    const isDefaultMessage =
      typeof message === "function" && message === defaultLocale.mixed?.notNull;
    const withType = isDefaultMessage
      ? (params: Record<string, unknown>) =>
          message({ ...params, type: this.type })
      : message;

    return nullabilityOfSchema.call(this, nullable, withType);
  }
);
