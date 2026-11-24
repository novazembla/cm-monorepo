import { Alert } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

/**
 * Shown above a map when the browser cannot draw the background map (no WebGL2).
 * The role stays "status" so screen readers announce it politely, not as an interruption.
 */
export const NoBaseMapNotice = () => {
  const { t } = useTranslation();

  return (
    <Alert.Root
      role="status"
      status="warning"
      variant="subtle"
      borderRadius="md"
      mb="2"
    >
      <Alert.Indicator />
      <Alert.Description fontSize="sm">
        {t(
          "map.noWebGl2",
          "This browser cannot show the background map. You can still use the map tools."
        )}
      </Alert.Description>
    </Alert.Root>
  );
};
