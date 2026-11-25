import { Alert } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { DataExportStatus } from "@culturemap/core";
import { AlertIndicator } from "~/components/chakra/AlertIndicator";

/**
 * The status alert of an export detail screen: being processed, processed with a file, or processed
 * without a file (nothing matched the filter, so no file was created).
 */
export const ExportStatusAlert = ({
  status,
  hasFile,
  entity,
}: {
  status?: number | null;
  hasFile: boolean;
  entity: "events" | "locations";
}) => {
  const { t } = useTranslation();

  if (
    status === DataExportStatus.PROCESS ||
    status === DataExportStatus.PROCESSING
  )
    return (
      <Alert.Root borderRadius="lg">
        <AlertIndicator />
        {t(
          "module.locations.export.exportIsProcessing",
          "Your export is being processed on the server."
        )}
      </Alert.Root>
    );

  if (status !== DataExportStatus.PROCESSED) return null;

  if (!hasFile)
    return (
      <Alert.Root borderRadius="lg" status="warning">
        <AlertIndicator status="warning" />
        {entity === "events"
          ? t(
              "module.locations.export.noFileEvents",
              "No events matched the filter, so no file was created."
            )
          : t(
              "module.locations.export.noFileLocations",
              "No locations matched the filter, so no file was created."
            )}
      </Alert.Root>
    );

  return (
    <Alert.Root borderRadius="lg" colorPalette="green">
      <AlertIndicator />
      {t(
        "module.locations.export.exportProcessed",
        "Your export has been processed."
      )}
    </Alert.Root>
  );
};
