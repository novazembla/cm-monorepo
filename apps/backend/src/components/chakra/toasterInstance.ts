import { createToaster } from "@chakra-ui/react";

// the one toast queue of the app: hooks create toasts here, <Toaster /> shows them
export const toaster = createToaster({
  placement: "bottom-end",
  pauseOnPageIdle: true,
});
