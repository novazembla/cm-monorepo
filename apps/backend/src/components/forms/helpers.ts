import type { FieldErrors, FieldValues, UseFormReturn } from "react-hook-form";

/** An error as the forms show it. A field without an error has no entry: read it with `?.`. */
export type FlatFieldError = { message: string };

/**
 * The form errors with the errors of list items on the top level, under the name of the item field
 * (`images[0].alt_de`).
 */
export const flattenErrors = (
  errors: FieldErrors<FieldValues> | null | undefined
): Record<string, FlatFieldError> => {
  const flat: Record<string, FlatFieldError> = {};

  if (!errors) return flat;

  for (const key of Object.keys(errors)) {
    const value: unknown = errors[key];

    if (!Array.isArray(value)) {
      flat[key] = value as FlatFieldError;
      continue;
    }

    const items = value as unknown as Record<
      string,
      Record<string, FlatFieldError> | undefined
    >;
    for (const idx of Object.keys(items)) {
      const item = items[idx];
      if (!item) continue;

      for (const field of Object.keys(item)) {
        flat[`${key}[${idx}].${field}`] = item[field];
      }
    }
  }

  return flat;
};

/**
 * Options for the reset that fills an update form with the stored data. The form keeps its registered
 * fields, so fields that register themselves later (hidden inputs, select helpers) do not add keys that the
 * new defaults lack. Otherwise react-hook-form reports the form as changed again right after a save.
 */
export const resetOnLoadOptions = { keepFieldsRef: true };

/**
 * After a save: the values in the form become the new defaults, so the leave guard compares against the
 * saved state and the form counts as unchanged.
 */
export const keepSavedValuesAsDefaults = <TValues extends FieldValues>(
  formMethods: Pick<UseFormReturn<TValues>, "reset" | "getValues">
) =>
  formMethods.reset(formMethods.getValues(), {
    keepDirty: false,
    keepValues: true,
  });
