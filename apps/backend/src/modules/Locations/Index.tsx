import { useState, useRef, useEffect, useCallback } from "react";
import { importAccessRules } from "~/config/moduleaccessrules";
import { useTranslation } from "react-i18next";
import { locationDeleteMutationGQL, PublishStatus } from "@culturemap/core";
import { gql } from "@apollo/client";
import { useQuery } from "@apollo/client/react";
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
} from "~/hooks";
import { listRows } from "~/utils";

import { FieldInput, FieldRow, TextErrorMessage } from "~/components/forms";

import { useDataExportCreateMutation } from "./hooks";
import { ModuleDataExportCreateSchema } from "./forms";

import {
  AdminTable,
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
} from "~/components/ui";
import { config } from "~/config";
import type { TaxonomyQueryResult } from "~/types/gql";
import { chakra, Button, Box, Flex, Separator } from "@chakra-ui/react";

const locationsQueryGQL = gql`
  query locations(
    $where: JSON
    $orderBy: JSON
    $pageIndex: Int
    $pageSize: Int
  ) {
    locations(
      where: $where
      orderBy: $orderBy
      pageIndex: $pageIndex
      pageSize: $pageSize
    ) {
      locations {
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
        updatedAt
      }
      totalCount
    }
    moduleTaxonomies(key: "location") {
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

let refetchPageIndex: number | undefined;

type LocationsQueryResult = TaxonomyQueryResult & {
  locations: { locations: AdminTableRow[]; totalCount: number };
};

const statusFilter = [
  PublishStatus.DRAFT,
  PublishStatus.FORREVIEW,
  PublishStatus.IMPORTED,
  PublishStatus.IMPORTEDWARNINGS,
  PublishStatus.SUGGESTION,
  PublishStatus.PUBLISHED,
  PublishStatus.REJECTED,
  PublishStatus.TRASHED,
];

export const LocationsIndex = () => {
  const { t, i18n } = useTranslation();
  const [appUser] = useAuthentication();
  const [hasFormError, setHasFormError] = useState(false);
  const successToast = useSuccessfullySavedToast();
  const [tableState, setTableState] = useLocalStorage(
    `${moduleRootPath}/Index`,
    intitalTableState
  );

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
      title: undefined,
    },
    resolver: yupResolver(ModuleDataExportCreateSchema),
  });

  const { getValues, reset, handleSubmit } = formMethods;

  const [isTableStateReset, setIsTableStateReset] = useState(false);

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

  useEffect(() => {
    if (previousRoute?.indexOf(moduleRootPath) === -1 && !isTableStateReset) {
      setTableState(intitalTableState);
      resetFilter();
      setIsTableStateReset(true);
    }
  }, [previousRoute, setTableState, isTableStateReset, resetFilter]);

  const [isRefetching, setIsRefetching] = useState(false);

  const { loading, error, data, previousData, refetch } =
    useQuery<LocationsQueryResult>(locationsQueryGQL, {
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
    locationDeleteMutationGQL,
    () => {
      refetch();
    },
    {
      requireTextualConfirmation: true,
    }
  );

  const breadcrumb = [
    {
      path: moduleRootPath,
      title: t("module.locations.title", "Locations"),
    },
  ];

  const buttonList: ButtonListElement[] = [
    {
      type: "navigation",
      to: `${moduleRootPath}/create`,
      label: t("module.locations.button.create", "Add new location"),
      userCan: "locationCreate",
    },
    {
      type: "navigation",
      to: `${moduleRootPath}/import`,
      label: t("module.locations.menuitem.imports", "Imports"),
      ...importAccessRules("location"),
    },
    {
      type: "navigation",
      to: `${moduleRootPath}/exports`,
      label: t("module.locations.menuitem.exports", "Exports"),
      userCan: "locationCreate",
    },
  ];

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
        canEdit: (cell, appUser) =>
          appUser?.can("locationUpdate") ||
          (appUser.can("locationUpdateOwn") &&
            appUser.id === cell?.row?.original?.ownerId),
        editPath: `${moduleRootPath}/update/:id`,
        editButtonLabel: t("module.locations.button.edit", "Edit location"),
        // editButtonComponent: undefined,

        showDelete: true,
        canDelete: (cell, appUser) =>
          appUser?.can("locationDelete") ||
          (appUser.can("locationDeleteOwn") &&
            appUser.id === cell?.row?.original?.ownerId),
        deleteButtonLabel: t(
          "module.locations.button.delete",
          "Delete location"
        ),
        // deleteButtonComponent?: React.FC<any>;

        deleteButtonOnClick: (cell) => {
          adminTableDeleteButtonOnClick(cell?.row?.original?.id ?? 0);
        },
      },
    } as AdminTableColumn,
  ]);

  const onFetchData = (
    pageIndex: number,
    pageSize: number,
    sortBy: AdminTableSortBy,
    filterKeyword: string,
    forceRefetch?: boolean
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

    if (doRefetch || forceRefetch) {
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

  const { rows: tableRows, totalCount: tableTotalCount } =
    listRows<AdminTableRow>(
      data,
      previousData,
      loading,
      "locations",
      "locations"
    );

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
          type: "location",
          meta,
        });

        if (!mutationResults.errors) {
          reset({
            title: "",
          });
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

  const tablePageCount =
    tableTotalCount > 0 ? Math.ceil(tableTotalCount / tableState.pageSize) : 0;

  return (
    <>
      <ModuleSubNav breadcrumb={breadcrumb} buttonList={buttonList} />
      <ModulePage
        isLoading={loading && !data && !previousData}
        isError={!!error}
      >
        {deleteErrorMessage}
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
              showKeywordSearch={true}
              resetFilter={resetFilter}
              {...{
                tableTotalCount,
                tablePageCount,
                isRefetching,
                onFetchData,
                refetchPageIndex,
              }}
              statusFilter={statusFilter}
              data={tableRows}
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
    </>
  );
};
