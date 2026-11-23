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
  ButtonListElement,
  ModulePage,
} from "~/components/modules";

import { moduleRootPath, dataImportExportType } from "./moduleConfig";
import {
  useDeleteByIdButton,
  useAuthentication,
  useLocalStorage,
  useTypedSelector,
} from "~/hooks";

import { Badge } from "@chakra-ui/react";

import {
  AdminTable,
  AdminTableColumn,
  AdminTableState,
  adminTableCreateQueryVariables,
  adminTableCreateNewTableState,
  AdminTableActionCell,
  AdminTableDateCell,
} from "~/components/ui";
import { config } from "~/config";
import { SortingRule, Cell } from "react-table";

export const AdminTableDataExportStatusCell = (cell: Cell) => {
  const { t } = useTranslation();
  let color = "gray";
  const variant = "subtle";
  let label = t("publish.status.unknown", "Unknown");

  if (cell.value === DataExportStatus.CREATED) {
    color = "orange";
    label = t("import.status.created", "Created");
  }

  if (cell.value === DataExportStatus.PROCESS) {
    color = "cyan";
    label = t("import.status.scheduled", "Scheduled");
  }

  if (cell.value === DataExportStatus.PROCESSING) {
    color = "cyan";
    label = t("import.status.processing", "Processing");
  }

  if (cell.value === DataExportStatus.PROCESSED) {
    color = "green";
    label = t("import.status.published", "Processed");
  }

  if (cell.value === DataExportStatus.ERROR) {
    color = "red";
    label = t("import.status.error", "Error");
  }

  if (cell.value === DataExportStatus.DELETED) {
    color = "red";
    label = t("import.status.trashed", "Trashed");
  }

  return (
    <Badge
      minW="8rem"
      variant={variant}
      textAlign="center"
      colorPalette={color}
      p="2"
      borderRadius="lg"
    >
      {label}
    </Badge>
  );
};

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

let refetchDataCache: any[] = [];
let refetchTotalCount = 0;
let refetchPageIndex: number | undefined = undefined;

const DataExports = () => {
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
  }, [previousRoute, setTableState, setIsTableStateReset, isTableStateReset]);
  const { loading, error, data, previousData, refetch } = useQuery<any>(
    dataExportsQueryGQL,
    {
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
    }
  );

  // the refetch indicator ends when the list query settles, with rows or with an error
  useEffect(() => {
    if (!loading) setIsRefetching(false);
  }, [loading]);

  const [adminTableDeleteButtonOnClick, DeleteAlertDialog, isDeleteError] =
    useDeleteByIdButton(
      dataExportDeleteMutationGQL,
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
      Header: t("table.label.id", "Id"),
      accessor: "id",
    } as AdminTableColumn,
    {
      Cell: AdminTableDateCell,
      Header: t("table.label.lastUpdate", "Last update"),
      accessor: "updatedAt",
    } as AdminTableColumn,
    {
      Cell: AdminTableDataExportStatusCell,
      Header: t("table.label.status", "status"),
      accessor: "status",
    } as AdminTableColumn,
    {
      Header: t("table.label.title", "Title"),
      accessor: "title",
    } as AdminTableColumn,
    {
      Cell: AdminTableActionCell,
      Header: t("table.label.actions", "Actions"),
      isStickyToTheRight: true,

      isCentered: true,
      appUser,

      showView: true,
      canView: (cell, appUser) =>
        appUser?.can("locationUpdate") ||
        (appUser.can("locationUpdateOwn") &&
          appUser.id === (cell?.row?.original as any)?.ownerId),
      viewPath: `${moduleRootPath}/export/:id`,
      viewButtonLabel: t("module.locations.exports.button.view", "View import"),

      showDelete: true,
      canDelete: (cell, appUser) => {
        return (
          (appUser?.can("locationDelete") ||
            (appUser.can("locationDeleteOwn") &&
              appUser.id === (cell?.row?.original as any)?.ownerId)) &&
          (cell?.row?.original as any).status !== DataExportStatus.PROCESSING
        );
      },

      deleteButtonLabel: t(
        "module.locations.import.button.delete",
        "Delete import"
      ),
      // deleteButtonComponent?: React.FC<any>;

      deleteButtonOnClick: (cell) => {
        adminTableDeleteButtonOnClick(cell?.row?.values?.id ?? 0);
      },
    } as AdminTableColumn,
  ]);

  const onFetchData = (
    pageIndex: number,
    pageSize: number,
    sortBy: SortingRule<Record<string, unknown>>[],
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
      refetchDataCache = data?.dataExports?.dataExports ?? [];
      refetchTotalCount = data?.dataExports?.totalCount ?? 0;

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

  const tableTotalCount = data?.dataExports?.totalCount ?? refetchTotalCount;

  const tablePageCount =
    tableTotalCount > 0
      ? Math.ceil(
          (data?.dataExports?.totalCount ?? refetchTotalCount) /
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
          data={
            isRefetching
              ? refetchDataCache
              : (data?.dataExports?.dataExports ?? [])
          }
          intitalTableState={tableState}
        />
      </ModulePage>
      {DeleteAlertDialog}
    </>
  );
};
export default DataExports;
