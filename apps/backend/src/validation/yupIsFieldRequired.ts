import { reach, type AnyObjectSchema, type Schema } from "yup";

/**
 * Whether the field at `path` is required in the form state `values`: a `required()` rule (also inside
 * `when`, resolved with `values`) or a `oneOf` list without an empty value (`bool().oneOf([true])`).
 * `path` may be nested (`images[0].alt_de`); `values` only matters for the conditions of a top-level
 * field.
 */
export const yupIsFieldRequired = (
  path: string,
  yupValidationSchema: AnyObjectSchema | undefined | null,
  values?: Record<string, unknown>
): boolean => {
  if (!yupValidationSchema) return false;

  let field: Schema;
  try {
    field = reach(yupValidationSchema, path, values) as Schema;
  } catch {
    return false;
  }

  if (!field || typeof field.describe !== "function") return false;

  const topLevel = !/[.[]/.test(path);
  const description = field.describe(
    topLevel && values ? { parent: values, value: values[path] } : undefined
  ) as { optional?: boolean; oneOf?: unknown[] };

  if (description.optional === false) return true;

  return (
    Array.isArray(description.oneOf) &&
    description.oneOf.length > 0 &&
    description.oneOf.every(
      (v) => v !== undefined && v !== null && v !== "" && v !== false
    )
  );
};
