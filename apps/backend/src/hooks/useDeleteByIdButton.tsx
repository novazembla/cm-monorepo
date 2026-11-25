import { useState } from "react";
import { DocumentNode } from "@apollo/client";
import { useMutation } from "@apollo/client/react";
import { withGraphQLErrors } from "~/utils/mutationResult";
import {
  useConfig,
  useSuccessfullyDeletedToast,
  useAuthentication,
} from "~/hooks";
import { DangerZoneAlertDialog } from "~/components/ui";
import { TextErrorMessage } from "~/components/forms/TextErrorMessage";
import { useTranslation } from "react-i18next";

type dZADState = {
  open: boolean;
  id: number | undefined;
  // biome-ignore lint/complexity/noBannedTypes: the callback is passed on and called with the arguments of whoever sets it
  onDelete: Function | undefined;
};

type useDeleteByIdButtonOptions = {
  requireTextualConfirmation?: boolean;
  title?: string;
  message?: string;
  additionalDeleteData?: any;
};

export const useDeleteByIdButton = (
  deleteMutationGQL: DocumentNode,
  refetch: (id?: number) => void,
  options?: useDeleteByIdButtonOptions
) => {
  const { requireTextualConfirmation = false, title, message } = options ?? {};

  const { t } = useTranslation();
  const [appUser] = useAuthentication();
  const config = useConfig();
  const [deleteMutation, { loading, error, data }] =
    useMutation<any>(deleteMutationGQL);
  const successfullyDeletedToast = useSuccessfullyDeletedToast();
  const [dZAD, setDZAD] = useState<dZADState>({
    open: false,
    id: undefined,
    onDelete: undefined,
  });
  const [isDeleteError, setIsDeleteError] = useState(false);

  const deleteButtonOnClick = (id: number, onDelete?: (id: number) => void) => {
    // a new delete starts without the error of the last one
    setIsDeleteError(false);
    setDZAD({
      open: true,
      id,
      onDelete,
    });
  };

  const onDeleteNo = () => {
    setDZAD({
      open: false,
      id: undefined,
      onDelete: undefined,
    });
  };

  const onDeleteFailed = () => {
    setIsDeleteError(true);
    setDZAD({
      open: false,
      id: undefined,
      onDelete: undefined,
    });
  };

  const onDeleteYes = async () => {
    try {
      if (appUser) {
        const { errors } = withGraphQLErrors(
          await deleteMutation({
            variables: {
              id: dZAD.id,
              scope: config.scope,
              ...(typeof options?.additionalDeleteData === "object"
                ? options?.additionalDeleteData
                : {}),
            },
          })
        );
        if (!errors) {
          if (typeof dZAD.onDelete === "function")
            dZAD.onDelete.call(null, dZAD.id);

          setDZAD({
            open: false,
            id: undefined,
            onDelete: undefined,
          });

          refetch.call(null, dZAD.id);

          setIsDeleteError(false);
          successfullyDeletedToast();
        } else {
          onDeleteFailed();
        }
      } else {
        onDeleteFailed();
      }
    } catch (err) {
      onDeleteFailed();
    }
  };

  const DZAD = (
    <DangerZoneAlertDialog
      title={
        title ? title : t("module.users.deletealter.title", "Please confirm")
      }
      message={
        message
          ? message
          : t(
              "module.users.deletealter.message",
              "Do you really want to delete this item? Once done we cannot revert this action!"
            )
      }
      requireTextualConfirmation={requireTextualConfirmation}
      isOpen={dZAD.open}
      onNo={onDeleteNo}
      onYes={onDeleteYes}
    />
  );

  return [
    deleteButtonOnClick,
    DZAD,
    isDeleteError,
    {
      deleteMutationLoading: loading,
      deleteMutationError: error,
      deleteMutationData: data,
      /** The general write error after a failed delete, to render above the list; nothing otherwise. */
      deleteErrorMessage: isDeleteError ? (
        <TextErrorMessage error="general.writeerror.desc" />
      ) : null,
    },
  ] as const;
};
