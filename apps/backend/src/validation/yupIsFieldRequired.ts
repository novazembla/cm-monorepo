import type { AnyObjectSchema } from "yup";

/**
 * Whether a field of an object schema carries a plain `required()` rule, which the forms show as a star.
 *
 * The field is described without values, so a field whose rule depends on other fields (`when`) is
 * described by its base schema and gets no star. An array that only has `min(1)` is optional as far as
 * yup is concerned and gets none either.
 */
export const yupIsFieldRequired = (
  key: string,
  yupValidationSchema: AnyObjectSchema | undefined | null
) => {
  const field = yupValidationSchema?.fields?.[key];

  if (!field || typeof field.describe !== "function") return false;

  return (field.describe() as { optional?: boolean }).optional === false;
};
