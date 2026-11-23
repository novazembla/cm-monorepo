import { useState, useRef, useEffect } from "react";
import { useTranslation } from "react-i18next";
import {
  importsQueryGQL,
  dataImportDeleteMutationGQL,
  DataImportStatus,
} from "@culturemap/core";
import { useQuery } from "@apollo/client/react";

import {
  ModuleSubNav,
  ButtonListElement,
  ModulePage,
} from "~/components/modules";

import {
  moduleRootPath,
  dataImportExportType,
} from "./moduleConfig";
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
  AdminTableDataImportStatusCell,
  AdminTableDateCell,
  AdminTableWarningsCountCell,
  AdminTableErrorsCountCell,
  AdminTableSortBy,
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

let refetchPageIndex: number | undefined = undefined;

const Import = () => {
  const { t, i18n } = useTranslation();
  const [appUser] = useAuthentication();
  const [tableState, setTableState] = useLocalStorage(
    `${moduleRootPath}/Import`,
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
  }, [previousRoute, setTableState, setIsTableStateReset, isTableStateReset]);
  const { loading, error, data, previousData, refetch } = useQuery<any>(importsQueryGQL, {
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

  const [adminTableDeleteButtonOnClick, DeleteAlertDialog, isDeleteError] =
    useDeleteByIdButton(
      dataImportDeleteMutationGQL,
      () => {
        refetch(tableState);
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
      title: t("module.locations.menuitem.imports", "Imports"),
    },
  ];

  const buttonList: ButtonListElement[] = [
    {
      type: "back",
      to: moduleRootPath,
      label: t("module.button.back", "Go back"),
      userCan: "locationRead",
    },
    {
      type: "navigation",
      to: `${moduleRootPath}/import/create`,
      label: t("module.locations.import.button.create", "New import"),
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
      cell: AdminTableDateCell,
      header: t("table.label.lastUpdate", "Last update"),
      accessorKey: "updatedAt",
    } as AdminTableColumn,
    {
      cell: AdminTableDataImportStatusCell,
      header: t("table.label.status", "status"),
      accessorKey: "status",
    } as AdminTableColumn,
    {
      header: t("table.label.title", "Title"),
      accessorKey: "title",
    } as AdminTableColumn,
    {
      cell: AdminTableErrorsCountCell,
      header: t("table.label.errors", "Errors"),
      accessorKey: "errors",
    } as AdminTableColumn,
    {
      cell: AdminTableWarningsCountCell,
      header: t("table.label.warnings", "Warnings"),
      accessorKey: "warnings",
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
        canEdit: (cell, appUser) => appUser?.can("locationUpdate"),
        editPath: `${moduleRootPath}/import/:id`,
        editButtonLabel: t(
          "module.locations.import.button.edit",
          "Edit import"
        ),
        // editButtonComponent: undefined,

        showDelete: true,
        canDelete: (cell, appUser) => {
          return (
            (appUser?.can("locationDelete") ||
              (appUser.can("locationDeleteOwn") &&
                appUser.id === (cell?.row?.original as any)?.ownerId)) &&
            (cell?.row?.original as any).status !== DataImportStatus.PROCESSING
          );
        },
        deleteButtonLabel: t(
          "module.locations.import.button.delete",
          "Delete import"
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

  const { rows: tableRows, totalCount: tableTotalCount } = listRows(
    data,
    previousData,
    loading,
    "dataImports",
    "dataImports"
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
export default Import;
