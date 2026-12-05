import { useState, useEffect } from "react";
import {
  Alert,
  Box,
  IconButton,
  Table,
  chakra,
  List,
  useClipboard,
} from "@chakra-ui/react";
import { AlertIndicator } from "~/components/chakra/AlertIndicator";

import {
  dataImportFileDeleteMutationGQL,
  DataImportStatus,
  dataImportHeadersLocation,
  isIgnoredImportKey,
} from "@culturemap/core";

import { useTranslation } from "react-i18next";
import {
  FieldInput,
  FieldRow,
  FieldFileUploader,
  FieldSelect,
} from "~/components/forms";
import type {
  FieldFileFormFunctions,
  FileUploadResponse,
} from "~/components/forms/FieldFileUpload";
import type { ApiFileProps } from "~/components/ui";
import type { FieldSelectOption } from "~/components/forms/FieldSelect";
import { MdContentCopy } from "react-icons/md";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import { useFormContext } from "react-hook-form";
import type { AnyObjectSchema } from "yup";
import { getMultilangValue } from "~/utils";
import { yupIsFieldRequired } from "~/validation/yupIsFieldRequired";
import { dataImportExportType } from "../moduleConfig";

type ImportMappingColumn = { header?: string; row?: string; match?: string };

/** What the import read query returns. */
export type ImportQueryResult = {
  dataImportRead: {
    id: number;
    title: string;
    status: DataImportStatus;
    file?: ApiFileProps | null;
    mapping?: ImportMappingColumn[] | null;
    errors: string[];
    warnings: string[];
    log: string[];
  };
};

/** What the API answers to the upload of a CSV file: the parsed first rows next to the stored file. */
type ImportParseResult = {
  errors?: string[];
  warnings?: string[];
  log?: string[];
  mapping?: ImportMappingColumn[];
};

// the lines of an error list, a warning list or a log have no id: each list is replaced as a whole
// and never reordered
const lineItems = (prefix: string, lines: string[]) =>
  lines.map((line, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: log lines have no id and the list is never reordered
    <List.Item key={`${prefix}-${index}`}>{line}</List.Item>
  ));

