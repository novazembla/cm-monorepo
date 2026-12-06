import { useState, useRef, useEffect, useCallback } from "react";
import { importAccessRules } from "~/config/moduleaccessrules";
import { useTranslation } from "react-i18next";
import {
  eventDeleteMutationGQL,
  eventDuplicateMutationGQL,
  PublishStatus,
} from "@culturemap/core";
import { gql } from "@apollo/client";
import { useMutation, useQuery } from "@apollo/client/react";
import { useForm, FormProvider, type FieldValues } from "react-hook-form";
import { yupResolver } from "@hookform/resolvers/yup";

import {
  ModuleSubNav,
  type ButtonListElement,
  ModulePage,
} from "~/components/modules";

import { moduleRootPath, multiLangFields } from "./moduleConfig";
import {
  useDeleteByIdButton,
  useAuthentication,
  useLocalStorage,
  useTypedSelector,
  useSuccessfullySavedToast,
  useAppToast,
  useRouter,
} from "~/hooks";
import { listRows } from "~/utils";
import { withGraphQLErrors } from "~/utils/mutationResult";
import { getMultilangValue } from "~/utils/translationHelper";

import { useDataExportCreateMutation } from "./hooks";
import { ModuleDataExportCreateSchema } from "./forms";
import { FieldInput, FieldRow, TextErrorMessage } from "~/components/forms";
import {
  AdminTable,
  type AdminTableCellProps,
  type AdminTableColumn,
  type AdminTableRow,
  type AdminTableState,
  adminTableCreateQueryVariables,
  adminTableCreateNewTableState,
  AdminTableActionCell,
  AdminTableMultiLangCell,
  AdminTablePublishStatusCell,
  AdminTableDateCell,
  type AdminTableSortBy,
  OwnerImageCell,
  ConfirmDialog,
} from "~/components/ui";
import { config } from "~/config";
import type { TaxonomyQueryResult } from "~/types/gql";
import type { AuthenticatedAppUser } from "@culturemap/core";
import { AlertEmailVerification } from "~/components/housekeeping";
import { chakra, Button, Box, Flex, Separator } from "@chakra-ui/react";

const eventsQueryGQL = gql`
  query events($where: JSON, $orderBy: JSON, $pageIndex: Int, $pageSize: Int) {
    events(
      where: $where
      orderBy: $orderBy
      pageIndex: $pageIndex
      pageSize: $pageSize
    ) {
      events {
        id
        ownerId
        owner {
          id
          firstName
          lastName
        }
        heroImage {
          id
        }
        title
        slug
        status
        description
        isFree
        isImported
        meta
        updatedAt
        firstEventDate
        dates {
          id
          date
          begin
          end
        }
      }
      totalCount
    }
    moduleTaxonomies(key: "event") {
      id
      name
      slug
      isRequired
      collectPrimaryTerm
      terms {
        id
        slug
        name
      }
    }
  }
`;

const intitalTableState: AdminTableState = {
  pageIndex: 0,
  pageSize: config.defaultPageSize ?? 30,
  sortBy: [
    {
      id: "updatedAt",
      desc: true,
    },
  ],
  filterKeyword: "",
  statusFilter: [],
  taxFilter: [],
  and: false,
};

// A calendar day in Berlin time, written like the date fields: dd.MM.yy in German, dd/MM/yy
// in English. Events without dates have no first date and show nothing.
const AdminTableFirstDateCell = (cell: AdminTableCellProps) => {
  const { i18n } = useTranslation();
  const value = cell.getValue();
  if (!value) return null;
  const date = new Date(value as string);
  if (Number.isNaN(date.getTime())) return null;

  return (
    <>
      {new Intl.DateTimeFormat(i18n.language === "de" ? "de-DE" : "en-GB", {
        day: "2-digit",
        month: "2-digit",
        year: "2-digit",
        timeZone: "Europe/Berlin",
      }).format(date)}
    </>
  );
};

// Whoever may edit an event may also duplicate it.
const canEditEvent = (
  cell: { row: { original: AdminTableRow } },
  appUser: AuthenticatedAppUser
) =>
  appUser?.can("eventUpdate") ||
  (appUser.can("eventUpdateOwn") &&
    appUser.id === cell?.row?.original?.ownerId);

let refetchPageIndex: number | undefined;

