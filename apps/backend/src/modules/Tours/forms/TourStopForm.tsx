import type { Dispatch, SetStateAction } from "react";
import type { AnyObjectSchema } from "yup";
import type { FieldErrors } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { Alert, chakra, Separator } from "@chakra-ui/react";
import { AlertIndicator } from "~/components/chakra/AlertIndicator";
import { locationsSearchGQL } from "@culturemap/core";

import {
  FieldMultiLangInput,
  FieldMultiLangTextEditor,
  FieldSingleImage,
  FieldRow,
  FieldImages,
  FieldSingleSelectAutocomplete,
} from "~/components/forms";
import { getMultilangValue } from "~/utils";
import { yupIsFieldRequired } from "~/validation/yupIsFieldRequired";
import { FieldMultiLangTextarea } from "~/components/forms/FieldMultiLangTextarea";
import type { AdminImage, MultiLangText } from "~/types/gql";

/** What the tour stop query returns. */
export type TourStopQueryResult = {
  tourStopRead?: {
    id: number;
    title: MultiLangText;
    number: number;
    teaser: MultiLangText;
    description: MultiLangText;
    metaDesc: MultiLangText;
    locationId: number;
    tourId?: number;
    location?: { id: number; title: MultiLangText } | null;
    tour?: { id: number; title: MultiLangText } | null;
    heroImage?: AdminImage | null;
    images?: AdminImage[] | null;
  } | null;
};

export const TourStopForm = ({
  data,
  // errors,
  action,
  validationSchema,
  setActiveUploadCounter,
}: {
  data?: TourStopQueryResult;
  errors?: FieldErrors;
  validationSchema: AnyObjectSchema;
  action: "create" | "update";
  setActiveUploadCounter?: Dispatch<SetStateAction<number>>;
}) => {
  const { t } = useTranslation();

  return (
    <>
      {action === "create" && (
        <Alert.Root borderRadius="lg">
          <AlertIndicator />
          {t(
            "form.info.pleasesafedraft",
            "Please save a draft to unlock further functionality"
          )}
        </Alert.Root>
      )}
      <FieldMultiLangInput
        name="title"
        id="title"
        type="text"
        label={t("module.tours.forms.tourStop.field.label.title", "Title")}
        validationSchema={validationSchema}
        settings={{
          defaultValues: data?.tourStopRead?.title,
          placeholder: t(
            "module.tours.forms.tourStop.field.placeholder.title",
            "Tour stop name"
          ),
        }}
      />
      <Separator mt="10" />
      <FieldRow>
        <FieldSingleSelectAutocomplete
          name="locationId"
          id="locationId"
          label={t("forms.field.label.location", "Location")}
          isRequired={yupIsFieldRequired("locationId", validationSchema)}
          item={
            data?.tourStopRead?.location?.id
              ? {
                  label: getMultilangValue(data?.tourStopRead?.location.title),
                  id: data?.tourStopRead?.location.id,
                }
              : undefined
          }
          searchQueryGQL={locationsSearchGQL}
          searchQueryDataKey="locations"
          settings={{
            placeholder: t(
              "forms.field.placeholder.locationsearch",
              "Please enter the location's title"
            ),
          }}
        />
      </FieldRow>
      <Separator mt="10" />
      <FieldMultiLangTextEditor
        name="teaser"
        id="teaser"
        type="basic"
        label={t("module.tours.forms.tourStop.field.label.teaser", "Intro")}
        validationSchema={validationSchema}
        settings={{
          maxLength: 200,
          defaultValues: data?.tourStopRead?.teaser,
          placeholder: t(
            "module.tours.forms.tourStop.field.placeholder.teaser",
            "Tour stop listing teaser"
          ),
        }}
      />
      <Separator mt="10" />
      <FieldMultiLangTextEditor
        name="description"
        id="description"
        type="basic"
        size="large"
        label={t(
          "module.tours.forms.tourStop.field.label.description",
          "Description"
        )}
        validationSchema={validationSchema}
        settings={{
          defaultValues: data?.tourStopRead?.description,
          placeholder: t(
            "module.tours.forms.tourStop.field.placeholder.description",
            "Full tour stop description"
          ),
        }}
      />
      {action === "update" && (
        <>
          <Separator mt="10" />
          <FieldSingleImage
            id="heroImage"
            name="heroImage"
            label={t("forms.heroImage.label", "Featured image")}
            currentImage={data?.tourStopRead?.heroImage}
            setActiveUploadCounter={setActiveUploadCounter}
            settings={{}}
            validationSchema={validationSchema}
            connectWith={{
              heroImageTourStops: {
                connect: {
                  id: data?.tourStopRead?.id,
                },
              },
            }}
          />
          {action === "update" && (
            <>
              <Separator mt="10" />
              <FieldImages
                id="images"
                name="images"
                label={t("forms.images.label", "Images")}
                currentImages={data?.tourStopRead?.images}
                settings={{}}
                validationSchema={validationSchema}
                setActiveUploadCounter={setActiveUploadCounter}
                connectWith={{
                  tourStops: {
                    connect: {
                      id: data?.tourStopRead?.id,
                    },
                  },
                }}
              />
            </>
          )}
        </>
      )}
      <Separator mt="10" />

      <chakra.fieldset
        border="1px solid"
        borderColor="gray.400"
        p="4"
        borderRadius="md"
        w="100%"
      >
        <legend>
          <chakra.span px="2">
            {t("module.locations.forms.fieldSet.label.seo", "SEO")}
          </chakra.span>
        </legend>
        <FieldMultiLangTextarea
          name="metaDesc"
          id="metaDesc"
          type="basic"
          label={t(
            "module.locations.forms.location.field.label.metaDesc",
            "Meta Description"
          )}
          validationSchema={validationSchema}
          settings={{
            defaultValues: data?.tourStopRead?.metaDesc,
            maxLength: 350,
          }}
        />
      </chakra.fieldset>
    </>
  );
};