export const ModuleImportUpdateForm = ({
  data,
  // errors,
  action,
  isSubmitting,
  validationSchema,
  setActiveUploadCounter,
  onUpload,
}: {
  data?: ImportQueryResult;
  errors?: unknown;
  isSubmitting: boolean;
  validationSchema: AnyObjectSchema;
  action: "create" | "update";
  onUpload?: (
    data: FileUploadResponse,
    formFunctions: FieldFileFormFunctions
  ) => void;
  setActiveUploadCounter?: Dispatch<SetStateAction<number>>;
}) => {
  const [showMappingTable, setShowMappingTable] = useState(true);
  const [justDeleted, setJustDeleted] = useState(false);
  const [file, setFile] = useState<ApiFileProps | null | undefined>(null);
  const [parseResult, setParseResult] = useState<
    ImportParseResult | undefined
  >();

  const { t } = useTranslation();

  // the page renders this form only once the query has answered
  const { dataImportRead } = data as ImportQueryResult;

  const { setValue, getValues } = useFormContext();

  useEffect(() => {
    if (dataImportRead?.file) {
      setFile(dataImportRead?.file);
    }

    if (dataImportRead?.mapping) {
      setFile(dataImportRead?.file);
    }
  }, [dataImportRead]);

  let errorList: ReactNode[] | undefined;
  let errorValue = "";
  if (parseResult?.errors && parseResult.errors.length > 0) {
    errorList = lineItems("error", parseResult.errors);
    errorValue = parseResult.errors
      .map((e: string, index: number) => `${index + 1}. ${e}`)
      .join("\n");
  } else if (dataImportRead.errors.length > 0) {
    errorList = lineItems("error", dataImportRead.errors);
    errorValue = dataImportRead.errors
      .map((e: string, index: number) => `${index + 1}. ${e}`)
      .join("\n");
  }
  const clipboardErrors = useClipboard({ value: errorValue, timeout: 1500 });

  let warningList: ReactNode[] | undefined;
  let warningValue = "";
  if (parseResult?.warnings && parseResult.warnings.length > 0) {
    warningList = lineItems("warning", parseResult.warnings);
    warningValue = parseResult.warnings
      .map((w: string, index: number) => `${index + 1}. ${w}`)
      .join("\n");
  } else if (dataImportRead.warnings.length > 0) {
    warningList = lineItems("warning", dataImportRead.warnings);
    warningValue = dataImportRead.warnings
      .map((w: string, index: number) => `${index + 1}. ${w}`)
      .join("\n");
  }

  const clipboardWarnings = useClipboard({
    value: warningValue,
    timeout: 1500,
  });

  let logList: ReactNode[] | undefined;
  let logValue = "";
  if (parseResult?.log && parseResult.log.length > 0) {
    logList = lineItems("log", parseResult.log);
    logValue = parseResult.log.join("\n");
  } else if (dataImportRead.log.length > 0) {
    logList = lineItems("log", dataImportRead.log);
    logValue = dataImportRead.log.join("\n");
  }
  const clipboardLog = useClipboard({ value: logValue, timeout: 1500 });

  const options: FieldSelectOption[] = Object.keys(
    dataImportHeadersLocation
  ).reduce(
    (agg: FieldSelectOption[], key: string) => {
      agg.push({
        value: key,
        label: getMultilangValue(dataImportHeadersLocation[key]),
      });
      return agg;
    },
    [
      {
        value: "",
        label: t(
          "module.locations.forms.import.select",
          "Select target column"
        ),
      },
    ]
  );

  // a retired column has one fixed choice and cannot be changed
  const ignoredOption = (match: string | undefined) => [
    {
      value: String(match),
      label: t(
        "module.locations.forms.import.ignored",
        "Ignored (column no longer used)"
      ),
    },
  ];

  const mapping = parseResult?.mapping ?? dataImportRead?.mapping ?? undefined;
  const isProcessing = [
    DataImportStatus.PROCESS,
    DataImportStatus.PROCESSING,
  ].includes(dataImportRead.status);
  return (
    <>
      {action === "create" && (
        <Alert.Root borderRadius="lg">
          <AlertIndicator />
          {t(
            "form.info.pleasesafedraft",
            "Please save a draft to unlock further functionality"
          )}
        </Alert.Root>
      )}
      <FieldRow>
        <FieldInput
          name="title"
          id="title"
          type="text"
          label={t("module.locations.forms.import.field.label.title", "Title")}
          isRequired={yupIsFieldRequired("title", validationSchema)}
          isDisabled={[
            DataImportStatus.ERROR,
            DataImportStatus.PROCESS,
            DataImportStatus.PROCESSING,
            DataImportStatus.PROCESSED,
          ].includes(dataImportRead.status)}
          settings={{
            placeholder: t(
              "module.imports.forms.import.field.placeholder.title",
              "Import title"
            ),
          }}
        />
      </FieldRow>
      <FieldRow>
        {[
          DataImportStatus.ERROR,
          DataImportStatus.PROCESS,
          DataImportStatus.PROCESSING,
          DataImportStatus.PROCESSED,
        ].includes(dataImportRead.status) && !dataImportRead?.file ? (
          <Box>
            {t(
              "module.locations.forms.import.nofile",
              "This is the log of an automated import without an uploaded file"
            )}
          </Box>
        ) : (
          <FieldFileUploader
            name="file"
            route="import"
            id="file"
            deleteButtonGQL={dataImportFileDeleteMutationGQL}
            setActiveUploadCounter={setActiveUploadCounter}
            additionalDeleteData={{
              type: dataImportExportType,
            }}
            label={t(
              "module.locations.forms.import.field.label.csv",
              "CSV File"
            )}
            isRequired={yupIsFieldRequired("file", validationSchema)}
            onUpload={(data, formFunctions) => {
              setFile(data?.file as ApiFileProps | undefined);
              setParseResult(
                data?.initialParseResult as ImportParseResult | undefined
              );
              setJustDeleted(false);

              if (typeof onUpload === "function")
                onUpload.call(null, data, formFunctions);

              setShowMappingTable(true);
            }}
            canDelete={[
              DataImportStatus.ASSIGN,
              DataImportStatus.CREATED,
            ].includes(dataImportRead.status)}
            onDelete={() => {
              setParseResult(undefined);
              setValue("status", DataImportStatus.CREATED);

              const mapping = getValues("mapping");
              if (Array.isArray(mapping)) {
                mapping.forEach((_map, index) => {
                  setValue(`mapping-col-${index}`, undefined);
                });
              }
              setValue("mapping", []);
              setValue("log", []);
              setValue("warnings", []);
              setValue("errors", []);
              setValue("file", undefined);
              setJustDeleted(true);
              setShowMappingTable(false);
            }}
            connectWith={{
              dataImports: {
                connect: {
                  id: dataImportRead?.id,
                },
              },
            }}
            settings={{
              file,
              accept: ".csv, text/csv, text/plain",
              placeholder: t(
                "module.locations.forms.location.field.placeholder.csvfile",
                "Upload CSV"
              ),
            }}
          />
        )}
      </FieldRow>

      {errorValue === "" &&
        showMappingTable &&
        mapping &&
        !justDeleted &&
        Array.isArray(mapping) &&
        mapping.length > 0 && (
          <FieldRow>
            <Box w="100%">
              <Box w="100%">
                <b>
                  {t(
                    "module.locations.forms.import.mapping.title",
                    "CSV column(s) to database columns mapping"
                  )}
                </b>
                <Table.Root position="relative" mb="6" w="100%" mt="2">
                  <Table.Header>
                    <Table.Row>
                      <Table.ColumnHeader
                        pl="0"
                        borderColor="gray.300"
                        fontSize="md"
                        color="gray.800"
                      >
                        {t(
                          "module.locations.forms.import.mapping.columCSV",
                          "Header in CSV"
                        )}
                      </Table.ColumnHeader>
                      <Table.ColumnHeader
                        pl="0"
                        borderColor="gray.300"
                        fontSize="md"
                        color="gray.800"
                      >
                        {t(
                          "module.locations.forms.import.mapping.firstRow",
                          "Example (1st row in CSV)"
                        )}
                      </Table.ColumnHeader>

                      <Table.ColumnHeader
                        textAlign="center"
                        px="0"
                        borderColor="gray.300"
                        fontSize="md"
                        color="gray.800"
                        _last={{
                          position: "sticky",
                          right: 0,
                          p: 0,
                          "& > div": {
                            p: 4,
                            h: "100%",
                            bg: "rgba(255,255,255,0.9)",
                          },
                        }}
                      >
                        {t(
                          "module.locations.forms.import.mapping.columnInDb",
                          "Column in DB"
                        )}
                      </Table.ColumnHeader>
                    </Table.Row>
                  </Table.Header>
                  <Table.Body>
                    {mapping.map((col, index) => {
                      const isUndefined =
                        typeof getValues(`mapping-col-${index}`) ===
                        "undefined";

                      return (
                        // biome-ignore lint/suspicious/noArrayIndexKey: a column's position in the CSV is its identity and the list is never reordered
                        <Table.Row key={`col-${index}`}>
                          <Table.Cell
                            pl="0"
                            w="10%"
                            whiteSpace="nowrap"
                            verticalAlign="top"
                          >
                            {col.header}
                          </Table.Cell>
                          <Table.Cell pl="0" verticalAlign="top">
                            <chakra.pre fontSize="xs" whiteSpace="pre-wrap">
                              {col.row}
                            </chakra.pre>
                          </Table.Cell>
                          <Table.Cell px="0" w="33.33%" minW="250px">
                            {/* the awful isSubmitting hack forces a full rebuild of the select form field, it would alway jump back to the intitial defaultValue on form submit */}
                            {!isUndefined &&
                              data?.dataImportRead &&
                              !isSubmitting && (
                                <FieldSelect
                                  isRequired={yupIsFieldRequired(
                                    `mapping-col-${index}`,
                                    validationSchema
                                  )}
                                  name={`mapping-col-${index}`}
                                  id={`mapping-col-${index}`}
                                  label={`CSV ${index + 1}`}
                                  options={
                                    isIgnoredImportKey(col.match)
                                      ? ignoredOption(col.match)
                                      : options
                                  }
                                  isDisabled={
                                    isIgnoredImportKey(col.match) ||
                                    ![
                                      DataImportStatus.CREATED,
                                      DataImportStatus.ASSIGN,
                                    ].includes(dataImportRead.status)
                                  }
                                  settings={{
                                    defaultValue: getValues(
                                      `mapping-col-${index}`
                                    ),
                                    hideLabel: true,
                                  }}
                                />
                              )}
                            {!isUndefined && (!data || isSubmitting) && (
                              <FieldSelect
                                isRequired={yupIsFieldRequired(
                                  `mapping-col-${index}`,
                                  validationSchema
                                )}
                                name={`mapping-col-${index}`}
                                id={`mapping-col-${index}`}
                                label={`CSV ${index + 1}`}
                                options={
                                  isIgnoredImportKey(col.match)
                                    ? ignoredOption(col.match)
                                    : options
                                }
                                isDisabled={
                                  isIgnoredImportKey(col.match) ||
                                  ![
                                    DataImportStatus.CREATED,
                                    DataImportStatus.ASSIGN,
                                  ].includes(dataImportRead.status)
                                }
                                settings={{
                                  defaultValue: getValues(
                                    `mapping-col-${index}`
                                  ),
                                  hideLabel: true,
                                }}
                              />
                            )}
                          </Table.Cell>
                        </Table.Row>
                      );
                    })}
                  </Table.Body>
                </Table.Root>
              </Box>
            </Box>
          </FieldRow>
        )}

      {errorList && !justDeleted && !isProcessing && (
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

      {warningList && !justDeleted && !isProcessing && (
        <FieldRow>
          <Box w="100%">
            <Box w="100%">
              <b>{t("module.locations.forms.import.warnings", "Warnings")}</b>
              <IconButton
                onClick={clipboardWarnings.copy}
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
                color="orange.600"
                border="1px solid"
                borderColor="gray.400"
                borderRadius="md"
                p="3"
                px="6"
              >
                <List.Root as="ol">{warningList}</List.Root>
              </Box>
            </Box>
          </Box>
        </FieldRow>
      )}

      {logList && !justDeleted && !isProcessing && (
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
    </>
  );
};
