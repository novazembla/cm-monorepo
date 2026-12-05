import { useState, useRef, useEffect } from "react";
import { useTranslation } from "react-i18next";
import {
  dataExportsQueryGQL,
  dataExportDeleteMutationGQL,
  DataExportStatus,
} from "@culturemap/core";
import { useQuery } from "@apollo/client/react";

import {
  ModuleSubNav,
  type ButtonListElement,
  ModulePage,
} from "~/components/modules";

import { moduleRootPath, dataImportExportType } from "./moduleConfig";
import {
  useDeleteByIdButton,
  useAuthentication,
  useLocalStorage,
  useTypedSelector,
} from "~/hooks";
import { listRows } from "~/utils";

import {
  AdminTable,
  type AdminTableColumn,
  type AdminTableRow,
  type AdminTableState,
  adminTableCreateQueryVariables,
  adminTableCreateNewTableState,
  AdminTableActionCell,
  AdminTableDateCell,
  type AdminTableSortBy,
  AdminTableDataExportStatusCell,
} from "~/components/ui";
import { config } from "~/config";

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

type DataExportsQueryResult = {
  dataExports: { dataExports: AdminTableRow[]; totalCount: number };
};

export const LocationsDataExports = () => {
  const { t, i18n } = useTranslation();
  const [appUser] = useAuthentication();
  const [tableState, setTableState] = useLocalStorage(
    `${moduleRootPath}/DataExport`,
    intitalTableState
  );

  const [isRefetching, setIsRefetching] = useState(false);

  const previousRoute = useTypedSelector(
    ({ router }) => router.router.previous
  );

  const [isTableStateReset, setIsTableStateReset] = useState(false);
  useEffect(() => {
    if (previousRoute?.indexOf(moduleRootPath) === -1 && !isTableStateReset) {
      setTableState(intitalTableState);
      setIsTableStateReset(true);
    }
  }, [previousRoute, setTableState, isTableStateReset]);
  const { loading, error, data, previousData, refetch } =
    useQuery<DataExportsQueryResult>(dataExportsQueryGQL, {
      notifyOnNetworkStatusChange: true,
      variables: adminTableCreateQueryVariables(
        tableState,
        [],
        i18n.language,
        config.activeLanguages,
        {
          type: dataImportExportType,
        }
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
    dataExportDeleteMutationGQL,
    () => {
      refetch();
    },
    {
      requireTextualConfirmation: true,
      additionalDeleteData: {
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
      title: t("module.locations.menuitem.dataExports", "Exports"),
    },
  ];

  const buttonList: ButtonListElement[] = [
    {
      type: "back",
      to: moduleRootPath,
      label: t("module.button.back", "Go back"),
      userCan: "locationRead",
    },
  ];

  // columns need to be a ref!
  const { current: AdminTableColumns } = useRef([
    {
      header: t("table.label.id", "Id"),
      accessorKey: "id",
    } as AdminTableColumn,
    {
      cell: AdminTableDateCell,
      header: t("table.label.lastUpdate", "Last update"),
      accessorKey: "updatedAt",
    } as AdminTableColumn,
    {
      cell: AdminTableDataExportStatusCell,
      header: t("table.label.status", "status"),
      accessorKey: "status",
    } as AdminTableColumn,
    {
      header: t("table.label.title", "Title"),
      accessorKey: "title",
    } as AdminTableColumn,
    {
      id: "actions",
      cell: AdminTableActionCell,
      header: t("table.label.actions", "Actions"),
      meta: {
        isStickyToTheRight: true,
        isCentered: true,
        appUser,
        showView: true,
        // the own-export branch does not apply: a contributor's own export stays a disabled action
        canView: (_cell, appUser) => !!appUser?.can("locationUpdate"),
        viewPath: `${moduleRootPath}/export/:id`,
        viewButtonLabel: t(
          "module.locations.exports.button.view",
          "View export"
        ),
        showDelete: true,
        canDelete: (cell, appUser) => {
          return (
            (appUser?.can("locationDelete") ||
              (appUser.can("locationDeleteOwn") &&
                appUser.id === cell?.row?.original?.ownerId)) &&
            cell.row.original.status !== DataExportStatus.PROCESSING
          );
        },
        deleteButtonLabel: t(
          "module.locations.exports.button.delete",
          "Delete export"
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
          [],
          i18n.language,
          config.activeLanguages,
          {
            type: dataImportExportType,
          }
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
      "dataExports",
      "dataExports"
    );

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
        <AdminTable
          columns={AdminTableColumns}
          isLoading={loading}
          showFilter={false}
          showKeywordSearch={false}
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
