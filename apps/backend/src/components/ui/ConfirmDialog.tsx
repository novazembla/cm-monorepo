import { useRef } from "react";
import { Button, Dialog, Portal, useBreakpointValue } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

// kept apart from the call: a literal with the app's own breakpoint names fails the breakpoint typing
const sizeByBreakpoint = { base: "sm", t: "md" } as const;

/**
 * A Yes/Cancel question (no typed confirmation). The Yes button's text can be
 * replaced by `yesLabel`. Escape and a click outside count as Cancel. While `isLoading` the Yes
 * button is busy, Cancel is disabled and Escape and a click outside do nothing.
 *
 * The least dangerous answer is the primary button (solid wine), the other one the secondary.
 * By default that is Yes (Cancel is the outline button). With `destructive` the action cannot be
 * undone: Cancel becomes the primary button and Yes is solid red with white text. The focus
 * starts on Cancel either way.
 */
export const ConfirmDialog = ({
  title,
  message,
  yesLabel,
  destructive = false,
  isOpen,
  isLoading = false,
  onNo,
  onYes,
}: {
  title: string;
  message?: string;
  yesLabel?: string;
  destructive?: boolean;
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
              <Button
                ref={cancelRef}
                variant={destructive ? "solid" : "outline"}
                onClick={onNo}
                disabled={isLoading}
              >
                {t("module.button.cancel", "Cancel")}
              </Button>
              <Button
                colorPalette={destructive ? "red" : "wine"}
                variant="solid"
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
