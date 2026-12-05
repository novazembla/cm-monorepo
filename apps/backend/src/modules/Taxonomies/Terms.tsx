import { useState, useRef, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { termsQueryGQL, termDeleteMutationGQL } from "@culturemap/core";
import { useQuery } from "@apollo/client/react";
import { Spinner } from "@chakra-ui/react";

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
  useRouter,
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
  AdminTableMultiLangCell,
  MultiLangValue,
  type AdminTableSortBy,
} from "~/components/ui";
import { config } from "~/config";
import type { TaxonomyReadResult } from "./forms";

const intitalTableState: AdminTableState = {
  pageIndex: 0,
  pageSize: config.defaultPageSize ?? 30,
  sortBy: [],
  filterKeyword: "",
  statusFilter: [],
  taxFilter: [],
  and: false,
};

type TermsQueryResult = TaxonomyReadResult & {
  terms: { terms: AdminTableRow[]; totalCount: number };
};

let refetchPageIndex: number | undefined;

export const Terms = () => {
  const router = useRouter();
  const { t, i18n } = useTranslation();
  const [appUser] = useAuthentication();
  const [tableState, setTableState] = useLocalStorage(
    `${moduleRootPath}/Terms/${router.query.taxId}`,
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
    useQuery<TermsQueryResult>(termsQueryGQL, {
      notifyOnNetworkStatusChange: true,
      variables: {
        taxonomyId: parseInt(router.query.taxId, 10),
        ...adminTableCreateQueryVariables(
          tableState,
          multiLangFields,
          i18n.language,
          config.activeLanguages
        ),
      },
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
    termDeleteMutationGQL,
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
      title: t("module.terms.title", "Taxonomies"),
    },
    {
      title: data?.taxonomy ? (
        <MultiLangValue json={data.taxonomy.name} />
      ) : (
        <Spinner size="xs" color="gray.600" />
      ),
    },
  ];

  const buttonList: ButtonListElement[] = [
    {
      type: "back",
      to: moduleRootPath,
      label: t("module.button.back", "Go back"),
      userCan: "taxRead",
    },
    {
      type: "navigation",
      to: `${moduleRootPath}/${router.query.taxId}/create`,
      label: t("module.terms.button.create", "Add new term"),
      userCan: "taxCreate",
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
      header: t("table.label.name", "Name"),
      accessorKey: "name",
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
        canEdit: (_cell, appUser) => appUser?.can("taxUpdate"),
        editPath: `${moduleRootPath}/${router.query.taxId}/update/:id`,
        editButtonLabel: t("module.terms.button.edit", "Edit term"),
        // editButtonComponent: undefined,

        showDelete: true,
        canDelete: (_cell, appUser) => appUser?.can("taxDelete"),
        deleteButtonLabel: t("module.terms.button.delete", "Delete term"),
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

  const { rows: tableRows, totalCount: tableTotalCount } =
    listRows<AdminTableRow>(data, previousData, loading, "terms", "terms");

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
