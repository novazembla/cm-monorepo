import type { Dispatch, SetStateAction } from "react";
import type { AnyObjectSchema } from "yup";
import type { FieldErrors } from "react-hook-form";
import { useTranslation } from "react-i18next";

import { Alert, chakra, Separator } from "@chakra-ui/react";
import { AlertIndicator } from "~/components/chakra/AlertIndicator";
import {
  FieldMultiLangInput,
  FieldOwnerSelect,
  FieldHidden,
  FieldPublishStatusSelect,
  FieldRow,
  FieldInput,
  TwoColFieldRow,
  FieldMultiLangTextEditor,
  FieldSingleImage,
} from "~/components/forms";
import { yupIsFieldRequired } from "~/validation/yupIsFieldRequired";
import { FieldMultiLangTextarea } from "~/components/forms/FieldMultiLangTextarea";
import type { AdminImage, MultiLangText } from "~/types/gql";

/** A stop of a tour as the update query returns it, with the coordinates of its location. */
export type TourStopRow = {
  id: number;
  title: MultiLangText;
  number: number;
  location: { title?: MultiLangText; lat: number; lng: number };
};

/** What the tour update query returns: the tour and the users that can own it. */
export type TourQueryResult = {
  tour?: {
    id: number;
    title: MultiLangText;
    slug: MultiLangText;
    distance: MultiLangText;
    duration: MultiLangText;
    teaser: MultiLangText;
    description: MultiLangText;
    metaDesc: MultiLangText;
    orderNumber: number;
    ownerId: number;
    status: number;
    path?: Record<string, unknown> | null;
    heroImage?: AdminImage | null;
    tourStopCount?: number;
    tourStops?: TourStopRow[];
  } | null;
  adminUsers?: { id: number; firstName: string; lastName: string }[];
};

export const TourForm = ({
  data,
  // errors,
  action,
  validationSchema,
  setActiveUploadCounter,
}: {
  data?: TourQueryResult;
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
      <FieldHidden id="path" name="path" defaultValue="{}" />
      <FieldMultiLangInput
        name="title"
        id="title"
        type="text"
        label={t("module.tours.forms.tour.field.label.title", "Title")}
        validationSchema={validationSchema}
        settings={{
          defaultValues: data?.tour?.title,
          placeholder: t(
            "module.tours.forms.tour.field.placeholder.title",
            "Tour name"
          ),
        }}
      />
      <FieldMultiLangInput
        name="slug"
        id="slug"
        type="text"
        label={t("module.tours.forms.tour.field.label.slug", "Slug")}
        validationSchema={validationSchema}
        settings={{
          defaultValues: data?.tour?.slug,
          placeholder: t(
            "module.tours.forms.tour.field.placeholder.slug",
            "Slug / URL part"
          ),
        }}
      />
      <FieldRow>
        <FieldInput
          id="orderNumber"
          type="text"
          name="orderNumber"
          label={t(
            "module.tours.forms.field.label.orderNumber",
            "Order number"
          )}
          isRequired={yupIsFieldRequired("orderNumber", validationSchema)}
          settings={{
            placeholder: "1",
          }}
        />
      </FieldRow>
      {action === "update" && (
        <>
          <Separator mt="10" />
          <TwoColFieldRow>
            <FieldRow>
              <FieldPublishStatusSelect
                ownerId={data?.tour?.ownerId as number}
                module="tour"
                status={data?.tour?.status as number}
              />
            </FieldRow>
            <FieldRow>
              <FieldOwnerSelect
                subject="Tour"
                record={data?.tour}
                users={data?.adminUsers}
                isRequired={yupIsFieldRequired("ownerId", validationSchema)}
              />
            </FieldRow>
          </TwoColFieldRow>
          <Separator mt="10" />
          <FieldSingleImage
            id="heroImage"
            name="heroImage"
            label={t("forms.heroImage.label", "Featured image")}
            currentImage={data?.tour?.heroImage}
            setActiveUploadCounter={setActiveUploadCounter}
            settings={{}}
            validationSchema={validationSchema}
            connectWith={{
              heroImageTours: {
                connect: {
                  id: data?.tour?.id,
                },
              },
            }}
          />
        </>
      )}
      <Separator mt="10" />

      <FieldMultiLangInput
        name="duration"
        id="duration"
        type="text"
        label={t("module.tours.forms.tour.field.label.duration", "Duration")}
        validationSchema={validationSchema}
        settings={{
          defaultValues: data?.tour?.duration,
          placeholder: t(
            "module.tours.forms.tour.field.placeholder.duration",
            "1 hr"
          ),
        }}
      />

      <FieldMultiLangInput
        name="distance"
        id="distance"
        type="text"
        label={t("module.tours.forms.tour.field.label.distance", "Distance")}
        validationSchema={validationSchema}
        settings={{
          defaultValues: data?.tour?.distance,
          placeholder: t(
            "module.tours.forms.tour.field.placeholder.distance",
            "3 Kilometer"
          ),
        }}
      />

      <Separator mt="10" />
      <FieldMultiLangTextEditor
        name="teaser"
        id="teaser"
        type="basic"
        label={t("module.tours.forms.tour.field.label.teaser", "Intro")}
        validationSchema={validationSchema}
        settings={{
          defaultValues: data?.tour?.teaser,
          maxLength: 200,
          placeholder: t(
            "module.tours.forms.tour.field.placeholder.teaser",
            "Tour listing teaser"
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
          "module.tours.forms.tour.field.label.description",
          "Description"
        )}
        validationSchema={validationSchema}
        settings={{
          defaultValues: data?.tour?.description,
          placeholder: t(
            "module.tours.forms.tour.field.placeholder.description",
            "Full tour description"
          ),
        }}
      />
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
            defaultValues: data?.tour?.metaDesc,
            maxLength: 350,
          }}
        />
      </chakra.fieldset>
    </>
  );
};
