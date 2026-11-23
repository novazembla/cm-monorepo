import { useState, useRef, useEffect } from "react";
import { useTranslation } from "react-i18next";
import {
  taxonomiesQueryGQL,
  taxonomyDeleteMutationGQL,
} from "@culturemap/core";
import { useQuery } from "@apollo/client/react";

import {
  ModuleSubNav,
  ButtonListElement,
  ModulePage,
} from "~/components/modules";

import { moduleRootPath, multiLangFields } from "./moduleConfig";
import {
  useDeleteByIdButton,
  useAuthentication,
  useLocalStorage,
  useTypedSelector,
} from "~/hooks";
import { listRows } from "~/utils";

import {
  AdminTable,
  AdminTableColumn,
  AdminTableState,
  adminTableCreateQueryVariables,
  adminTableCreateNewTableState,
  AdminTableActionCell,
  AdminTableMultiLangCell,
  AdminTableSortBy,
} from "~/components/ui";
import { config } from "~/config";

const intitalTableState: AdminTableState = {
  pageIndex: 0,
  pageSize: config.defaultPageSize ?? 30,
  sortBy: [],
  filterKeyword: "",
  statusFilter: [],
  taxFilter: [],
  and: false,
};

let refetchPageIndex: number | undefined = undefined;

const Index = () => {
  const { t, i18n } = useTranslation();
  const [appUser] = useAuthentication();
  const [tableState, setTableState] = useLocalStorage(
    `${moduleRootPath}/Index`,
    intitalTableState
  );

  const [isRefetching, setIsRefetching] = useState(false);

  const previousRoute = useTypedSelector(({router}) => router.router.previous);

  const [isTableStateReset, setIsTableStateReset] = useState(false);
  useEffect(() => {
    if (previousRoute?.indexOf(moduleRootPath) === -1 && !isTableStateReset) {
      setTableState(intitalTableState);
      setIsTableStateReset(true);
    }
  }, [previousRoute, setTableState, setIsTableStateReset, isTableStateReset]);

  const { loading, error, data, previousData, refetch } = useQuery<any>(taxonomiesQueryGQL, {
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

  const [adminTableDeleteButtonOnClick, DeleteAlertDialog, isDeleteError] =
    useDeleteByIdButton(
      taxonomyDeleteMutationGQL,
      () => {
        refetch(tableState);
      },
      {
        requireTextualConfirmation: true,
      }
    );

  const breadcrumb = [
    {
      path: moduleRootPath,
      title: t("module.taxonomies.title", "Taxonomies"),
    },
  ];

  const buttonList: ButtonListElement[] = [
    {
      type: "navigation",
      to: `${moduleRootPath}/create`,
      label: t("module.taxonomies.button.create", "Add new taxonomy"),
      userCan: "taxCreate",
    },
  ];

  // columns need to be a ref!
  const { current: AdminTableColumns } = useRef([
    {
      header: t("tablae.label.id", "Id"),
      accessorKey: "id",
    } as AdminTableColumn,
    {
      cell: AdminTableMultiLangCell,
      header: t("tablae.label.name", "Name"),
      accessorKey: "name",
    } as AdminTableColumn,
    {
      cell: AdminTableMultiLangCell,
      header: t("tablae.label.slug", "Slug"),
      accessorKey: "slug",
    } as AdminTableColumn,
    {
      header: t("taxonomies.fields.label.termCount", "Number of terms"),
      accessorKey: "termCount",
      enableSorting: false,
      meta: {
        isNumeric: true,
      },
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
        canEdit: (cell, appUser) => appUser?.can("taxUpdate"),
        editPath: `${moduleRootPath}/update/:id`,
        editButtonLabel: t("module.taxonomies.button.edit", "Edit taxonomy"),
        // editButtonComponent: undefined,

        showView: true,
        canView: (cell, appUser) => appUser?.can("taxUpdate"),
        viewPath: `${moduleRootPath}/:id/terms`,
        viewButtonLabel: t(
          "module.taxonomies.button.view",
          "View taxonomy terms"
        ),
        // viewButtonComponent: undefined,

        showDelete: true,
        canDelete: (cell, appUser) => {
          return (
            appUser?.can("taxDelete") &&
            (cell as any).row.original.termCount === 0
          );
        },
        deleteButtonLabel: t(
          "module.taxonomies.button.delete",
          "Delete taxonomy"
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
    filterKeyword: string
  ) => {
    refetchPageIndex = undefined;

    const [newTableState, doRefetch, newPageIndex] =
      adminTableCreateNewTableState(
        tableState,
        pageIndex,
        pageSize,
        sortBy,
        filterKeyword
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

  const { rows: tableRows, totalCount: tableTotalCount } = listRows(
    data,
    previousData,
    loading,
    "taxonomies",
    "taxonomies"
  );

  const tablePageCount =
    tableTotalCount > 0
      ? Math.ceil(
          tableTotalCount /
            tableState.pageSize
        )
      : 0;

  return (
    <>
      <ModuleSubNav breadcrumb={breadcrumb} buttonList={buttonList} />
      <ModulePage
        isLoading={loading && !data && !previousData}
        isError={!!error || !!isDeleteError}
      >
        <AdminTable
          columns={AdminTableColumns}
          isLoading={loading}
          showFilter={false}
          showKeywordSearch={true}
          {...{
            tableTotalCount,
            tablePageCount,
            isRefetching,
            onFetchData,
            refetchPageIndex,
          }}
          data={tableRows}
          intitalTableState={tableState}
        />
      </ModulePage>
      {DeleteAlertDialog}
    </>
  );
};
export default Index;
