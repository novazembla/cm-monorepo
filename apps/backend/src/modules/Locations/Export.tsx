import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { MdContentCopy } from "react-icons/md";
import { useRouter } from "~/hooks";
import { Box, IconButton, List, useClipboard } from "@chakra-ui/react";
import {
  dataExportReadQueryGQL,
  DataExportStatus,
  type ApiFileMetaInformation,
  type FileStatus,
} from "@culturemap/core";

import { useQuery } from "@apollo/client/react";
import { FieldRow } from "~/components/forms";
import {
  ModuleSubNav,
  ModulePage,
  type ButtonListElement,
} from "~/components/modules";

import { ApiFile, ExportStatusAlert } from "~/components/ui";

import { moduleRootPath, dataImportExportType } from "./moduleConfig";

type ExportQueryResult = {
  dataExportRead: {
    id: number;
    title: string;
    status: number;
    file?: {
      id: number;
      status: FileStatus;
      meta?: ApiFileMetaInformation;
    } | null;
    errors: string[];
    log: string[];
  };
};

// the lines of an error list or a log have no id: each list is replaced as a whole and never
// reordered
const lineItems = (prefix: string, lines: string[]) =>
  lines.map((line, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: log lines have no id and the list is never reordered
    <List.Item key={`${prefix}-${index}`}>{line}</List.Item>
  ));

export const LocationsExport = () => {
  const router = useRouter();

  const { t } = useTranslation();

  const { data, loading, error } = useQuery<ExportQueryResult>(
    dataExportReadQueryGQL,
    {
      variables: {
        id: parseInt(router.query.id, 10),
        type: dataImportExportType,
      },
    }
  );

  const breadcrumb = [
    {
      path: moduleRootPath,
      title: t("module.locations.title", "Locations"),
    },
    {
      path: `${moduleRootPath}/exports`,
      title: t("module.locations.menuitem.dataExports", "Exports"),
    },
    {
      title: t("module.locations.breadcrumb.exportdetail", "Export detail"),
    },
  ];

  const buttonList: ButtonListElement[] = [
    {
      type: "back",
      to: `${moduleRootPath}/exports`,
      label: t("module.button.back", "Go back"),
      userCan: "locationRead",
    },
  ];

  let errorList: ReactNode[] | undefined;
  let errorValue = "";
  if (data && data.dataExportRead.errors.length > 0) {
    errorList = lineItems("error", data.dataExportRead.errors);
    errorValue = data?.dataExportRead.errors
      .map((e: string, index: number) => `${index + 1}. ${e}`)
      .join("\n");
  }
  const clipboardErrors = useClipboard({ value: errorValue, timeout: 1500 });

  let logList: ReactNode[] | undefined;
  let logValue = "";
  if (data && data.dataExportRead.log.length > 0) {
    logList = lineItems("log", data.dataExportRead.log);
    logValue = data?.dataExportRead.log.join("\n");
  }
  const clipboardLog = useClipboard({ value: logValue, timeout: 1500 });

  return (
    <>
      <ModuleSubNav breadcrumb={breadcrumb} buttonList={buttonList} />
      <ModulePage isLoading={loading} isError={!!error}>
        <ExportStatusAlert
          status={data?.dataExportRead?.status}
          hasFile={!!data?.dataExportRead?.file?.id}
          entity="locations"
        />
        <FieldRow>
          <b>
            {t("module.locations.export.field.label.exportName", "Export Name")}
          </b>
          : {data?.dataExportRead?.title}
        </FieldRow>
        {data?.dataExportRead?.file?.id &&
          DataExportStatus.PROCESSED === data?.dataExportRead?.status && (
            <FieldRow>
              <ApiFile
                id={data?.dataExportRead?.file?.id}
                status={data?.dataExportRead?.file?.status}
                meta={data?.dataExportRead?.file?.meta}
                allowDownload={true}
              />
            </FieldRow>
          )}
        {errorList && (
          <FieldRow>
            <Box w="100%">
              <Box w="100%">
                <b>{t("module.locations.forms.import.errors", "Errors")}</b>
                <IconButton
                  onClick={clipboardErrors.copy}
                  ml={2}
                  mt={-1}
                  aria-label="copy"
                  border="none"
                  color="#000"
                  bg="transparent"
                  _hover={{
                    bg: "none",
                    opacity: 0.6,
                  }}
                  _active={{
                    bg: "transparent",
                    color: "green.600",
                  }}
                  h="30px"
                  w="30px"
                  fontSize="md"
                  justifyContent="flex-start"
                >
                  <MdContentCopy />
                </IconButton>
              </Box>

              <Box w="100%">
                <Box
                  maxH="1000px"
                  w="100%"
                  overflowY="auto"
                  color="red.600"
                  border="1px solid"
                  borderColor="gray.400"
                  borderRadius="md"
                  p="3"
                  px="6"
                >
                  <List.Root as="ol">{errorList}</List.Root>
                </Box>
              </Box>
            </Box>
          </FieldRow>
        )}

        {logList && (
          <FieldRow>
            <Box w="100%">
              <Box w="100%">
                <b>{t("module.locations.forms.import.log", "Log")}</b>
                <IconButton
                  onClick={clipboardLog.copy}
                  ml={2}
                  mt={-1}
                  aria-label="copy"
                  border="none"
                  color="#000"
                  bg="transparent"
                  _hover={{
                    bg: "none",
                    opacity: 0.6,
                  }}
                  _active={{
                    bg: "transparent",
                    color: "green.600",
                  }}
                  h="30px"
                  w="30px"
                  fontSize="md"
                  justifyContent="flex-start"
                >
                  <MdContentCopy />
                </IconButton>
              </Box>

              <Box w="100%">
                <Box
                  maxH="1000px"
                  w="100%"
                  overflowY="auto"
                  border="1px solid"
                  borderColor="gray.400"
                  borderRadius="md"
                  p="3"
                  px="4"
                >
                  <List.Root as="ul">{logList}</List.Root>
                </Box>
              </Box>
            </Box>
          </FieldRow>
        )}
      </ModulePage>
    </>
  );
};
