import { chakra, Alert, Box, Separator } from "@chakra-ui/react";
import { AlertIndicator } from "~/components/chakra/AlertIndicator";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import type { AnyObjectSchema } from "yup";
import type { PublishStatus } from "@culturemap/core";
import { useFormContext } from "react-hook-form";
import { useTranslation } from "react-i18next";
import {
  FieldMultiLangInput,
  FieldMultiLangTextEditor,
  FieldOwnerSelect,
  FieldPublishStatusSelect,
  FieldRow,
  LocationPicker,
  TwoColFieldRow,
  FieldSingleImage,
  FieldImages,
  FieldModuleTaxonomies,
  FieldInput,
  AddressFields,
} from "~/components/forms";
import { FieldMultiLangTextarea } from "~/components/forms/FieldMultiLangTextarea";

import type { GeocodeFeature } from "~/components/forms/LocationPicker";
import type {
  AdminImage,
  AdminTerm,
  MultiLangText,
  TaxonomyQueryResult,
} from "~/types/gql";
import { yupIsFieldRequired } from "~/validation";
import { GALLERY_MAX_IMAGES } from "~/validation/rules";
import { useShareMode } from "~/share/ShareModeContext";

/** What the location update query returns (the create form only reads the taxonomies). */
export type LocationQueryResult = TaxonomyQueryResult & {
  location?: {
    id: number;
    title?: MultiLangText;
    slug?: MultiLangText;
    description?: MultiLangText;
    metaDesc?: MultiLangText;
    offers?: MultiLangText;
    accessibilityInformation?: MultiLangText;
    address?: Record<string, unknown> | null;
    contactInfo?: Record<string, unknown> | null;
    socialMedia?: Record<string, string> | null;
    geoCodingInfo?: {
      count?: number;
      geojson?: { features?: GeocodeFeature[] };
    } | null;
    meta?: {
      suggestionSubmittersName?: string;
      suggestionSubmittersEmail?: string;
      suggestionComments?: string;
      suggestionTandC?: boolean;
      suggestionIsOwner?: boolean;
      suggestionImageRightsConfirmation?: boolean;
    } | null;
    lat?: number;
    lng?: number;
    eventLocationId?: string | number | null;
    agency?: string | null;
    status: PublishStatus;
    /** not read for the holder of an edit link */
    ownerId?: number;
    lastSavedByShareLink?: boolean | null;
    terms?: AdminTerm[];
    primaryTerms?: AdminTerm[];
    events?: { id: number; title: MultiLangText }[] | null;
    images?: AdminImage[] | null;
    heroImage?: AdminImage | null;
  } | null;
  adminUsers?: { id: number; firstName: string; lastName: string }[];
};