type EventsQueryResult = TaxonomyQueryResult & {
  events: { events: AdminTableRow[]; totalCount: number };
};

const statusFilter = [
  PublishStatus.DRAFT,
  PublishStatus.FORREVIEW,
  PublishStatus.IMPORTED,
  PublishStatus.IMPORTEDWARNINGS,
  PublishStatus.PUBLISHED,
  PublishStatus.REJECTED,
  PublishStatus.TRASHED,
];

export const EventsIndex = () => {
  const { t, i18n } = useTranslation();
  const [appUser] = useAuthentication();
  const [hasFormError, setHasFormError] = useState(false);
  const successToast = useSuccessfullySavedToast();
  const router = useRouter();

  // The key changes whenever the default sort changes, so a state saved under an earlier key,
  // which may still hold the old default (first date), is ignored once.
  const [tableState, setTableState] = useLocalStorage(
    `${moduleRootPath}/Index/lastUpdateSort`,
    intitalTableState
  );

  const [isRefetching, setIsRefetching] = useState(false);

  const [firstMutation] = useDataExportCreateMutation();

  const previousRoute = useTypedSelector(
    ({ router }) => router.router.previous
  );

  const formMethods = useForm<FieldValues>({
    mode: "onTouched",
    defaultValues: {
      ...Object.fromEntries(
        tableState.statusFilter.map((s: PublishStatus) => [
          `filter_status_${s}`,
          true,
        ])
      ),
      ...Object.fromEntries(
        tableState.taxFilter.map((t: number) => [`tax_${t}`, true])
      ),
      and: !!tableState.and,
    },
    resolver: yupResolver(ModuleDataExportCreateSchema),
  });

  const { getValues, reset, handleSubmit } = formMethods;

  const resetFilter = useCallback(() => {
    reset({
      ...Object.fromEntries(
        statusFilter.map((s) => [
          `filter_status_${s}`,
          intitalTableState.statusFilter.includes(s),
        ])
      ),
      ...Object.fromEntries(
        intitalTableState.taxFilter.map((t) => [`tax_${t}`, true])
      ),
      and: !!intitalTableState.and,
    });
  }, [reset]);

  const [isTableStateReset, setIsTableStateReset] = useState(false);
  useEffect(() => {
    if (previousRoute?.indexOf(moduleRootPath) === -1 && !isTableStateReset) {
      setTableState(intitalTableState);
      resetFilter();

      setIsTableStateReset(true);
    }
  }, [previousRoute, setTableState, isTableStateReset, resetFilter]);

  const { loading, error, data, previousData, refetch } =
    useQuery<EventsQueryResult>(eventsQueryGQL, {
      notifyOnNetworkStatusChange: true,
      variables: adminTableCreateQueryVariables(
        tableState,
        multiLangFields,
        i18n.language,
        config.activeLanguages
      ),
    });

  // the refetch indicator ends when the list query settles, with rows or with an error
  useEffect(() => {
    if (!loading) setIsRefetching(false);
  }, [loading]);

  const [
    adminTableDeleteButtonOnClick,
    DeleteAlertDialog,
    ,
    { deleteErrorMessage },
  ] = useDeleteByIdButton(
    eventDeleteMutationGQL,
    () => {
      refetch();
    },
    {
      requireTextualConfirmation: true,
    }
  );

  const [duplicateTarget, setDuplicateTarget] = useState<
    | { id: number; title: Record<string, string> | string | undefined }
    | undefined
  >();
  const [isDuplicating, setIsDuplicating] = useState(false);
  const [isDuplicateError, setIsDuplicateError] = useState(false);
  // a second click on Yes must not start a second copy, also before the next render
  const isDuplicatingRef = useRef(false);
  const [duplicateMutation] = useMutation<
    { eventDuplicate: { id: number } },
    { id: number }
  >(eventDuplicateMutationGQL);
  const duplicatedToast = useAppToast(
    t("toast.title.success", "Success!"),
    t("toast.info.eventduplicated", "Event duplicated"),
    "success"
  );

  const onDuplicateYes = async () => {
    if (!duplicateTarget || isDuplicatingRef.current) return;
    isDuplicatingRef.current = true;
    setIsDuplicating(true);
    setIsDuplicateError(false);
    try {
      const { data, errors } = withGraphQLErrors(
        await duplicateMutation({ variables: { id: duplicateTarget.id } })
      );
      const newId = data?.eventDuplicate?.id;
      if (!errors && newId) {
        setDuplicateTarget(undefined);
        duplicatedToast();
        router.push(`${moduleRootPath}/update/${newId}`);
      } else {
        setIsDuplicateError(true);
        setDuplicateTarget(undefined);
      }
    } catch (err) {
      setIsDuplicateError(true);
      setDuplicateTarget(undefined);
    } finally {
      isDuplicatingRef.current = false;
      setIsDuplicating(false);
    }
  };

  const breadcrumb = [
    {
      path: moduleRootPath,
      title: t("module.events.title", "Events"),
    },
  ];

  const buttonList: ButtonListElement[] = [
    {
      type: "navigation",
      to: `${moduleRootPath}/create`,
      label: t("module.events.button.create", "Add new event"),
      userCan: "eventCreate",
    },
    {
      type: "navigation",
      to: `${moduleRootPath}/import`,
      label: t("module.locations.menuitem.imports", "Imports"),
      ...importAccessRules("event"),
    },
    {
      type: "navigation",
      to: `${moduleRootPath}/exports`,
      label: t("module.locations.menuitem.exports", "Exports"),
      userCan: "locationCreate",
    },
  ];

  // columns need to be a ref!
  const { current: AdminTableColumns } = useRef([
    {
      header: t("table.label.id", "Id"),
      accessorKey: "id",
    } as AdminTableColumn,
    {
      cell: AdminTableMultiLangCell,
      header: t("table.label.title", "Title"),
      accessorKey: "title",
    } as AdminTableColumn,
    {
      cell: AdminTablePublishStatusCell,
      header: t("table.label.status", "status"),
      accessorKey: "status",
    } as AdminTableColumn,
    {
      cell: AdminTableFirstDateCell,
      header: t("table.label.firstDate", "First date"),
      accessorKey: "firstEventDate",
    } as AdminTableColumn,
    {
      cell: OwnerImageCell,
      header: t("table.label.ownerHero", "Author/Hero"),
      accessorKey: "owner",
      enableSorting: false,
    } as AdminTableColumn,
    {
      cell: AdminTableDateCell,
      header: t("table.label.lastUpdate", "Last update"),
      accessorKey: "updatedAt",
    } as AdminTableColumn,
    {
      id: "actions",
      cell: AdminTableActionCell,
      header: t("table.label.actions", "Actions"),
      meta: {
        isStickyToTheRight: true,
        isCentered: true,
        appUser,
        showEdit: true,
        canEdit: canEditEvent,
        editPath: `${moduleRootPath}/update/:id`,
        editButtonLabel: t("module.events.button.edit", "Edit event"),
        // editButtonComponent: undefined,

        showDelete: true,
        canDelete: (cell, appUser) =>
          appUser?.can("eventDelete") ||
          (appUser.can("eventDeleteOwn") &&
            appUser.id === cell?.row?.original?.ownerId),
        deleteButtonLabel: t("module.events.button.delete", "Delete event"),
        // deleteButtonComponent?: React.FC<any>;

        deleteButtonOnClick: (cell) => {
          // a new delete starts without the error of the last duplicate
          setIsDuplicateError(false);
          adminTableDeleteButtonOnClick(cell?.row?.original?.id ?? 0);
        },

        showDuplicate: true,
        canDuplicate: canEditEvent,
        duplicateButtonLabel: t(
          "module.events.button.duplicate",
          "Duplicate event"
        ),
        duplicateButtonOnClick: (cell) => {
          // a new duplicate starts without the error of the last one
          setIsDuplicateError(false);
          setDuplicateTarget({
            id: cell?.row?.original?.id ?? 0,
            title: cell?.row?.original?.title,
          });
        },
      },
    } as AdminTableColumn,
  ]);

  const onFetchData = (
    pageIndex: number,
    pageSize: number,
    sortBy: AdminTableSortBy,
    filterKeyword: string
  ) => {
    refetchPageIndex = undefined;

    const [newTableState, doRefetch, newPageIndex] =
      adminTableCreateNewTableState(
        tableState,
        pageIndex,
        pageSize,
        sortBy,
        filterKeyword,
        getValues()
      );

    if (doRefetch) {
      refetchPageIndex = pageIndex !== newPageIndex ? newPageIndex : undefined;

      setIsRefetching(true);

      refetch(
        adminTableCreateQueryVariables(
          newTableState,
          multiLangFields,
          i18n.language,
          config.activeLanguages
        )
      );

      setTableState(newTableState);
    }

    return doRefetch;
  };

  const onSubmit = async (newData: FieldValues) => {
    setHasFormError(false);

    try {
      if (appUser) {
        // an export contains every match: only the filter and the sort order are stored, not the list's paging
        const {
          pageIndex: _pageIndex,
          pageSize: _pageSize,
          ...meta
        } = adminTableCreateQueryVariables(
          tableState,
          multiLangFields,
          i18n.language,
          config.activeLanguages
        );
        const mutationResults = await firstMutation({
          title: newData.title,
          lang: i18n.language,
          type: "event",
          meta,
        });

        if (!mutationResults.errors) {
          successToast();
        } else {
          setHasFormError(true);
        }
      } else {
        setHasFormError(true);
      }
    } catch (err) {
      setHasFormError(true);
    }
  };

  const { rows: tableRows, totalCount: tableTotalCount } =
    listRows<AdminTableRow>(data, previousData, loading, "events", "events");

  const tablePageCount =
    tableTotalCount > 0 ? Math.ceil(tableTotalCount / tableState.pageSize) : 0;

  return (
    <>
      <AlertEmailVerification />
      <ModuleSubNav breadcrumb={breadcrumb} buttonList={buttonList} />
      <ModulePage
        isLoading={loading && !data && !previousData}
        isError={!!error}
      >
        {/* one write error at most: the newest action's */}
        {isDuplicateError ? (
          <TextErrorMessage error="general.writeerror.desc" />
        ) : (
          deleteErrorMessage
        )}
        <FormProvider {...formMethods}>
          <form noValidate onSubmit={handleSubmit(onSubmit)}>
            {hasFormError && (
              <>
                <TextErrorMessage error="general.writeerror.desc" />
                <Separator />
              </>
            )}
            <AdminTable
              columns={AdminTableColumns}
              isLoading={loading}
              showFilter={true}
              resetFilter={resetFilter}
              showKeywordSearch={true}
              {...{
                tableTotalCount,
                tablePageCount,
                isRefetching,
                onFetchData,
                refetchPageIndex,
              }}
              data={tableRows}
              statusFilter={statusFilter}
              taxonomies={data}
              intitalTableState={tableState}
              defaultTableState={intitalTableState}
            />
            <Separator mt="3" />
            <chakra.fieldset
              border="1px solid"
              borderColor="gray.400"
              p="2"
              borderRadius="md"
            >
              <legend>
                <chakra.span px="2">
                  {t("module.locations.export.create.label", "Export")}
                </chakra.span>
              </legend>
              <Box p="2">
                <FieldRow>
                  <Box>
                    {t(
                      "module.locations.export.introduction",
                      "Export all {{num}} items as .xlsx file",
                      {
                        num: tableTotalCount,
                      }
                    )}
                  </Box>
                </FieldRow>
                <FieldRow>
                  <FieldInput
                    id="title"
                    type="text"
                    name="title"
                    label={t(
                      "module.locations.export.field.label.exportName",
                      "Export Name"
                    )}
                    isRequired={true}
                    isDisabled={tableTotalCount === 0}
                    settings={{
                      placeholder: t(
                        "module.locations.export.field.placeholder.title",
                        "Short name to find your export in the export listing"
                      ),
                    }}
                  />
                </FieldRow>
                <FieldRow>
                  <Flex w="100%" justifyContent="flex-end">
                    <Button type="submit" disabled={tableTotalCount === 0}>
                      {t(
                        "module.locations.export.button.label.scheduleExport",
                        "Schedule export"
                      )}
                    </Button>
                  </Flex>
                </FieldRow>
              </Box>
            </chakra.fieldset>
          </form>
        </FormProvider>
      </ModulePage>
      {DeleteAlertDialog}
      <ConfirmDialog
        isOpen={!!duplicateTarget}
        isLoading={isDuplicating}
        title={t("module.events.duplicate.title", "Duplicate „{{title}}“?", {
          title: getMultilangValue(duplicateTarget?.title ?? ""),
        })}
        onNo={() => {
          if (!isDuplicatingRef.current) setDuplicateTarget(undefined);
        }}
        onYes={onDuplicateYes}
      />
    </>
  );
};
