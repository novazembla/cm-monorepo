import { useRef } from "react";
import { Button, Dialog, Portal, useBreakpointValue } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

// kept apart from the call: a literal with the app's own breakpoint names fails the breakpoint typing
const sizeByBreakpoint = { base: "sm", t: "md" } as const;

/**
 * A plain Yes/Cancel question for an action that is not destructive (no typed
 * confirmation, not delete-styled). The Yes button's text can be replaced by
 * `yesLabel`. Escape and a click outside count as Cancel. While `isLoading`
 * the Yes button is busy, Cancel is disabled and Escape and a click outside do
 * nothing.
 */
export const ConfirmDialog = ({
  title,
  message,
  yesLabel,
  isOpen,
  isLoading = false,
  onNo,
  onYes,
}: {
  title: string;
  message?: string;
  yesLabel?: string;
  isOpen: boolean;
  isLoading?: boolean;
  onNo: () => void;
  onYes: () => void;
}) => {
  const cancelRef = useRef<HTMLButtonElement>(null);
  const { t } = useTranslation();
  const size = useBreakpointValue(sizeByBreakpoint);

  return (
    <Dialog.Root
      role="alertdialog"
      open={isOpen}
      onOpenChange={(e) => {
        if (!e.open && !isLoading) {
          onNo();
        }
      }}
      initialFocusEl={() => cancelRef.current}
      placement="top"
      size={size}
      closeOnInteractOutside
      lazyMount
      unmountOnExit
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content borderRadius="xl">
            <Dialog.Header fontSize="2xl" fontWeight="bold">
              <Dialog.Title>{title}</Dialog.Title>
            </Dialog.Header>

            {message && <Dialog.Body>{message}</Dialog.Body>}

            <Dialog.Footer mb="3">
              <Button ref={cancelRef} onClick={onNo} disabled={isLoading}>
                {t("module.button.cancel", "Cancel")}
              </Button>
              <Button
                colorPalette="blue"
                onClick={() => {
                  if (!isLoading) onYes();
                }}
                ml={3}
                loading={isLoading}
              >
                {yesLabel ?? t("confirmdialog.button.yes", "Yes")}
              </Button>
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
};