export const ModuleForm = ({
  data,
  // errors,
  action,
  validationSchema,
  setActiveUploadCounter,
  clearAlternatives,
}: {
  data?: LocationQueryResult;
  errors?: unknown;
  validationSchema: AnyObjectSchema;
  action: "create" | "update";
  setActiveUploadCounter?: Dispatch<SetStateAction<number>>;
  clearAlternatives?: () => void;
}) => {
  const { t } = useTranslation();
  const { register } = useFormContext();
  // the holder of an edit link sees the fields of a contributor's own record, without status and owner
  const share = useShareMode();

  let updateActions: ReactNode;

  let alternativeLocations: GeocodeFeature[] | undefined;

  const location = data?.location;
  const geoCodingInfo = location?.geoCodingInfo;
  const features = geoCodingInfo?.geojson?.features;
  if (
    (geoCodingInfo?.count ?? 0) > 1 &&
    Array.isArray(features) &&
    features.length > 0
  )
    alternativeLocations = features;

  if (action === "update") {
    if ((data?.adminUsers || share) && location) {
      updateActions = (
        <>
          {!share && data?.adminUsers && (
            <>
              <Separator mt="10" />
              <TwoColFieldRow>
                <FieldRow>
                  <FieldPublishStatusSelect
                    ownerId={location.ownerId ?? 0}
                    module="location"
                    status={location.status}
                  />
                </FieldRow>
                <FieldRow>
                  <FieldOwnerSelect
                    subject="Location"
                    record={location}
                    users={data.adminUsers}
                    isRequired={yupIsFieldRequired("ownerId", validationSchema)}
                  />
                </FieldRow>
              </TwoColFieldRow>
            </>
          )}

          <Separator mt="10" />
          <FieldSingleImage
            id="heroImage"
            name="heroImage"
            label={t("forms.heroImage.label", "Featured image")}
            currentImage={data?.location?.heroImage}
            setActiveUploadCounter={setActiveUploadCounter}
            settings={{}}
            validationSchema={validationSchema}
            connectWith={{
              heroImageLocations: {
                connect: {
                  id: data?.location?.id,
                },
              },
            }}
          />
        </>
      );
    } else {
      updateActions = (
        <input value={data?.location?.ownerId} {...register("ownerId")} />
      );
    }
  }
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
        label={t("module.locations.forms.location.field.label.title", "Title")}
        validationSchema={validationSchema}
        settings={{
          defaultValues: data?.location?.title,
          placeholder: t(
            "module.locations.forms.location.field.placeholder.title",
            "Location title"
          ),
        }}
      />
      <FieldMultiLangInput
        name="slug"
        id="slug"
        type="text"
        label={t("module.locations.forms.location.field.label.slug", "Slug")}
        validationSchema={validationSchema}
        settings={{
          defaultValues: data?.location?.slug,
          placeholder: t(
            "module.locations.forms.location.field.placeholder.slug",
            "Slug / URL part"
          ),
        }}
      />
      {updateActions}
      <Separator mt="10" />
      <FieldModuleTaxonomies data={data} />
      <Separator mt="10" />
      <AddressFields
        legend={t("module.locations.forms.field.label.address", "Address")}
        validationSchema={validationSchema}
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
            {t(
              "module.locations.forms.field.label.contactInformation",
              "Contact Information"
            )}
          </chakra.span>
        </legend>
        <TwoColFieldRow>
          <FieldRow>
            <FieldInput
              id="email1"
              type="text"
              name="email1"
              label={t(
                "module.locations.forms.field.label.email1",
                "Email address (1)"
              )}
              isRequired={yupIsFieldRequired("email1", validationSchema)}
              settings={{
                placeholder: t(
                  "locations.forms.field.placeholder.email",
                  "petra.meier@contact.me"
                ),
              }}
            />
          </FieldRow>
          <FieldRow>
            <FieldInput
              id="email2"
              type="text"
              name="email2"
              label={t(
                "module.locations.forms.field.label.email2",
                "Email address (2)"
              )}
              isRequired={yupIsFieldRequired("email2", validationSchema)}
              settings={{
                placeholder: t(
                  "locations.forms.field.placeholder.email",
                  "petra.meier@contact.me"
                ),
              }}
            />
          </FieldRow>
        </TwoColFieldRow>
        <TwoColFieldRow>
          <FieldRow>
            <FieldInput
              id="phone1"
              type="text"
              name="phone1"
              label={t(
                "module.locations.forms.field.label.phone1",
                "Phone number (1)"
              )}
              isRequired={yupIsFieldRequired("phone1", validationSchema)}
              settings={{
                placeholder: t(
                  "locations.forms.field.placeholder.phone",
                  "+49327876780"
                ),
              }}
            />
          </FieldRow>
          <FieldRow>
            <FieldInput
              id="phone2"
              type="text"
              name="phone2"
              label={t(
                "module.locations.forms.field.label.phone2",
                "Phone number (2)"
              )}
              isRequired={yupIsFieldRequired("phone2", validationSchema)}
              settings={{
                placeholder: t(
                  "locations.forms.field.placeholder.phone",
                  "+49327876780"
                ),
              }}
            />
          </FieldRow>
        </TwoColFieldRow>
      </chakra.fieldset>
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
            {t(
              "module.locations.forms.location.geoloaction",
              "Location on map"
            )}
          </chakra.span>
        </legend>
        <LocationPicker
          lat={data?.location?.lat}
          lng={data?.location?.lng}
          alternativeLocations={alternativeLocations}
          clearAlternatives={clearAlternatives}
          required={
            yupIsFieldRequired("lat", validationSchema) ||
            yupIsFieldRequired("lng", validationSchema)
          }
        />
      </chakra.fieldset>

      <Separator mt="10" />
      <FieldMultiLangTextEditor
        name="description"
        id="description"
        type="basic"
        label={t(
          "module.locations.forms.location.field.label.description",
          "Description"
        )}
        validationSchema={validationSchema}
        settings={{
          defaultValues: data?.location?.description,
          maxLength: 2000,
          placeholder: t(
            "module.locations.forms.location.field.placeholder.description",
            "Location description"
          ),
        }}
      />

      <FieldMultiLangTextEditor
        name="offers"
        id="offers"
        type="basic"
        label={t(
          "module.locations.forms.location.field.label.offers",
          "Offers"
        )}
        validationSchema={validationSchema}
        settings={{
          defaultValues: data?.location?.offers,
          maxLength: 750,
          placeholder: t(
            "module.locations.forms.location.field.placeholder.offers",
            "Location offers"
          ),
        }}
      />
      <FieldMultiLangTextEditor
        name="accessibilityInformation"
        id="accessibilityInformation"
        type="basic"
        label={t(
          "module.locations.forms.location.field.label.accessibilityInformation",
          "Accessibility Information"
        )}
        validationSchema={validationSchema}
        settings={{
          defaultValues: data?.location?.accessibilityInformation,
          maxLength: 750,
          placeholder: t(
            "module.locations.forms.location.field.placeholder.accessibilityInformation",
            "Location accessibilityInformation"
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
            {t(
              "module.locations.forms.field.label.socialMedia",
              "Website/Social Media"
            )}
          </chakra.span>
        </legend>
        <FieldRow>
          <FieldInput
            id="website"
            type="text"
            name="website"
            label={t("module.locations.forms.field.label.website", "Website")}
            isRequired={yupIsFieldRequired("website", validationSchema)}
            settings={{
              placeholder: t(
                "locations.forms.field.placeholder.url",
                "https://...."
              ),
            }}
          />
        </FieldRow>
        <TwoColFieldRow>
          <FieldRow>
            <FieldInput
              id="facebook"
              type="text"
              name="facebook"
              label={t(
                "module.locations.forms.field.label.facebook",
                "Facebook page"
              )}
              isRequired={yupIsFieldRequired("facebook", validationSchema)}
              settings={{
                placeholder: t(
                  "locations.forms.field.placeholder.url",
                  "https://...."
                ),
              }}
            />
          </FieldRow>
          <FieldRow>
            <FieldInput
              id="instagram"
              type="text"
              name="instagram"
              label={t(
                "module.locations.forms.field.label.instagram",
                "Instagram"
              )}
              isRequired={yupIsFieldRequired("instagram", validationSchema)}
              settings={{
                placeholder: t(
                  "locations.forms.field.placeholder.url",
                  "https://...."
                ),
              }}
            />
          </FieldRow>
        </TwoColFieldRow>
        <TwoColFieldRow>
          <FieldRow>
            <FieldInput
              id="bluesky"
              type="text"
              name="bluesky"
              label={t("module.locations.forms.field.label.bluesky", "Bluesky")}
              isRequired={yupIsFieldRequired("bluesky", validationSchema)}
              settings={{
                placeholder: t(
                  "locations.forms.field.placeholder.url",
                  "https://...."
                ),
              }}
            />
          </FieldRow>
          <FieldRow>
            <FieldInput
              id="youtube"
              type="text"
              name="youtube"
              label={t("module.locations.forms.field.label.youtube", "YouTube")}
              isRequired={yupIsFieldRequired("youtube", validationSchema)}
              settings={{
                placeholder: t(
                  "locations.forms.field.placeholder.url",
                  "https://...."
                ),
              }}
            />
          </FieldRow>
        </TwoColFieldRow>
      </chakra.fieldset>

      {action === "update" && (
        <>
          <Separator mt="10" />
          <FieldImages
            id="images"
            name="images"
            label={t("forms.images.label", "Images")}
            currentImages={data?.location?.images}
            maxImages={GALLERY_MAX_IMAGES}
            settings={{}}
            validationSchema={validationSchema}
            setActiveUploadCounter={setActiveUploadCounter}
            connectWith={{
              locations: {
                connect: {
                  id: data?.location?.id,
                },
              },
            }}
          />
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
            {t(
              "module.locations.forms.field.label.additionalInformation",
              "Additional Information"
            )}
          </chakra.span>
        </legend>
        <FieldRow>
          <FieldInput
            id="agency"
            type="text"
            name="agency"
            label={t("module.locations.forms.field.label.agency", "Agency")}
            isRequired={yupIsFieldRequired("agency", validationSchema)}
            settings={{
              placeholder: t(
                "locations.forms.field.placeholder.agency",
                "Agency"
              ),
            }}
          />
        </FieldRow>

        <FieldRow>
          <FieldInput
            id="eventLocationId"
            type="text"
            name="eventLocationId"
            label={t(
              "module.locations.forms.field.label.eventLocationId",
              "berlin.de Event Location ID"
            )}
            isRequired={yupIsFieldRequired("eventLocationId", validationSchema)}
            settings={{
              placeholder: t(
                "locations.forms.field.placeholder.eventLocationId",
                "berlin.de Event Location ID"
              ),
            }}
          />
        </FieldRow>
        {data?.location?.meta?.suggestionSubmittersName && (
          <FieldRow>
            <Box>
              {t("location.suggestion.fieldName.name", "Suggester's name")}
              <br />
              <b>{data?.location?.meta?.suggestionSubmittersName}</b>
            </Box>
          </FieldRow>
        )}
        {data?.location?.meta?.suggestionSubmittersEmail && (
          <FieldRow>
            <Box>
              {t(
                "location.suggestion.fieldName.email",
                "Suggester's email address"
              )}
              <br />
              <a
                href={`mailto:${data?.location?.meta?.suggestionSubmittersEmail}`}
              >
                {data?.location?.meta?.suggestionSubmittersEmail}
              </a>
            </Box>
          </FieldRow>
        )}
        {data?.location?.meta?.suggestionComments && (
          <FieldRow>
            <Box>
              {t(
                "location.suggestion.fieldName.comments",
                "Suggester's comments and notes"
              )}
              <br />
              {data?.location?.meta?.suggestionComments}
            </Box>
          </FieldRow>
        )}

        {typeof data?.location?.meta?.suggestionTandC !== "undefined" && (
          <FieldRow>
            <Box>
              {t(
                "location.suggestion.fieldName.suggestionTandC",
                "Suggester accepted T&C"
              )}
              <br />
              <b>
                {data?.location?.meta?.suggestionTandC
                  ? t("location.suggestion.yes", "Yes")
                  : t("location.suggestion.no", "No")}
              </b>
            </Box>
          </FieldRow>
        )}

        {typeof data?.location?.meta?.suggestionIsOwner !== "undefined" && (
          <FieldRow>
            <Box>
              {t(
                "location.suggestion.fieldName.suggestionIsOwner",
                "Suggester confirms to be legally responsible"
              )}
              <br />
              <b>
                {data?.location?.meta?.suggestionIsOwner
                  ? t("location.suggestion.yes", "Yes")
                  : t("location.suggestion.no", "No")}
              </b>
            </Box>
          </FieldRow>
        )}

        {typeof data?.location?.meta?.suggestionImageRightsConfirmation !==
          "undefined" && (
          <FieldRow>
            <Box>
              {t(
                "location.suggestion.fieldName.suggestionImageRightsConfirmation",
                "Suggester confirms that the image can be published on the website"
              )}
              <br />
              <b>
                {data?.location?.meta?.suggestionImageRightsConfirmation
                  ? t("location.suggestion.yes", "Yes")
                  : t("location.suggestion.no", "No")}
              </b>
            </Box>
          </FieldRow>
        )}
      </chakra.fieldset>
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
            defaultValues: data?.location?.metaDesc,
            maxLength: 350,
          }}
        />
      </chakra.fieldset>
    </>
  );
};
