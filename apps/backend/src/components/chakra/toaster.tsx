import {
  Toaster as ChakraToaster,
  Box,
  Portal,
  Stack,
  Toast,
} from "@chakra-ui/react";
import { toaster } from "./toasterInstance";
import { StatusIcon } from "./StatusIcon";
import type { StatusIconKind } from "./StatusIcon";

const STATUS_ICON: Record<string, StatusIconKind> = {
  success: "success",
  error: "error",
  warning: "warning",
  info: "info",
};

const PALETTE = {
  success: "green",
  error: "red",
  warning: "orange",
  info: "blue",
  loading: "blue",
} as const;

export const Toaster = () => {
  return (
    <Portal>
      <ChakraToaster toaster={toaster} insetInline={{ mdDown: "4" }}>
        {(toast) => (
          <Toast.Root
            colorPalette={PALETTE[toast.type as keyof typeof PALETTE] ?? "blue"}
            bg="colorPalette.subtle"
            color="fg"
            minW="300px"
            maxW="560px"
            ps="4"
            pe="8"
            py="3"
            borderRadius="md"
            shadow="lg"
            width="auto"
          >
            <Box
              color="colorPalette.fg"
              w="5"
              h="6"
              flexShrink={0}
              display="flex"
              alignItems="center"
            >
              <StatusIcon
                status={STATUS_ICON[toast.type as string] ?? "info"}
              />
            </Box>
            <Stack gap="0" flex="1" maxWidth="100%">
              {toast.title && (
                <Toast.Title fontSize="md" lineHeight="6" fontWeight="bold">
                  {toast.title}
                </Toast.Title>
              )}
              {toast.description && (
                <Toast.Description
                  fontSize="md"
                  lineHeight="6"
                  color="fg"
                  display="block"
                  opacity="1"
                >
                  {toast.description}
                </Toast.Description>
              )}
            </Stack>
            {toast.closable && <Toast.CloseTrigger color="fg" />}
          </Toast.Root>
        )}
      </ChakraToaster>
    </Portal>
  );
};
