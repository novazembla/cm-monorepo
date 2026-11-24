import React, { useState, useMemo, ChangeEventHandler, useEffect } from "react";
import axios from "axios";
import { DocumentNode } from "@apollo/client";
import {
  Box,
  chakra,
  IconButton,
  Text,
  Field,
  FileUpload,
  useFileUpload,
} from "@chakra-ui/react";

import { HiOutlineTrash } from "react-icons/hi";
import { ImCancelCircle } from "react-icons/im";

import { useTranslation } from "react-i18next";
import {
  useAuthentication,
  useConfig,
  useDeleteByIdButton,
  useAxiosCancelToken,
} from "~/hooks";
import { useFormContext } from "react-hook-form";

import { FieldErrorMessage, flattenErrors } from ".";
import { ApiImage, ApiImageProps } from "~/components/ui";

import { authentication } from "~/services";

const humanFileSize = (size: number | undefined, decimalPlaces = 0): string => {
  if (!size || size === 0) return "0";
  const i: number = Math.floor(Math.log(size) / Math.log(1024));
  return `${(size / Math.pow(1024, i)).toFixed(decimalPlaces)} ${
    ["B", "KB", "MB", "GB", "TB"][i]
  }`;
};

const baseStyle = {
  boxSizing: "border-box",
  px: "4",
  py: "4",
  position: "absolute",
  top: 0,
  left: 0,
  w: "100%",
  h: "100%",
  minH: "0",
  gap: "0",
  borderWidth: "1px",
  borderColor: "gray.400",
  borderStyle: "solid",
  borderRadius: "md",
  bg: "gray.200",
  color: "gray.800",
  transition: "all .24s ease-in-out",
  cursor: "pointer",
  _hover: {
    bg: "orange.200",
  },
};

const acceptStyle = {
  bg: "green.200",
  _hover: {
    bg: "green.200",
  },
};

const rejectStyle = {
  color: "#fff !important",
  bg: "red.400",
  _hover: {
    bg: "red.400",
  },
};

export interface FieldImageUploaderSettings {
  onChange?: ChangeEventHandler;
  required?: boolean;
  className?: string;
  placeholder?: string;
  imageIdAsFieldValue?: boolean;
  valid?: boolean;
  accept?: string;
  minFileSize?: number; // in bytes 1024 * 1024 = 1MB
  maxFileSize?: number; // in bytes 1024 * 1024 = 1MB
  aspectRatioPB: number; // the aspect ratios padding bottom
  image?: ApiImageProps;
}

export type FieldImageUploaderProgessInfo = {
  loaded: number;
  total: number;
  percent: number;
};

const initialProgressInfo: FieldImageUploaderProgessInfo = {
  loaded: 0,
  total: 0,
  percent: 0,
};

