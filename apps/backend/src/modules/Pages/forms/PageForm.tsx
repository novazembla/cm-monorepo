import { Box, Alert, chakra, Separator } from "@chakra-ui/react";
import { AlertIndicator } from "~/components/chakra/AlertIndicator";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import type { AnyObjectSchema } from "yup";
import { useFormContext, type FieldErrors } from "react-hook-form";
import { useTranslation } from "react-i18next";
import {
  FieldMultiLangInput,
  FieldMultiLangTextEditor,
  FieldOwnerSelect,
  FieldRow,
  FieldPublishStatusSelect,
  TwoColFieldRow,
  FieldSingleImage,
} from "~/components/forms";
import { FieldMultiLangTextarea } from "~/components/forms/FieldMultiLangTextarea";
import { yupIsFieldRequired } from "~/validation/yupIsFieldRequired";
import type { AdminImage, MultiLangText } from "~/types/gql";

/** What the page update query returns: the page and the users that can own it. */
export type PageQueryResult = {
  page?: {
    id: number;
    title: MultiLangText;
    slug: MultiLangText;
    intro: MultiLangText;
    content: MultiLangText;
    metaDesc: MultiLangText;
    status: number;
    ownerId: number;
    heroImage?: AdminImage | null;
  } | null;
  adminUsers?: { id: number; firstName: string; lastName: string }[];
};

export const PageForm = ({
  data,
  // errors,
  action,
  validationSchema,
  setActiveUploadCounter,
}: {
  data?: PageQueryResult;
  errors?: FieldErrors;
  validationSchema: AnyObjectSchema;
  action: "create" | "update";
  setActiveUploadCounter?: Dispatch<SetStateAction<number>>;
}) => {
  const { t } = useTranslation();
  const { register } = useFormContext();

  let updateActions: ReactNode;
  const page = data?.page;

  if (action === "update") {
    if (data?.adminUsers && page) {
      updateActions = (
        <>
          <Separator mt="10" />
          <TwoColFieldRow>
            <FieldRow>
              <FieldPublishStatusSelect
                ownerId={page.ownerId}
                module="page"
                status={page.status}
              />
            </FieldRow>
            <FieldRow>
              <FieldOwnerSelect
                subject="Page"
                record={page}
                users={data.adminUsers}
                isRequired={yupIsFieldRequired("ownerId", validationSchema)}
              />
            </FieldRow>
          </TwoColFieldRow>
          <Separator mt="10" />
          <FieldSingleImage
            id="heroImage"
            name="heroImage"
            label={t("forms.heroImage.label", "Featured image")}
            currentImage={page.heroImage}
            setActiveUploadCounter={setActiveUploadCounter}
            settings={{}}
            validationSchema={validationSchema}
            doNotCollectCropPosition={true}
            connectWith={{
              heroImagePages: {
                connect: {
                  id: page.id,
                },
              },
            }}
          />
        </>
      );
    } else {
      updateActions = (
        <input value={data?.page?.ownerId} {...register("ownerId")} />
      );
    }
  }
  return (
    <Box w="100%">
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
        label={t("module.pages.forms.page.field.label.title", "Title")}
        validationSchema={validationSchema}
        settings={{
          defaultValues: data?.page?.title,
          placeholder: t(
            "module.pages.forms.page.field.placeholder.title",
            "Page title"
          ),
        }}
      />
      <FieldMultiLangInput
        name="slug"
        id="slug"
        type="text"
        label={t("module.pages.forms.page.field.label.slug", "Slug")}
        validationSchema={validationSchema}
        settings={{
          defaultValues: data?.page?.slug,
          placeholder: t(
            "module.pages.forms.page.field.placeholder.slug",
            "Slug / URL part"
          ),
        }}
      />
      {updateActions}
      <Separator mt="10" />
      <FieldMultiLangTextEditor
        name="intro"
        id="intro"
        type="full"
        label={t("module.pages.forms.page.field.label.intro", "Intro")}
        validationSchema={validationSchema}
        settings={{
          defaultValues: data?.page?.intro,
          placeholder: t(
            "module.pages.forms.page.field.placeholder.intro",
            "Page's introduction block"
          ),
        }}
      />
      <Separator mt="10" />
      <FieldMultiLangTextEditor
        name="content"
        id="content"
        type="full"
        size="large"
        label={t("module.pages.forms.page.field.label.content", "Content")}
        validationSchema={validationSchema}
        settings={{
          defaultValues: data?.page?.content,
          placeholder: t(
            "module.pages.forms.page.field.placeholder.content",
            "Page content"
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
            defaultValues: data?.page?.metaDesc,
            maxLength: 350,
          }}
        />
      </chakra.fieldset>
    </Box>
  );
};
