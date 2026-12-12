import {
  imageDeleteMutationGQL,
  type ApiImageMetaInformation,
  type ImageStatus,
} from "@culturemap/core";

import type { Dispatch, SetStateAction } from "react";
import type { DocumentNode } from "@apollo/client";
import {
  Box,
  chakra,
  HStack,
  IconButton,
  Grid,
  Button,
  Flex,
  Fieldset,
} from "@chakra-ui/react";
import { FieldMultiLangInput, FieldRow, FieldImageUploader } from ".";
import { useTranslation } from "react-i18next";
import { useFormContext, useFieldArray } from "react-hook-form";
import get from "lodash/get";

import {
  HiOutlineTrash,
  HiArrowNarrowUp,
  HiArrowNarrowDown,
} from "react-icons/hi";
import { MdPlusOne } from "react-icons/md";

import { TextErrorMessage } from "~/components/forms";

import { useDeleteByIdButton, useConfig } from "~/hooks";
import type { AnyObjectSchema } from "yup";
import { yupIsFieldRequired } from "~/validation/yupIsFieldRequired";

export interface FieldImagesSettings {
  placeholder?: string;
  valid?: boolean;
  minFileSize?: number;
  maxFileSize?: number;
  aspectRatio?: number;
  sizes?: string;
}

/** @public */
export interface FieldImagesOption {
  value: string;
  label: string;
  disabled?: boolean;
}

/** What a row of the image list holds besides the field array's own key. */
type ImageRow = {
  id?: number;
  status: ImageStatus;
  meta?: ApiImageMetaInformation;
};

