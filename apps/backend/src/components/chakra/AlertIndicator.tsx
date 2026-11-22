import { Alert } from "@chakra-ui/react";
import { StatusIcon } from "./StatusIcon";
import type { StatusIconKind } from "./StatusIcon";

export const AlertIndicator = ({
  status = "info",
}: {
  /** The status of the surrounding `Alert.Root` (it is not readable from outside Chakra). */
  status?: StatusIconKind;
}) => (
  <Alert.Indicator>
    <StatusIcon status={status} />
  </Alert.Indicator>
);