export const FieldImageUploader = ({
  settings,
  id,
  label,
  name,
  isRequired,
  isDisabled,
  canDelete = true,
  deleteButtonGQL,
  onDelete,
  onUpload,
  connectWith,
  route = "image",
  setActiveUploadCounter,
  shouldSetFormDirtyOnUpload = false,
  // shouldSetFormDirtyOnDelete = false,
  objectFit = "contain",
  objectPosition = "center",
}: {
  settings?: FieldImageUploaderSettings;
  id: string;
  isRequired?: boolean;
  isDisabled?: boolean;
  canDelete?: boolean;
  shouldSetFormDirtyOnUpload?: boolean;
  shouldSetFormDirtyOnDelete?: boolean;
  label: string;
  name: string;
  deleteButtonGQL: DocumentNode;
  onDelete?: (id?: number) => void;
  onUpload?: (id?: number) => void;
  // biome-ignore lint/complexity/noBannedTypes: the callback is passed on and called with the arguments of whoever sets it
  setActiveUploadCounter?: Function;
  connectWith?: any;
  route?: string;
  objectFit?: string;
  objectPosition?: string;
}) => {
  const [appUser] = useAuthentication();
  const { t } = useTranslation();
  const config = useConfig();
  const { createNewCancelToken, isCancel, getCancelToken, getCanceler } =
    useAxiosCancelToken();
  const [progressInfo, setProgressInfo] =
    useState<FieldImageUploaderProgessInfo>(initialProgressInfo);
  const [isUploading, setIsUploading] = useState(false);
  const [isUploadError, setIsUploadError] = useState(false);
  const [uploadedImgId, setUploadedImgId] = useState();
  const [imageIsDeleted, setImageIsDeleted] = useState(false);

  const [showFileDropError, setShowFileDropError] = useState(false);
  const [fileDropError, setFileDropError] = useState("");

  const {
    formState: { errors },
    register,
    setValue,
    clearErrors,
  } = useFormContext();

  const dropzoneLabel = t(
    "imageuploader.pleasedroporclick",
    "Drag & drop an image here, or click to select one"
  );

  const fileUpload = useFileUpload({
    ids: { hiddenInput: id },
    name: `${name}_dropzone`,
    maxFileSize: settings?.maxFileSize ?? 1024 * 1024 * 12,
    minFileSize: settings?.minFileSize ?? undefined,
    disabled: isDisabled,
    maxFiles: 1,
    accept: settings?.accept ?? "image/*",
    translations: { dropzone: dropzoneLabel },
    onFileReject: ({ files }) => {
      const file = files[0];

      // a rejected file stays in the upload state and would hide an identical retry
      queueMicrotask(() => fileUpload.clearRejectedFiles());

      if (!file || file.errors.length === 0) return;

      setShowFileDropError(true);
      setFileDropError(file.errors[0]);
    },
    onFileAccept: async ({ files }) => {
      if (files.length === 0) return;

      // the same file can be chosen again after a failed upload
      queueMicrotask(() => fileUpload.clearFiles());

      try {
        if (appUser) {
          setIsUploading(true);
          setIsUploadError(false);

          const formData = new FormData();
          formData.append("image", files[0]);
          formData.append("ownerId", `${appUser.id}`);
          formData.append("connectWith", JSON.stringify(connectWith));

          const cancelToken = createNewCancelToken();

          if (setActiveUploadCounter)
            setActiveUploadCounter((state: number) => state + 1);

          await axios
            .request({
              method: "post",
              url: `${config.apiUrl}/${route}`,
              headers: {
                "Content-Type": "multipart/form-data",
                ...(authentication.getAuthToken()
                  ? {
                      authorization: `Bearer ${
                        authentication.getAuthToken()?.token
                      }`,
                    }
                  : {}),
              },
              cancelToken,
              withCredentials: true,
              data: formData,
              onUploadProgress: (ev) => {
                if (getCancelToken())
                  setProgressInfo({
                    loaded: ev.loaded,
                    total: ev.total ?? 0,
                    percent: ev.total
                      ? Math.round((ev.loaded / ev.total) * 100)
                      : 0,
                  });
              },
            })
            .then(({ data }: { data: any }) => {
              if (getCancelToken()) {
                setIsUploading(false);
                setImageIsDeleted(false);

                if (setActiveUploadCounter)
                  setActiveUploadCounter((state: number) => state - 1);

                if (data?.id) {
                  clearErrors(name);
                  setUploadedImgId(data?.id ?? undefined);
                  setValue(name, data?.id, {
                    shouldDirty: shouldSetFormDirtyOnUpload,
                  });
                  if (typeof onUpload === "function")
                    onUpload.call(this, data?.id);
                }
              }
            })
            .catch((error) => {
              if (setActiveUploadCounter)
                setActiveUploadCounter((state: number) => state - 1);

              if (isCancel(error)) return;

              if (getCancelToken()) {
                setIsUploading(false);
                setProgressInfo(initialProgressInfo);
                setIsUploadError(true);
              }
            });
        }
      } catch (err) {
        console.error(err);
      }
    },
  });

  const style = useMemo(
    () => ({
      ...baseStyle,
      ...(fileUpload.dragging || isUploading ? acceptStyle : {}),
      ...(showFileDropError ? rejectStyle : {}),
    }),
    [fileUpload.dragging, isUploading, showFileDropError]
  );

  const [deleteButtonOnClick, DeleteAlertDialog, isDeleteError] =
    useDeleteByIdButton(
      deleteButtonGQL,
      () => {
        setUploadedImgId(undefined);
        setImageIsDeleted(true);
        setIsUploading(false);
        setValue(name, undefined, { shouldDirty: shouldSetFormDirtyOnUpload });
        if (typeof onDelete === "function") onDelete.call(null);
      },
      {
        requireTextualConfirmation: false,
      }
    );

  let currentImage: any =
    settings?.image && settings?.image?.id ? settings.image : {};

  if (imageIsDeleted) currentImage = {};

  const showImage = (currentImage && currentImage?.id) || !!uploadedImgId;

  const hasMin = settings?.minFileSize && settings?.minFileSize > 0;
  const hasMax = settings?.maxFileSize && settings?.maxFileSize > 0;
  let fileSizeInfo = "";

  if (hasMin && hasMax) {
    fileSizeInfo = t(
      "imageuploader.filesizebetween",
      "Size between {{minFileSize}} and {{maxFileSize}}",
      {
        maxFileSize: humanFileSize(settings?.maxFileSize, 1),
        minFileSize: humanFileSize(settings?.minFileSize, 1),
      }
    );
  } else if (hasMax) {
    fileSizeInfo = t(
      "imageuploader.filesizebelow",
      "Size max. {{maxFileSize}}",
      {
        maxFileSize: humanFileSize(settings?.maxFileSize, 1),
      }
    );
  } else if (hasMin) {
    fileSizeInfo = t(
      "imageuploader.filesizeabove",
      "Size min. {{minFileSize}}",
      {
        maxFileSize: humanFileSize(settings?.maxFileSize, 1),
        minFileSize: humanFileSize(settings?.minFileSize, 1),
      }
    );
  }

  useEffect(() => {
    if (fileDropError === "") return;

    const timeout = setTimeout(() => {
      setFileDropError("");
      setShowFileDropError(false);
    }, 2000);

    return () => {
      clearTimeout(timeout);
    };
  }, [fileDropError, setFileDropError, setShowFileDropError]);

  let fileDropErrorMessage = "";

  switch (fileDropError) {
    case "FILE_TOO_LARGE":
      fileDropErrorMessage = t(
        "imageuploader.droperror.toolarge",
        "Chosen file is too large"
      );
      break;
    case "FILE_TOO_SMALL":
      fileDropErrorMessage = t(
        "imageuploader.droperror.toosmall",
        "Chosen file is too small"
      );
      break;
    case "FILE_INVALID_TYPE":
      fileDropErrorMessage = t(
        "imageuploader.droperror.invalidtype",
        "Type of chosen file is not accepted"
      );
      break;
  }

  const flattenedErrors = flattenErrors(errors);

  return (
    <>
      <Field.Root
        id={id}
        invalid={!!flattenedErrors[name]?.message}
        required={!!isRequired}
        disabled={!!isDisabled}
      >
        <Field.Label htmlFor={id} mb="0.5">
          {label}
          <Field.RequiredIndicator />
        </Field.Label>

        {showImage && (
          <Box position="relative">
            <ApiImage
              id={uploadedImgId ?? currentImage?.id ?? undefined}
              status={currentImage?.status ?? 0}
              meta={currentImage?.meta}
              forceAspectRatioPB={settings?.image?.forceAspectRatioPB}
              showPlaceholder={settings?.image?.showPlaceholder}
              alt={settings?.image?.alt ?? ""}
              sizes={settings?.image?.sizes}
              objectFit={objectFit}
              objectPosition={objectPosition}
            />
            {canDelete && (
              <IconButton
                position="absolute"
                top="3"
                right="3"
                fontSize="xl"
                onClick={() => {
                  deleteButtonOnClick(uploadedImgId ?? currentImage?.id);
                }}
                aria-label={t(
                  "imageuploader.button.deleteimage",
                  "Delete image"
                )}
                title={t("imageuploader.button.deleteimage", "Delete image")}
              >
                <HiOutlineTrash />
              </IconButton>
            )}
          </Box>
        )}
        {isDeleteError && (
          <Text fontSize="sm" mt="0.5" color="red.500">
            {t(
              "imageuploader.deleteimage.error",
              "Unfortunately, we could not process you deletion request please try again later"
            )}
          </Text>
        )}
        {DeleteAlertDialog}

        {!showImage && (
          <>
            <FileUpload.RootProvider
              value={fileUpload}
              display="block"
              gap="0"
              alignItems="stretch"
            >
              <FileUpload.HiddenInput />

              <Box
                position="relative"
                pb={`${settings?.aspectRatioPB ?? 66.66}%`}
                h="0"
                w="100%"
              >
                <FileUpload.Dropzone
                  justifyContent="center"
                  textAlign="center"
                  alignItems="center"
                  flexDirection="column"
                  css={style}
                >
                  {(!isUploading || progressInfo.total < 0.01) && (
                    <>
                      {showFileDropError && (
                        <Text color="white" fontWeight="bold">
                          {fileDropErrorMessage}
                        </Text>
                      )}
                      {!showFileDropError && (
                        <Text w="90%">
                          {t(
                            "imageuploader.pleasedroporclick",
                            "Drag & drop an image here, or click to select one"
                          )}
                        </Text>
                      )}

                      {fileSizeInfo && (
                        <Text fontSize="sm">{fileSizeInfo}</Text>
                      )}
                    </>
                  )}

                  {isUploading && progressInfo.total > 0.01 && (
                    <>
                      <chakra.span fontSize="md">
                        {t("imageuploader.uploading", "Uploading")}
                        <br />
                        <chakra.span fontSize="xl">
                          {`${Math.round(
                            (progressInfo.loaded / progressInfo.total) * 100
                          )}`}
                          %
                        </chakra.span>
                      </chakra.span>

                      <IconButton
                        position="absolute"
                        top="3"
                        right="3"
                        fontSize="2xl"
                        color="red.600"
                        bg="white"
                        borderColor="gray.600"
                        _hover={{
                          bg: "red.100",
                        }}
                        onClick={(event) => {
                          event.preventDefault();
                          event.stopPropagation();
                          const canceler = getCanceler();
                          if (typeof canceler === "function") canceler();
                          setIsUploading(false);
                        }}
                        aria-label={t(
                          "imageuploader.cancelupload",
                          "Cancel upload"
                        )}
                        title={t("imageuploader.cancelupload", "Cancel upload")}
                      >
                        <ImCancelCircle />
                      </IconButton>
                    </>
                  )}
                </FileUpload.Dropzone>
              </Box>
            </FileUpload.RootProvider>
          </>
        )}
        {isUploadError && (
          <Text fontSize="sm" mt="0.5" color="red.500">
            {t(
              "imageuploader.error",
              "Unfortunately, we could not finish you upload please try again later"
            )}
          </Text>
        )}

        <input
          {...{ valid: !flattenedErrors[name]?.message ? "valid" : undefined }}
          type="hidden"
          defaultValue={currentImage?.id}
          {...register(name, {
            required: isRequired,
          })}
        />

        <FieldErrorMessage error={flattenedErrors[name]?.message} />
      </Field.Root>
    </>
  );
};

export default FieldImageUploader;
