import { useState, useRef, useEffect } from "react";
import { useTranslation } from "react-i18next";
import {
  usersQueryGQL,
  userDeleteMutationGQL,
  type RoleNames,
} from "@culturemap/core";
import { useQuery } from "@apollo/client/react";
import { Badge } from "@chakra-ui/react";

import {
  ModuleSubNav,
  type ButtonListElement,
  ModulePage,
} from "~/components/modules";

import { moduleRootPath } from "./moduleConfig";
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
  type AdminTableSortBy,
} from "~/components/ui";
import { config } from "~/config";

const intitalTableState: AdminTableState = {
  pageIndex: 0,
  pageSize: config.defaultPageSize ?? 30,
  sortBy: [
    {
      id: "lastName",
      desc: false,
    },
  ],
  filterKeyword: "",
  statusFilter: [],
  taxFilter: [],
  and: false,
};

type UsersQueryResult = {
  users: { users: AdminTableRow[]; totalCount: number };
};

let refetchPageIndex: number | undefined;

export const UsersIndex = () => {
  const { t } = useTranslation();
  const [appUser] = useAuthentication();
  // The key changed with the default sort (last name), so a state saved under the old key,
  // which still holds "last update", is ignored once.
  const [tableState, setTableState] = useLocalStorage(
    `table${moduleRootPath}/Index/lastNameSort`,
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
    useQuery<UsersQueryResult>(usersQueryGQL, {
      notifyOnNetworkStatusChange: true,
      variables: adminTableCreateQueryVariables(tableState),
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
    userDeleteMutationGQL,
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
      title: t("module.users.title", "Users"),
    },
  ];

  const buttonList: ButtonListElement[] = [
    {
      type: "navigation",
      to: "/users/create",
      label: t("module.users.button.create", "Add user"),
      userCan: "userCreate",
    },
  ];

  // columns need to be a ref!
  const { current: AdminTableColumns } = useRef([
    {
      header: t("table.label.id", "Id"),
      accessorKey: "id",
    } as AdminTableColumn,
    {
      header: t("users.fields.label.firstName", "First Name"),
      accessorKey: "firstName",
    } as AdminTableColumn,
    {
      header: t("users.fields.label.lastName", "Last name"),
      accessorKey: "lastName",
    } as AdminTableColumn,
    {
      header: t("users.fields.label.email", "Email"),
      accessorKey: "email",
    } as AdminTableColumn,
    {
      header: t("users.fields.label.email verified", "Email verified"),
      accessorKey: "emailVerified",
      cell: (cell) => {
        const color = cell.getValue() ? "green" : "orange";
        const text = cell.getValue()
          ? t("users.field.emailverification.verified", "Verified")
          : t("users.field.emailverification.notverified", "Not verified");
        return (
          <Badge
            minW="8rem"
            variant="subtle"
            textAlign="center"
            colorPalette={color}
            p="2"
            borderRadius="lg"
          >
            {text}
          </Badge>
        );
      },
    } as AdminTableColumn,
    {
      header: t("users.fields.label.role", "Role"),
      accessorKey: "role",
      cell: (cell) => {
        let color = "gray";
        let value = cell.getValue() as string;
        const variant = "subtle";

        switch (cell.getValue()) {
          case "administrator":
            color = "green";
            break;
          case "editor":
            color = "orange";
            break;
          case "contributor":
            color = "blue";
            break;
        }

        if (
          (cell.row.original as AdminTableRow & { userBanned?: boolean })
            .userBanned
        ) {
          color = "red";
          value = "Banned";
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
            {value}
          </Badge>
        );
      },
    } as AdminTableColumn,
    {
      id: "actions",
      cell: AdminTableActionCell,
      header: t("table.label.actions", "Actions"),
      meta: {
        isStickyToTheRight: true,
        isCentered: true,
        showEdit: true,
        canEdit: (cell, appUser) =>
          appUser?.can("userUpdate") &&
          appUser?.has(cell.row.original.role as RoleNames),
        editPath: `${moduleRootPath}/update/:id`,
        editButtonLabel: t("module.users.button.edit", "Edit user"),
        // editButtonComponent: undefined,
        appUser,
        showDelete: true,
        canDelete: (cell, appUser) => {
          return (
            appUser?.can("userDelete") &&
            appUser?.has(cell.row.original.role as RoleNames) &&
            appUser.id !== cell.row.original.id
          );
        },
        deleteButtonLabel: t("module.users.button.delete", "Delete user"),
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

      refetch(adminTableCreateQueryVariables(newTableState));

      setTableState(newTableState);
    }

    return doRefetch;
  };

  const { rows: tableRows, totalCount: tableTotalCount } =
    listRows<AdminTableRow>(data, previousData, loading, "users", "users");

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
