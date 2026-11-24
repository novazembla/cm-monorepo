export const flattenErrors = (errors: any) =>
  errors && Object.keys(errors).length > 0
    ? Object.keys(errors).reduce((acc: any, key: any) => {
        if (!Array.isArray(errors[key]))
          return {
            ...acc,
            [key]: errors[key],
          };

        return {
          ...acc,
          ...Object.keys(errors[key]).reduce((accErr: any, idx: any) => {
            if (!errors[key][idx]) return accErr;

            return {
              ...accErr,
              ...Object.keys(errors[key][idx]).reduce(
                (accFields: any, error: any) => ({
                  ...accFields,
                  [`${key}[${idx}].${error}`]: errors[key][idx][error],
                }),
                {}
              ),
            };
          }, {}),
        };
      }, {})
    : {};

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
export const keepSavedValuesAsDefaults = (formMethods: {
  reset: (
    values: any,
    options: { keepDirty: boolean; keepValues: boolean }
  ) => void;
  getValues: () => any;
}) =>
  formMethods.reset(formMethods.getValues(), {
    keepDirty: false,
    keepValues: true,
  });
