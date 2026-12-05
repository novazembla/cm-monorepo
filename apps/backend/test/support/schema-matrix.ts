/**
 * Pure helpers for the yup schema unit tests (no browser, no DOM): the value matrix every field is
 * probed with, and a validation result in a form that is easy to compare.
 *
 * The result of a failing field is `{ path, message }` where `message` is exactly what the schema
 * produced: a `{ key, values }` object (set up by `config/translations.ts › setLocale`, read by
 * `FieldErrorMessage`) or a plain translation-key string. A passing field is `"valid"`.
 */
import { expect } from "vitest";
import type { AnyObjectSchema, ValidationError } from "yup";

/** The values every field is probed with; `untouched` is a field that was never set. */
export const PROBES: Record<string, unknown> = {
  empty: "",
  null: null,
  space: " ",
  zero: 0,
  untouched: undefined,
};

export type Outcome = "valid" | { path: string; message: unknown };

/** Validates one field of `values` (all rules of that field, first failure) and returns the outcome. */
export const outcomeAt = async (
  schema: AnyObjectSchema,
  path: string,
  values: Record<string, unknown>
): Promise<Outcome> => {
  try {
    await schema.validateAt(path, values);
    return "valid";
  } catch (err) {
    if ((err as Error | undefined)?.name !== "ValidationError") throw err;
    const failure = err as ValidationError;
    return { path: failure.path ?? "", message: failure.message };
  }
};

/** The outcome of `path` for each probe value, the other fields coming from `base`. */
export const matrixAt = async (
  schema: AnyObjectSchema,
  path: string,
  base: Record<string, unknown>,
  skip: readonly string[] = []
) => {
  const out: Record<string, Outcome> = {};
  for (const [name, value] of Object.entries(PROBES))
    if (!skip.includes(name))
      out[name] = await outcomeAt(schema, path, { ...base, [path]: value });
  return out;
};

/** Compact names for the messages the schemas produce; see `expectedOutcome`. */
export type Code =
  | "ok"
  | "required" // { key: "validation.mixed.required", values: { path } } (yup's own required rule)
  | "requiredKey" // the plain string "validation.mixed.required" (the html rules)
  | "type:string"
  | "type:number"
  | "type:boolean"
  | "type:array"
  | "url"
  | "slug" // "validation.slug.invalidcharacters"
  | "hex" // "validation.slug.notahexcolor"
  | "lat" // "form.error.notCorrectLatitude"
  | "lng" // "form.error.notCorrectLongitude"
  | "email" // { key: "validation.string.email", values: { path } }
  | "arrayMin"; // { key: "validation.array.min", values: { path, min: 1 } }

export const expectedOutcome = (code: Code, path: string): Outcome => {
  const failing = (message: unknown): Outcome => ({ path, message });
  switch (code) {
    case "ok":
      return "valid";
    case "required":
      return failing({ key: "validation.mixed.required", values: { path } });
    case "requiredKey":
      return failing("validation.mixed.required");
    case "url":
      return failing({ key: "validation.string.url", values: { path } });
    case "slug":
      return failing("validation.slug.invalidcharacters");
    case "hex":
      return failing("validation.slug.notahexcolor");
    case "lat":
      return failing("form.error.notCorrectLatitude");
    case "lng":
      return failing("form.error.notCorrectLongitude");
    case "email":
      return failing({ key: "validation.string.email", values: { path } });
    case "arrayMin":
      return failing({ key: "validation.array.min", values: { path, min: 1 } });
    default:
      return failing({
        key: "validation.mixed.notType",
        values: { path, type: code.slice("type:".length) },
      });
  }
};

/** The codes of one field for "", null, " ", 0 and an untouched field, in that order. */
export type Row = readonly [Code, Code, Code, Code, Code];

/**
 * The expected outcomes of a field for each probe value, left out for the names in `skip`. For `null` only
 * "fails at `path`" (any message) or "valid" is expected: the exact message of a null is library behaviour and
 * the form inputs never send null.
 */
export const expectedRow = (
  row: Row,
  path: string,
  skip: readonly string[] = []
) =>
  Object.fromEntries(
    Object.keys(PROBES)
      .map((name, i) => [name, i] as const)
      .filter(([name]) => !skip.includes(name))
      .map(([name, i]) => [
        name,
        name === "null" && row[i] !== "ok"
          ? { path, message: expect.anything() }
          : expectedOutcome(row[i], path),
      ])
  );

/** Common rows. */
export const ROWS = {
  /** `string().required()` */
  requiredString: ["required", "type:string", "ok", "ok", "required"] as Row,
  /** `string()` */
  optionalString: ["ok", "type:string", "ok", "ok", "ok"] as Row,
  /** `string().nullable()` or `mixed()` */
  anything: ["ok", "ok", "ok", "ok", "ok"] as Row,
  /** `number()` */
  optionalNumber: [
    "type:number",
    "type:number",
    "type:number",
    "ok",
    "ok",
  ] as Row,
  /** `boolean()` */
  optionalBoolean: [
    "type:boolean",
    "type:boolean",
    "type:boolean",
    "ok",
    "ok",
  ] as Row,
  /** `string().url()` */
  url: ["ok", "type:string", "url", "url", "ok"] as Row,
  /** `string().nonEmptyHtml().required()` */
  requiredHtml: [
    "requiredKey",
    "type:string",
    "requiredKey",
    "ok",
    "requiredKey",
  ] as Row,
  /** `string().lowercase().matches(/^[a-z\-\d]+$/).required()` */
  requiredSlug: ["required", "type:string", "slug", "ok", "required"] as Row,
};

/** Asserts the outcomes of one field for all probe values. */
export const expectField = async (
  schema: AnyObjectSchema,
  path: string,
  base: Record<string, unknown>,
  row: Row,
  skip: readonly string[] = []
) => {
  expect(await matrixAt(schema, path, base, skip), path).toEqual(
    expectedRow(row, path, skip)
  );
};
