import { useState, useRef, useEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import {
  toursQueryGQL,
  tourDeleteMutationGQL,
  PublishStatus,
} from "@culturemap/core";
import { useQuery } from "@apollo/client/react";
import { useForm, FormProvider } from "react-hook-form";

import {
  ModuleSubNav,
  ButtonListElement,
  ModulePage,
} from "~/components/modules";

import { moduleRootPath, multiLangFieldsTour } from "./moduleConfig";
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
  AdminTablePublishStatusCell,
  AdminTableSortBy,
  OwnerImageCell,
} from "~/components/ui";
import { config } from "~/config";

const intitalTableState: AdminTableState = {
  pageIndex: 0,
  pageSize: config.defaultPageSize ?? 30,
  sortBy: [
    {
      id: "orderNumber",
      desc: false,
    },
  ],
  filterKeyword: "",
  statusFilter: [],
  taxFilter: [],
  and: false,
};

const statusFilter = [
  PublishStatus.DRAFT,
  PublishStatus.FORREVIEW,
  PublishStatus.PUBLISHED,
  PublishStatus.REJECTED,
  PublishStatus.TRASHED,
];

let refetchPageIndex: number | undefined = undefined;

export const ToursIndex = () => {
  const { t, i18n } = useTranslation();
  const [appUser] = useAuthentication();
  const [tableState, setTableState] = useLocalStorage(
    `${moduleRootPath}/Index`,
    intitalTableState
  );

  const [isRefetching, setIsRefetching] = useState(false);

  const previousRoute = useTypedSelector(
    ({ router }) => router.router.previous
  );

  const formMethods = useForm<any>({
    mode: "onTouched",
    defaultValues: {
      ...tableState.statusFilter.reduce((acc: any, s: PublishStatus) => {
        return {
          ...acc,
          [`filter_status_${s}`]: true,
        };
      }, {}),
      ...tableState.taxFilter.reduce((acc: any, t: number) => {
        return {
          ...acc,
          [`tax_${t}`]: true,
        };
      }, {}),
      and: !!tableState.and,
    },
  });

  const { getValues, reset } = formMethods;

  const resetFilter = useCallback(() => {
    reset({
      ...statusFilter.reduce((acc: any, s: PublishStatus) => {
        return {
          ...acc,
          [`filter_status_${s}`]: intitalTableState.statusFilter.includes(s),
        };
      }, {}),
      ...intitalTableState.taxFilter.reduce((acc: any, t: number) => {
        return {
          ...acc,
          [`tax_${t}`]: true,
        };
      }, {}),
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

  const { loading, error, data, previousData, refetch } = useQuery<any>(
    toursQueryGQL,
    {
      notifyOnNetworkStatusChange: true,
      variables: adminTableCreateQueryVariables(
        tableState,
        multiLangFieldsTour,
        i18n.language,
        config.activeLanguages
      ),
    }
  );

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
    tourDeleteMutationGQL,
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
      title: t("module.tours.title", "Tours"),
    },
  ];

  const buttonList: ButtonListElement[] = [
    {
      type: "navigation",
      to: `${moduleRootPath}/create`,
      label: t("module.tours.button.create", "Add new tour"),
      userCan: "tourCreate",
    },
  ];

  // columns need to be a ref!
  const { current: AdminTableColumns } = useRef([
    {
      header: t("table.label.id", "Id"),
      accessorKey: "id",
    } as AdminTableColumn,
    {
      cell: AdminTablePublishStatusCell,
      header: t("table.label.status", "status"),
      accessorKey: "status",
    } as AdminTableColumn,
    {
      header: t("table.label.orderNumber", "Order number"),
      accessorKey: "orderNumber",
      meta: {
        isNumeric: true,
      },
    } as AdminTableColumn,
    {
      cell: AdminTableMultiLangCell,
      header: t("table.label.title", "Title"),
      accessorKey: "title",
    } as AdminTableColumn,
    {
      header: t("tours.fields.label.tourStopCount", "Tour Stops"),
      accessorKey: "tourStopCount",
      enableSorting: false,
      meta: {
        isNumeric: true,
      },
    } as AdminTableColumn,
    {
      cell: OwnerImageCell,
      header: t("module.forms.field.label.author", "Owner"),
      accessorKey: "owner",
      enableSorting: false,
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
          appUser?.can("tourUpdate") ||
          (appUser.can("tourUpdateOwn") &&
            appUser.id === (cell?.row?.original as any)?.ownerId),
        editPath: `${moduleRootPath}/update/:id`,
        editButtonLabel: t("module.tours.button.edit", "Edit tour"),
        // editButtonComponent: undefined,

        showDelete: true,
        canDelete: (cell, appUser) => {
          return (
            (appUser?.can("tourDelete") ||
              (appUser.can("tourDeleteOwn") &&
                appUser.id === (cell?.row?.original as any)?.ownerId)) &&
            (cell as any).row.original.tourStopCount === 0
          );
        },
        deleteButtonLabel: t("module.tours.button.delete", "Delete tour"),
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
        filterKeyword,
        getValues()
      );

    if (doRefetch) {
      refetchPageIndex = pageIndex !== newPageIndex ? newPageIndex : undefined;

      setIsRefetching(true);

      refetch(
        adminTableCreateQueryVariables(
          newTableState,
          multiLangFieldsTour,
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
    "tours",
    "tours"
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
        <FormProvider {...formMethods}>
          <form
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
            }}
          >
            <AdminTable
              columns={AdminTableColumns}
              isLoading={loading}
              showFilter={true}
              resetFilter={resetFilter}
              showKeywordSearch={true}
              statusFilter={statusFilter}
              {...{
                tableTotalCount,
                tablePageCount,
                isRefetching,
                onFetchData,
                refetchPageIndex,
              }}
              data={tableRows}
              intitalTableState={tableState}
              defaultTableState={intitalTableState}
            />
          </form>
        </FormProvider>
      </ModulePage>
      {DeleteAlertDialog}
    </>
  );
};
