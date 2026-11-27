import { chakra } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import type { AnyObjectSchema } from "yup";

import { FieldInput, FieldRow, TwoColFieldRow } from "~/components/forms";
import { yupIsFieldRequired } from "~/validation";

/**
 * The address fieldset of the location form and of the event form's place section: street, house number,
 * second street line, c/o, post code and city. Stars follow `validationSchema`; `ruleValues` is the form
 * state its conditions are resolved with.
 */
export const AddressFields = ({
  legend,
  validationSchema,
  ruleValues,
}: {
  legend: string;
  validationSchema: AnyObjectSchema | undefined;
  ruleValues?: Record<string, unknown>;
}) => {
  const { t } = useTranslation();

  return (
    <chakra.fieldset
      border="1px solid"
      borderColor="gray.400"
      p="4"
      borderRadius="md"
      w="100%"
    >
      <legend>
        <chakra.span px="2">{legend}</chakra.span>
      </legend>
      <TwoColFieldRow>
        <FieldRow>
          <FieldInput
            id="street1"
            type="text"
            name="street1"
            label={t(
              "module.locations.forms.field.label.street1",
              "Street (1)"
            )}
            isRequired={yupIsFieldRequired(
              "street1",
              validationSchema,
              ruleValues
            )}
            settings={{
              placeholder: t(
                "locations.forms.field.placeholder.street1",
                "Street (1)"
              ),
            }}
          />
        </FieldRow>
        <FieldRow>
          <FieldInput
            id="houseNumber"
            type="text"
            name="houseNumber"
            label={t(
              "module.locations.forms.field.label.houseNumber",
              "House Number"
            )}
            isRequired={yupIsFieldRequired(
              "houseNumber",
              validationSchema,
              ruleValues
            )}
            settings={{
              placeholder: t(
                "locations.forms.field.placeholder.houseNumber",
                "126a"
              ),
            }}
          />
        </FieldRow>
      </TwoColFieldRow>
      <TwoColFieldRow>
        <FieldRow>
          <FieldInput
            id="street2"
            type="text"
            name="street2"
            label={t(
              "module.locations.forms.field.label.street2",
              "Street (2)"
            )}
            isRequired={yupIsFieldRequired(
              "street2",
              validationSchema,
              ruleValues
            )}
            settings={{
              placeholder: t(
                "locations.forms.field.placeholder.street2",
                "Street (2)"
              ),
            }}
          />
        </FieldRow>
        <FieldRow>
          <FieldInput
            id="co"
            type="text"
            name="co"
            label={t("module.locations.forms.field.label.co", "C/O")}
            isRequired={yupIsFieldRequired("co", validationSchema, ruleValues)}
            settings={{
              placeholder: t("locations.forms.field.placeholder.co", "C/O ..."),
            }}
          />
        </FieldRow>
      </TwoColFieldRow>
      <TwoColFieldRow>
        <FieldRow>
          <FieldInput
            id="postCode"
            type="text"
            name="postCode"
            label={t(
              "module.locations.forms.field.label.postCode",
              "Post Code"
            )}
            isRequired={yupIsFieldRequired(
              "postCode",
              validationSchema,
              ruleValues
            )}
            settings={{
              placeholder: t(
                "locations.forms.field.placeholder.postCode",
                "Post code"
              ),
            }}
          />
        </FieldRow>
        <FieldRow>
          <FieldInput
            id="city"
            type="text"
            name="city"
            label={t("module.locations.forms.field.label.city", "City")}
            isRequired={yupIsFieldRequired(
              "city",
              validationSchema,
              ruleValues
            )}
            settings={{
              placeholder: t("locations.forms.field.placeholder.city", "City"),
            }}
          />
        </FieldRow>
      </TwoColFieldRow>
    </chakra.fieldset>
  );
};
