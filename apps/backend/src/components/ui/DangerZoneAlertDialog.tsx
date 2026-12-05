import {
  useRef,
  useState,
  type ChangeEventHandler,
  type ChangeEvent,
  useEffect,
} from "react";
import {
  Button,
  Input,
  VisuallyHidden,
  Text,
  Icon,
  useBreakpointValue,
  Flex,
  Dialog,
  Portal,
  Field,
} from "@chakra-ui/react";

import { AiOutlineAlert } from "react-icons/ai";
import { useTranslation } from "react-i18next";

// kept apart from the call: a literal with the app's own breakpoint names fails the breakpoint typing
const sizeByBreakpoint = { base: "sm", t: "md" } as const;

export const DangerZoneAlertDialog = ({
  title,
  message,
  requireTextualConfirmation,
  isOpen,
  onNo,
  onYes,
}: {
  title: string;
  message: string;
  isOpen: boolean;
  requireTextualConfirmation?: boolean;
  onNo: () => void;
  onYes: () => void;
}) => {
  const [isConfirmed, setConfirmed] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const cancelRef = useRef<HTMLButtonElement>(null);
  const { t } = useTranslation();
  const token = t("dangerzonealertdialog.writedeletetoken", "DELETE");
  const size = useBreakpointValue(sizeByBreakpoint);

  const onFilterChange: ChangeEventHandler = (
    event: ChangeEvent<HTMLInputElement>
  ) => {
    if (event.target.value.toUpperCase().trim() === token.toUpperCase()) {
      setConfirmed(true);
    } else {
      setConfirmed(false);
    }
  };

  useEffect(() => {
    setIsLoading(!isOpen);
    // every opening asks for the typed confirmation again
    setConfirmed(false);
  }, [isOpen]);

  return (
    <Dialog.Root
      role="alertdialog"
      open={isOpen}
      onOpenChange={(e) => {
        if (!e.open) {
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
            <Dialog.Header
              fontSize="3xl"
              fontWeight="bold"
              verticalAlign="bottom"
            >
              <Flex alignItems="flex-end">
                <Icon
                  w="20"
                  height="20"
                  color="red.600"
                  mr="2"
                  transform="translateX(-0.2em)"
                  asChild
                >
                  <AiOutlineAlert />
                </Icon>
                <Dialog.Title transform="translateY(0.2em)">
                  {title}
                </Dialog.Title>
              </Flex>
            </Dialog.Header>

            <Dialog.Body>
              {message}

              {requireTextualConfirmation && (
                <>
                  <Text mt="3" pb="1">
                    {t(
                      "dangerzonealertdialog.writedeletetask",
                      'Please enter "{{token}}" into the field below to unlock the action',
                      { token }
                    )}
                  </Text>

                  <Field.Root>
                    <Field.Label m="0" display="block">
                      <VisuallyHidden>
                        {t(
                          "dangerzonealertdialog.writedeletelabel",
                          "Written delete confirmation.",
                          { token }
                        )}
                      </VisuallyHidden>
                      <Input
                        autoComplete="please-confirm"
                        onChange={onFilterChange}
                        onBlur={onFilterChange}
                        textTransform="uppercase"
                        placeholder={t(
                          "dangerzonealertdialog.placeholder",
                          "{{token}}",
                          { token }
                        )}
                      />
                    </Field.Label>
                  </Field.Root>
                </>
              )}
            </Dialog.Body>

            <Dialog.Footer mb="3">
              <Button ref={cancelRef} onClick={onNo}>
                {t("module.button.cancel", "Cancel")}
              </Button>
              <Button
                colorPalette="red"
                onClick={() => {
                  setIsLoading(true);
                  onYes.call(null);
                }}
                ml={3}
                loading={isLoading}
                disabled={requireTextualConfirmation && !isConfirmed}
              >
                {t("dangerzonealertdialog.button.delete", "Delete")}
              </Button>
            </Dialog.Footer>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
};