export const FieldImages = ({
  settings,
  id,
  label,
  name,
  deleteButtonGQL = imageDeleteMutationGQL,
  // currentImages,
  connectWith,
  setActiveUploadCounter,
  validationSchema,
  maxImages,
  languages,
}: {
  settings: FieldImagesSettings;
  id: string;
  deleteButtonGQL?: DocumentNode;
  isDisabled?: boolean;
  label: string;
  name: string;
  currentImages: unknown[] | null | undefined;
  connectWith?: Record<string, unknown>;
  setActiveUploadCounter?: Dispatch<SetStateAction<number>>;
  /** the rules of the form: the stars of the image, its alt text and credits follow them */
  validationSchema?: AnyObjectSchema | null;
  /** the most rows the list holds; without it the list is unlimited */
  maxImages?: number;
  /** the languages whose alt text and credits the rows show; default: every active language */
  languages?: string[];
}) => {
  const { t } = useTranslation();

  const {
    getValues,
    setValue,
    control,
    formState: { errors },
  } = useFormContext();

  const { fields, remove, swap, insert, append } = useFieldArray({
    control,
    name,
    keyName: "fieldId",
  });

  const config = useConfig();
  const editedLanguages = languages ?? config.activeLanguages;

  const [deleteButtonOnClick, DeleteAlertDialog, isDeleteError] =
    useDeleteByIdButton(
      deleteButtonGQL,
      () => {
        // do nothing
      },
      {
        requireTextualConfirmation: false,
      }
    );

  // t("validation.image.required", "Please upload an image")

  // a rule on the list as a whole (the most rows) sits at the list's root
  const listError = get(errors, `${name}.root.message`) as Parameters<
    typeof TextErrorMessage
  >[0]["error"];

  const isFull = maxImages !== undefined && fields.length >= maxImages;

  // A new row has empty values, not `undefined`: react-hook-form fills an `undefined` value of an inserted
  // row from the default value of the same index, which is the next image.
  const emptyImageRow = () => ({
    id: "",
    status: "",
    meta: "",
    ...Object.fromEntries(
      editedLanguages.flatMap((lang) => [
        [`alt_${lang}`, ""],
        [`credits_${lang}`, ""],
      ])
    ),
  });

  return (
    <Fieldset.Root
      unstyled
      border="1px solid"
      borderColor="gray.400"
      p="4"
      borderRadius="md"
      w="100%"
    >
      <Fieldset.Legend unstyled>
        <chakra.span px="2">{label}</chakra.span>
      </Fieldset.Legend>

      <Box>
        {fields && fields.length > 0 && (
          <Box borderTop="1px solid" borderColor="gray.300" pt="2">
            {isDeleteError && (
              <TextErrorMessage error="general.writeerror.desc" />
            )}

            {fields.map((f, index) => {
              return (
                <Box
                  key={f.fieldId}
                  borderBottom="1px solid"
                  borderColor="gray.300"
                  pb="3"
                  mb="3"
                >
                  <Grid
                    templateColumns={{ base: "100%", t: "max(20%,320px) 1fr" }}
                    templateRows={{ base: "auto 1fr", t: "auto" }}
                    gap={{ base: "4", s: "6" }}
                  >
                    <Box>
                      <Box
                        w={{ base: "100%", t: "100%" }}
                        maxW={{ base: "350px", t: "100%" }}
                      >
                        <FieldImageUploader
                          name={`${name}[${index}].id`}
                          id={`${id}[${index}].id`}
                          label={t("form.field.images.label.image", "Image")}
                          isRequired={yupIsFieldRequired(
                            `${name}[${index}].id`,
                            validationSchema
                          )}
                          canDelete={false}
                          deleteButtonGQL={deleteButtonGQL}
                          connectWith={connectWith}
                          setActiveUploadCounter={setActiveUploadCounter}
                          settings={{
                            minFileSize:
                              settings?.minFileSize ?? 1024 * 1024 * 0.0977,
                            maxFileSize:
                              settings?.maxFileSize ?? 1024 * 1024 * 12,
                            aspectRatioPB: settings?.aspectRatio ?? 75, // % bottom padding

                            image: {
                              status: (f as unknown as ImageRow).status,
                              id: (f as unknown as ImageRow).id,
                              meta: (f as unknown as ImageRow).meta,
                              alt: label,
                              forceAspectRatioPB: settings?.aspectRatio ?? 75,
                              showPlaceholder: true,
                              sizes:
                                settings?.sizes ??
                                "(min-width: 45em) 20vw, 95vw",
                            },
                          }}
                        />
                      </Box>
                    </Box>
                    <Box>
                      <Flex
                        w="100%"
                        borderBottom="1px solid"
                        borderColor="gray.200"
                        pb="2"
                        justifyContent="flex-end"
                      >
                        <HStack>
                          <IconButton
                            aria-label={t(
                              "form.field.images.button.deleteImage",
                              "Delete image"
                            )}
                            fontSize="xl"
                            colorPalette="red"
                            variant="outline"
                            onClick={() => {
                              const id = getValues(`${name}[${index}].id`);

                              if (id) {
                                deleteButtonOnClick(
                                  getValues(`${name}[${index}].id`),
                                  () => {
                                    if (!editedLanguages) return;

                                    setValue(`${name}[${index}].id`, "");
                                    setValue(`${name}[${index}].status`, "");
                                    setValue(`${name}[${index}].meta`, "");

                                    editedLanguages.forEach((lang) => {
                                      setValue(
                                        `${name}[${index}].alt_${lang}`,
                                        ""
                                      );
                                      setValue(
                                        `${name}[${index}].credits_${lang}`,
                                        ""
                                      );
                                    });

                                    remove(index);
                                  }
                                );
                              } else {
                                remove(index);
                              }
                            }}
                          >
                            <HiOutlineTrash />
                          </IconButton>

                          <IconButton
                            aria-label={t(
                              "form.field.images.button.moveUp",
                              "Move up"
                            )}
                            fontSize="xl"
                            variant="outline"
                            onClick={() => swap(index - 1, index)}
                            disabled={index === 0}
                          >
                            <HiArrowNarrowUp />
                          </IconButton>

                          <IconButton
                            aria-label={t(
                              "form.field.images.button.moveDown",
                              "Move down"
                            )}
                            fontSize="xl"
                            variant="outline"
                            onClick={() => swap(index, index + 1)}
                            disabled={index === fields.length - 1}
                          >
                            <HiArrowNarrowDown />
                          </IconButton>

                          <IconButton
                            aria-label={t(
                              "form.field.images.butto.addOneBelow",
                              "Add a new image below the current one"
                            )}
                            variant="outline"
                            fontSize="xl"
                            disabled={isFull}
                            onClick={() => {
                              insert(index + 1, emptyImageRow());
                            }}
                          >
                            <MdPlusOne />
                          </IconButton>
                        </HStack>
                      </Flex>

                      <FieldRow>
                        <FieldMultiLangInput
                          name={`${name}[${index}].alt`}
                          id={`${id}[${index}].alt`}
                          type="text"
                          label={t(
                            "form.field.images.label.alttext",
                            "Alternative text"
                          )}
                          settings={{
                            defaultValues: "",
                          }}
                          activeLanguages={languages}
                          validationSchema={validationSchema}
                        />
                      </FieldRow>
                      <FieldRow>
                        <FieldMultiLangInput
                          name={`${name}[${index}].credits`}
                          id={`${name}[${index}].credits`}
                          type="text"
                          label={t(
                            "form.field.images.label.credits",
                            "Copyright information"
                          )}
                          settings={{
                            defaultValues: "",
                          }}
                          activeLanguages={languages}
                          validationSchema={validationSchema}
                        />
                      </FieldRow>
                    </Box>
                  </Grid>
                </Box>
              );
            })}
          </Box>
        )}
        {(!fields || fields.length === 0) && (
          <Box>
            {t(
              "form.field.images.noimages",
              "No additional images added. You can add further images by using the button below"
            )}
          </Box>
        )}

        <TextErrorMessage error={listError} />

        <Flex justifyContent="flex-end" alignItems="center" gap="4">
          {isFull && (
            <chakra.span id={`${id}-limit`} color="gray.700">
              {t("form.field.images.atMost", "At most {{max}} images", {
                max: maxImages,
              })}
            </chakra.span>
          )}
          <Button
            disabled={isFull}
            aria-describedby={isFull ? `${id}-limit` : undefined}
            onClick={() => {
              append(emptyImageRow());
            }}
          >
            {t("form.field.images.addimage", "Add Image")}
          </Button>
        </Flex>
      </Box>
      {DeleteAlertDialog}
    </Fieldset.Root>
  );
};
