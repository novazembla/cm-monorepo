import {
  useState,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  type ChangeEvent,
  type ChangeEventHandler,
  useRef,
  createElement,
} from "react";
import "regenerator-runtime";
// import 'regenerator-runtime/runtime';

import {
  DataExportStatus,
  DataImportStatus,
  PublishStatus,
} from "@culturemap/core";
import type { AuthenticatedAppUser, RoleNames } from "@culturemap/core";
import { Link as RouterLink } from "react-router";
import {
  Box,
  Table,
  chakra,
  Flex,
  Button,
  NativeSelect,
  HStack,
  VisuallyHidden,
  Icon,
  IconButton,
  Input,
  Badge,
} from "@chakra-ui/react";
import { RiCloseFill } from "react-icons/ri";

import {
  flexRender,
  functionalUpdate,
  metaHelper,
  rowPaginationFeature,
  rowSortingFeature,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import type {
  CellContext,
  ColumnDef,
  OnChangeFn,
  PaginationState,
  SortingState,
} from "@tanstack/react-table";

import {
  HiChevronDown,
  HiChevronUp,
  HiChevronDoubleLeft,
  HiChevronDoubleRight,
  HiChevronLeft,
  HiChevronRight,
  HiOutlineTrash,
} from "react-icons/hi";

import { FiCopy, FiEdit } from "react-icons/fi";
import { BsEye } from "react-icons/bs";

import { useTranslation } from "react-i18next";
import { MultiLangValue } from ".";

import {
  FieldRadioOrCheckboxGroup,
  FieldRow,
  FieldModuleTaxonomies,
  FieldSwitch,
} from "~/components/forms";

import type { TaxonomyQueryResult } from "~/types/gql";

import type { AdminTableSortBy, AdminTableState } from "./admin-table-utils";

/**
 * A row of a list table. The columns the table reads itself are typed; every other field is `unknown`
 * until the column reads it.
 */
export type AdminTableRow = Record<string, unknown> & {
  id?: number;
  ownerId?: number;
  role?: RoleNames;
  title?: string;
};

// Structural on purpose: the cell type below depends on the features object, which
// depends on the column meta, which refers to these callbacks.
type AdminTableCellLike = { row: { original: AdminTableRow } };
type AdminTableAccess =
  | boolean
  | ((cell: AdminTableCellLike, appUser: AuthenticatedAppUser) => boolean);

// Everything the table itself does not know about a column lives in its `meta`.
export type AdminTableColumnMeta = {
  isNumeric?: boolean;
  isCentered?: boolean;
  isStickyToTheRight?: boolean;

  showEdit?: boolean;
  showDelete?: boolean;
  showDuplicate?: boolean;
  showView?: boolean;
  editPath?: string;
  viewPath?: string;
  editButtonLabel?: string;
  viewButtonLabel?: string;
  editButtonComponent?: React.ComponentType<AdminTableButtonProps>;
  viewButtonComponent?: React.ComponentType<AdminTableButtonProps>;

  canEdit?: AdminTableAccess;
  canView?: AdminTableAccess;
  canDelete?: AdminTableAccess;
  deleteButtonLabel?: string;
  deleteButtonComponent?: React.ComponentType<AdminTableButtonProps>;
  deleteButtonOnClick?: (cell: AdminTableCellLike) => void;
  canDuplicate?: AdminTableAccess;
  duplicateButtonLabel?: string;
  duplicateButtonOnClick?: (cell: AdminTableCellLike) => void;

  appUser?: AuthenticatedAppUser;
};

// Sorting and paging happen on the server, so only these two features are needed.
// The features object has to be the same object on every render.
const adminTableFeatures = tableFeatures({
  rowSortingFeature,
  rowPaginationFeature,
  columnMeta: metaHelper<AdminTableColumnMeta>(),
});

export type AdminTableFeatures = typeof adminTableFeatures;
export type AdminTableColumn = ColumnDef<
  AdminTableFeatures,
  AdminTableRow,
  unknown
>;
export type AdminTableCellProps = CellContext<
  AdminTableFeatures,
  AdminTableRow,
  unknown
>;
/** The action button components get the cell they sit in. */
export type AdminTableButtonProps = AdminTableCellProps;

// One stable empty array, so an empty list does not look like new data on every render.
const NO_ROWS: AdminTableRow[] = [];

const metaOf = (item: {
  column: { columnDef: { meta?: AdminTableColumnMeta } };
}): AdminTableColumnMeta => item.column.columnDef.meta ?? {};

const hasAccess = (
  access: AdminTableAccess | undefined,
  cell: AdminTableCellProps,
  appUser: AuthenticatedAppUser | undefined
) =>
  typeof access === "undefined" ||
  access === true ||
  (typeof access === "function" &&
    access(cell, appUser as AuthenticatedAppUser));

// Calls the latest `fn` with the latest arguments `wait` ms after the last call.
// `cancel` drops a call that is still waiting. Unlike `~/hooks/useDebouncedCallback`
// it deliberately keeps a pending call when the component unmounts.
function useDebounceKeepingPending<A extends unknown[]>(
  fn: (...args: A) => void,
  wait: number
) {
  const latest = useRef(fn);
  useLayoutEffect(() => {
    latest.current = fn;
  });
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  return useMemo(() => {
    const debounced = (...args: A) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        timer.current = undefined;
        latest.current(...args);
      }, wait);
    };
    const cancel = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = undefined;
    };
    return Object.assign(debounced, { cancel });
  }, [wait]);
}

export const AdminTableErrorsCountCell = (cell: AdminTableCellProps) => {
  let count = 0;
  let color = "gray";

  const value = cell.getValue();
  if (Array.isArray(value) && value.length > 0) {
    color = "red";
    count = value.length;
  }

  return (
    <Badge
      minW="8rem"
      variant="subtle"
      textAlign="center"
      colorPalette={color}
      p="2"
      borderRadius="lg"
    >
      {count}
    </Badge>
  );
};

export const AdminTableWarningsCountCell = (cell: AdminTableCellProps) => {
  let count = 0;
  let color = "gray";

  const value = cell.getValue();
  if (Array.isArray(value) && value.length > 0) {
    color = "orange";
    count = value.length;
  }

  return (
    <Badge
      minW="8rem"
      variant="subtle"
      textAlign="center"
      colorPalette={color}
      p="2"
      borderRadius="lg"
    >
      {count}
    </Badge>
  );
};

export const AdminTableActionButtonEdit = (cell: AdminTableCellProps) => {
  const column = metaOf(cell);

  const access = hasAccess(column.canEdit, cell, column.appUser);

  return (
    <IconButton
      variant="outline"
      fontSize="lg"
      aria-label={column.editButtonLabel}
      title={column.editButtonLabel}
      disabled={!access}
      asChild
    >
      <RouterLink
        to={`${column.editPath}`.replace(":id", String(cell.row.original.id))}
      >
        <FiEdit />
      </RouterLink>
    </IconButton>
  );
};

export const AdminTableActionButtonView = (cell: AdminTableCellProps) => {
  const column = metaOf(cell);

  const access = hasAccess(column.canView, cell, column.appUser);

  // without access the action is a disabled button: it does not navigate
  if (!access)
    return (
      <IconButton
        variant="outline"
        fontSize="lg"
        aria-label={column.viewButtonLabel}
        title={column.viewButtonLabel}
        disabled
      >
        <BsEye />
      </IconButton>
    );

  return (
    <IconButton
      variant="outline"
      fontSize="lg"
      aria-label={column.viewButtonLabel}
      title={column.viewButtonLabel}
      asChild
    >
      <RouterLink
        to={`${column.viewPath}`.replace(":id", String(cell.row.original.id))}
      >
        <BsEye />
      </RouterLink>
    </IconButton>
  );
};

export const AdminTableActionButtonDelete = (cell: AdminTableCellProps) => {
  const column = metaOf(cell);

  const access = hasAccess(column.canDelete, cell, column.appUser);

  return (
    <IconButton
      variant="outline"
      colorPalette="red"
      onClick={() => {
        column.deleteButtonOnClick?.(cell);
      }}
      fontSize="xl"
      aria-label={column.deleteButtonLabel}
      title={column.deleteButtonLabel}
      disabled={!access}
    >
      <HiOutlineTrash />
    </IconButton>
  );
};

export const AdminTableActionButtonDuplicate = (cell: AdminTableCellProps) => {
  const column = metaOf(cell);

  const access = hasAccess(column.canDuplicate, cell, column.appUser);

  return (
    <IconButton
      variant="outline"
      onClick={() => {
        column.duplicateButtonOnClick?.(cell);
      }}
      fontSize="lg"
      aria-label={column.duplicateButtonLabel}
      title={column.duplicateButtonLabel}
      disabled={!access}
    >
      <FiCopy />
    </IconButton>
  );
};

export const AdminTableActionCell = (cell: AdminTableCellProps) => {
  const column = metaOf(cell);

  return (
    <Flex justifyContent="center" py="4" bg="rgba(255, 255, 255, 0.8)">
      <HStack>
        {column.showDelete &&
          createElement(
            column.deleteButtonComponent ?? AdminTableActionButtonDelete,
            cell
          )}
        {column.showDuplicate &&
          createElement(AdminTableActionButtonDuplicate, cell)}
        {column.showEdit &&
          createElement(
            column.editButtonComponent ?? AdminTableActionButtonEdit,
            cell
          )}
        {column.showView &&
          createElement(
            column.viewButtonComponent ?? AdminTableActionButtonView,
            cell
          )}
      </HStack>
    </Flex>
  );
};

export const AdminTablePublishStatusCell = (cell: AdminTableCellProps) => {
  const { t } = useTranslation();
  let color = "gray";
  const variant = "subtle";
  let label = t("publish.status.unknown", "Unknown");

  if (cell.getValue() === PublishStatus.AUTODRAFT) {
    color = "gray";
    label = t("publish.status.autodraft", "Draft");
  }

  if (cell.getValue() === PublishStatus.DRAFT) {
    color = "gray";
    label = t("publish.status.draft", "Draft");
  }

  if (cell.getValue() === PublishStatus.FORREVIEW) {
    color = "cyan";
    label = t("publish.status.forreview", "For review");
  }

  if (cell.getValue() === PublishStatus.IMPORTED) {
    color = "orange";
    label = t("publish.status.imported", "Imported");
  }

  if (cell.getValue() === PublishStatus.IMPORTEDWARNINGS) {
    color = "orange";
    label = t("publish.status.importedwrning", "Imported with warning(s)");
  }

  if (cell.getValue() === PublishStatus.SUGGESTION) {
    color = "cyan";
    label = t("publish.status.suggestion", "Suggestion");
  }

  if (cell.getValue() === PublishStatus.REJECTED) {
    color = "orange";
    label = t("publish.status.rejected", "Rejected");
  }

  if (cell.getValue() === PublishStatus.PUBLISHED) {
    color = "green";
    label = t("publish.status.published", "Published");
  }

  if (cell.getValue() === PublishStatus.TRASHED) {
    color = "red";
    label = t("publish.status.trashed", "Trashed");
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

export const AdminTableDataImportStatusCell = (cell: AdminTableCellProps) => {
  const { t } = useTranslation();
  let color = "gray";
  const variant = "subtle";
  let label = t("publish.status.unknown", "Unknown");

  if (cell.getValue() === DataImportStatus.CREATED) {
    color = "orange";
    label = t("import.status.autodraft", "CSV DATA NEEDED");
  }

  if (cell.getValue() === DataImportStatus.ASSIGN) {
    color = "orange";
    label = t("import.status.forreview", "Assign columns");
  }

  if (cell.getValue() === DataImportStatus.PROCESS) {
    color = "cyan";
    label = t("import.status.scheduled", "Scheduled");
  }

  if (cell.getValue() === DataImportStatus.PROCESSING) {
    color = "cyan";
    label = t("import.status.processing", "Processing");
  }

  if (cell.getValue() === DataImportStatus.PROCESSED) {
    color = "green";
    label = t("import.status.published", "Processed");
  }

  if (cell.getValue() === DataImportStatus.ERROR) {
    color = "red";
    label = t("import.status.error", "Error");
  }

  if (cell.getValue() === DataImportStatus.DELETED) {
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

export const AdminTableDataExportStatusCell = (cell: AdminTableCellProps) => {
  const { t } = useTranslation();
  let color = "gray";
  const variant = "subtle";
  let label = t("publish.status.unknown", "Unknown");

  if (cell.getValue() === DataExportStatus.CREATED) {
    color = "orange";
    label = t("import.status.created", "Created");
  }

  if (cell.getValue() === DataExportStatus.PROCESS) {
    color = "cyan";
    label = t("import.status.scheduled", "Scheduled");
  }

  if (cell.getValue() === DataExportStatus.PROCESSING) {
    color = "cyan";
    label = t("import.status.processing", "Processing");
  }

  if (cell.getValue() === DataExportStatus.PROCESSED) {
    color = "green";
    label = t("import.status.published", "Processed");
  }

  if (cell.getValue() === DataExportStatus.ERROR) {
    color = "red";
    label = t("import.status.error", "Error");
  }

  if (cell.getValue() === DataExportStatus.DELETED) {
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

export const AdminTableDateCell = (cell: AdminTableCellProps) => {
  let date = "-";

  try {
    date = new Date(cell.getValue() as string).toLocaleString();
  } catch (err) {
    return null;
  }

  return <>{date}</>;
};

export const AdminTableMultiLangCell = (cell: AdminTableCellProps) => (
  <MultiLangValue json={cell.getValue() as Record<string, string>} />
);

export const AdminTable = ({
  data,
  taxonomies,
  columns,
  isLoading,
  isRefetching,
  onFetchData,
  intitalTableState,
  defaultTableState,
  tablePageCount,
  tableTotalCount,
  refetchPageIndex,
  showKeywordSearch = true,
  showFilter = true,
  statusFilter = [],
  resetFilter,
}: {
  data: AdminTableRow[];
  taxonomies?: TaxonomyQueryResult;
  columns: AdminTableColumn[];
  isLoading: boolean;
  isRefetching: boolean;
  showKeywordSearch?: boolean;
  showFilter?: boolean;
  statusFilter?: PublishStatus[];
  onFetchData: (
    page: number,
    pageSize: number,
    sortBy: AdminTableSortBy,
    filterKeyword: string,
    forceRefetch?: boolean
  ) => boolean;
  resetFilter?: () => void;
  intitalTableState: AdminTableState;
  // what "Reset" goes back to; without it the current stored table state
  defaultTableState?: AdminTableState;
  tablePageCount: number;
  tableTotalCount: number;
  refetchPageIndex: number | undefined;
}) => {
  const { t } = useTranslation();

  const [filterIsOpen, setFilterIsOpen] = useState(false);
  const filterContent = useRef<HTMLDivElement>(null);

  const [triggeredRefetch, setTriggeredRefetch] = useState(false);
  const [filterKeyword, setFilterKeyword] = useState(
    intitalTableState.filterKeyword
  );

  // Seeded once from the stored state; later changes come only from the table.
  const [sorting, setSorting] = useState<SortingState>(
    () => intitalTableState.sortBy
  );
  const [pagination, setPagination] = useState<PaginationState>(() => ({
    pageIndex: intitalTableState.pageIndex,
    pageSize: intitalTableState.pageSize,
  }));

  // A page or sort change sets the ui to loading at once (better to cancel it when the debounced
  // fetch has nothing to load than to have slow answers fading out of the table). A keyword change
  // does not: it waits for the fetch.
  const changePagination = (next: PaginationState) => {
    if (
      next.pageIndex !== pagination.pageIndex ||
      next.pageSize !== pagination.pageSize
    )
      setTriggeredRefetch(true);
    setPagination(next);
  };

  const onPaginationChange: OnChangeFn<PaginationState> = (updater) => {
    changePagination(functionalUpdate(updater, pagination));
  };

  const onSortingChange: OnChangeFn<SortingState> = (updater) => {
    const next = functionalUpdate(updater, sorting);
    if (next !== sorting) setTriggeredRefetch(true);
    setSorting(next);
  };

  // the list screen asks for another page after its fetch (e.g. back to the first page)
  const showRefetchPageIndex = useEffectEvent((index: number) => {
    if (index === pagination.pageIndex) return;
    changePagination({ ...pagination, pageIndex: index });
  });

  const table = useTable({
    features: adminTableFeatures,
    columns,
    data: data.length ? data : NO_ROWS,
    state: { sorting, pagination },
    onSortingChange,
    onPaginationChange,
    manualSorting: true,
    manualPagination: true,
    pageCount: tablePageCount,
    // the first click on a column sorts ascending, whatever the values are
    sortDescFirst: false,
    autoResetPageIndex: false,
  });

  const { pageIndex, pageSize } = pagination;
  const sortBy = sorting;

  // Debounce our onFetchData call for 100ms
  const onFetchDataDebounced = useDebounceKeepingPending(
    (
      pageIndex: number,
      pageSize: number,
      sortBy: AdminTableSortBy,
      filterKeyword: string
    ) => {
      setTriggeredRefetch(
        onFetchData(pageIndex, pageSize, sortBy, filterKeyword)
      );
    },
    100
  );

  // When the these table states changes, fetch potentiall new data using a debounce functione
  // to not catch the jitter that useTable does react
  useEffect(() => {
    onFetchDataDebounced(pageIndex, pageSize, sortBy, filterKeyword);
  }, [onFetchDataDebounced, pageIndex, pageSize, sortBy, filterKeyword]);

  // and if the new data came in we want to change the state of the table to active
  useEffect(() => {
    let mounted = true;

    if (mounted && !isLoading && !isRefetching) {
      setTriggeredRefetch(false);
      if (typeof refetchPageIndex !== "undefined")
        showRefetchPageIndex(refetchPageIndex ?? 0);
    }

    return () => {
      mounted = false;
    };
  }, [isLoading, isRefetching, refetchPageIndex]);

  // Debounce our setFilterKeyword call for a few millisecond
  // to make the filter object not to query too often the db
  const setFilterKeywordDebounced = useDebounceKeepingPending(
    setFilterKeyword,
    300
  );

  const onFilterChange: ChangeEventHandler = (
    event: ChangeEvent<HTMLInputElement>
  ) => {
    setFilterKeywordDebounced(event?.target?.value ?? "");
  };

  // lastly calculate the buttons for the pagination
  const pageButtonCount = Math.min(5, tablePageCount);
  const pageButtonIndexes = [...Array(pageButtonCount).keys()].map((index) => {
    return Math.min(
      Math.max(pageIndex - Math.max(1, Math.floor(pageButtonCount / 2)), 0) +
        index,
      Math.max(0, tablePageCount - pageButtonCount + index)
    );
  });

  const keywordInputRef = useRef<HTMLInputElement>(null);
  const hash = "#pagination";
  return (
    <>
      <VisuallyHidden>
        <a href={hash}>
          {t("admintable.gotopagination", "Skip to pagination")}
        </a>
      </VisuallyHidden>

      {(showKeywordSearch || showFilter) && (
        <Box mb="5">
          <Flex
            py="2"
            justifyContent="space-between"
            borderY="1px solid"
            borderColor="gray.300"
          >
            <Box width="80%" pr="6">
              {showFilter && (
                <Button
                  onClick={() => {
                    setFilterIsOpen(!filterIsOpen);
                  }}
                >
                  {t("admintable.filter.button.toggle", "Filter")}
                </Button>
              )}
            </Box>
            <Box w="20%" position="relative">
              <chakra.label htmlFor="filter" m="0" display="block">
                <VisuallyHidden>
                  {t("admintable.search", "Keyword search")}
                </VisuallyHidden>
                <Input
                  name="filter"
                  id="filter"
                  onChange={onFilterChange}
                  onBlur={onFilterChange}
                  ref={keywordInputRef}
                  defaultValue={intitalTableState.filterKeyword}
                  placeholder={t("admintable.search", "Keyword search")}
                  pr="50px"
                />
              </chakra.label>
              {filterKeyword && (
                <IconButton
                  position="absolute"
                  right="5px"
                  top="5px"
                  variant="outline"
                  zIndex="10"
                  onClick={() => {
                    // Leaving the field (the press on this button) has already
                    // queued the old text; drop it, or it comes back after the clear.
                    setFilterKeywordDebounced.cancel();
                    setFilterKeyword("");

                    if (keywordInputRef.current)
                      keywordInputRef.current.value = "";
                  }}
                  borderColor="gray.400"
                  color="gray.800"
                  fontSize="lg"
                  h="30px"
                  w="30px"
                  minW="30px"
                  p="0"
                  aria-label={t(
                    "forms.select.autocomplete.clearselection",
                    "Clear selected element"
                  )}
                >
                  <RiCloseFill />
                </IconButton>
              )}
            </Box>
          </Flex>
          {showFilter && (taxonomies || statusFilter) && (
            <Box
              position="relative"
              overflowY="hidden"
              transition="height 0.5s"
              w="100%"
              h={
                filterIsOpen && filterContent.current
                  ? filterContent.current.offsetHeight + 1
                  : 0
              }
            >
              <Box
                ref={filterContent}
                w="100%"
                position="absolute"
                bottom="0"
                left="0"
              >
                <Box
                  pt="2"
                  pb="3"
                  borderBottom="1px solid"
                  borderColor="gray.300"
                  w="100%"
                >
                  {Array.isArray(statusFilter) && statusFilter.length > 0 && (
                    <FieldRow>
                      <FieldRadioOrCheckboxGroup
                        id="filter_status"
                        name="filter_status"
                        label={t(
                          "admintable.filter.status",
                          "Publication status"
                        )}
                        type="checkbox"
                        options={statusFilter
                          .map((status: PublishStatus) => {
                            let value = {
                              id: 0,
                              label: "Unknown",
                            };

                            switch (status) {
                              case PublishStatus.IMPORTED:
                                value = {
                                  id: PublishStatus.IMPORTED,
                                  label: t(
                                    "publish.status.imported",
                                    "Imported"
                                  ),
                                };
                                break;

                              case PublishStatus.IMPORTEDWARNINGS:
                                value = {
                                  id: PublishStatus.IMPORTEDWARNINGS,
                                  label: t(
                                    "publish.status.importedwarning",
                                    "Imported with warning(s)"
                                  ),
                                };
                                break;

                              case PublishStatus.SUGGESTION:
                                value = {
                                  id: PublishStatus.SUGGESTION,
                                  label: t(
                                    "publish.status.suggestion",
                                    "Suggestion"
                                  ),
                                };
                                break;

                              case PublishStatus.DRAFT:
                                value = {
                                  id: PublishStatus.DRAFT,
                                  label: t("publish.status.draft", "Draft"),
                                };
                                break;

                              case PublishStatus.FORREVIEW:
                                value = {
                                  id: PublishStatus.FORREVIEW,
                                  label: t(
                                    "publish.status.forreview",
                                    "For review"
                                  ),
                                };
                                break;

                              case PublishStatus.REJECTED:
                                value = {
                                  id: PublishStatus.REJECTED,
                                  label: t(
                                    "publish.status.rejected",
                                    "Rejected"
                                  ),
                                };
                                break;

                              case PublishStatus.PUBLISHED:
                                value = {
                                  id: PublishStatus.PUBLISHED,
                                  label: t(
                                    "publish.status.published",
                                    "Published"
                                  ),
                                };
                                break;

                              case PublishStatus.TRASHED:
                                value = {
                                  id: PublishStatus.TRASHED,
                                  label: t("publish.status.trashed", "Trashed"),
                                };
                                break;

                              default:
                                value = {
                                  id: 0,
                                  label: "unknown",
                                };
                                break;
                            }

                            return value;
                          })
                          .sort((a, b) => {
                            if (a.label < b.label) return -1;
                            if (a.label > b.label) return 1;
                            return 0;
                          })}
                      />
                    </FieldRow>
                  )}

                  {taxonomies && (
                    <FieldModuleTaxonomies data={taxonomies} isFilter />
                  )}

                  <Flex
                    width="100%"
                    pt="3"
                    justifyContent="space-between"
                    alignContent="center"
                    px="1"
                  >
                    <Box>
                      {taxonomies && (
                        <FieldSwitch
                          name="and"
                          label={
                            <span>
                              {t(
                                "admintable.filter.termsAndRelationship",
                                "Items must have all the selected taxonomy terms"
                              )}
                            </span>
                          }
                          defaultChecked={!!intitalTableState.and}
                        />
                      )}
                    </Box>

                    <HStack>
                      <Button
                        colorPalette="gray"
                        onClick={() => {
                          // Same as the clear button: a keyword queued by leaving
                          // the field must not come back after the reset.
                          setFilterKeywordDebounced.cancel();
                          setFilterKeyword("");

                          if (keywordInputRef.current)
                            keywordInputRef.current.value = "";

                          if (typeof resetFilter === "function")
                            resetFilter.call(null);

                          // back to the default sort and the first page, not to the
                          // state the list is in now
                          const resetSortBy = (
                            defaultTableState ?? intitalTableState
                          ).sortBy;
                          setSorting(resetSortBy);
                          setPagination({ pageIndex: 0, pageSize });
                          onFetchData(0, pageSize, resetSortBy, "", true);
                          setFilterIsOpen(false);
                        }}
                      >
                        {t("admintable.filter.button.reset", "Reset")}
                      </Button>
                      <Button
                        onClick={() => {
                          onFetchData(
                            pageIndex,
                            pageSize,
                            sortBy,
                            filterKeyword
                          );
                          setFilterIsOpen(false);
                        }}
                      >
                        {t("admintable.filter.button.filter", "Apply filter")}
                      </Button>
                    </HStack>
                  </Flex>
                </Box>
              </Box>
            </Box>
          )}
        </Box>
      )}
      <Box className="admin-table-wrapper" w="100%" overflowX="auto">
        <Table.Root
          role="table"
          className={
            isLoading || triggeredRefetch
              ? "loading admin-table"
              : "admin-table"
          }
          opacity="1"
          transition="all 0.3s"
          css={{
            "&.loading": {
              opacity: 0.5,
              pointerEvents: "none",
            },
          }}
          w="100%"
        >
          <Table.Header>
            {table.getHeaderGroups().map((headerGroup) => (
              <Table.Row key={headerGroup.id} role="row">
                {headerGroup.headers.map((header) => {
                  const meta = metaOf(header);
                  const canSort = header.column.getCanSort();
                  const sorted = header.column.getIsSorted();

                  return (
                    <Table.ColumnHeader
                      key={header.id}
                      colSpan={header.colSpan}
                      role="columnheader"
                      onClick={
                        canSort
                          ? header.column.getToggleSortingHandler()
                          : undefined
                      }
                      style={{ cursor: canSort ? "pointer" : undefined }}
                      title={canSort ? "Toggle SortBy" : undefined}
                      fontSize="md"
                      color="gray.800"
                      borderColor="gray.300"
                      _last={
                        meta.isStickyToTheRight
                          ? {
                              position: "sticky",
                              right: 0,
                              p: 0,
                              "& > div": {
                                p: 4,
                                h: "100%",
                                bg: "rgba(255,255,255,0.9)",
                              },
                            }
                          : undefined
                      }
                      textAlign={meta.isNumeric ? "end" : undefined}
                    >
                      <Flex
                        justifyContent={
                          meta.isCentered
                            ? "center"
                            : meta.isNumeric
                              ? "flex-end"
                              : "flex-start"
                        }
                      >
                        {flexRender(
                          header.column.columnDef.header,
                          header.getContext()
                        )}
                        <chakra.span pl="1">
                          {sorted ? (
                            sorted === "desc" ? (
                              <Icon
                                aria-label={t(
                                  "admintable.sorted.desc",
                                  "Sorted descending"
                                )}
                                fontSize="lg"
                                transform="translateY(-3px)"
                                asChild
                              >
                                <HiChevronDown />
                              </Icon>
                            ) : (
                              <Icon
                                aria-label={t(
                                  "admintable.sorted.asc",
                                  "Sorted ascending"
                                )}
                                fontSize="lg"
                                transform="translateY(-3px)"
                                asChild
                              >
                                <HiChevronUp />
                              </Icon>
                            )
                          ) : null}
                        </chakra.span>
                      </Flex>
                    </Table.ColumnHeader>
                  );
                })}
              </Table.Row>
            ))}
          </Table.Header>
          <Table.Body role="rowgroup" position="relative">
            {(!data || data.length === 0) && (
              <Table.Row>
                <Table.Cell
                  borderColor="gray.300"
                  colSpan={20}
                  textAlign="center"
                >
                  {t("admintable.nodata", "No items found")}
                </Table.Cell>
              </Table.Row>
            )}
            {table.getRowModel().rows.map((row) => (
              <Table.Row
                key={row.id}
                role="row"
                css={{
                  _hover: {
                    "& td": {
                      bg: "gray.50",

                      "& > div": {
                        bg: "transparent",
                      },
                    },
                  },
                }}
              >
                {row.getAllCells().map((cell) => {
                  const meta = metaOf(cell);

                  return (
                    <Table.Cell
                      key={cell.id}
                      role="cell"
                      borderColor="gray.300"
                      transition="background-color 0.3s"
                      _last={
                        meta.isStickyToTheRight
                          ? {
                              position: "sticky",
                              right: 0,
                              p: 0,
                            }
                          : undefined
                      }
                      textAlign={meta.isNumeric ? "end" : undefined}
                    >
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext()
                      )}
                    </Table.Cell>
                  );
                })}
              </Table.Row>
            ))}
          </Table.Body>
          <Table.Footer>
            <Table.Row>
              <Table.Cell
                id="pagination"
                colSpan={20}
                borderBottom="none"
                px="0"
              >
                <Flex
                  justifyContent={{ base: "flex-start", d: "center" }}
                  mt="7"
                  mb="3"
                >
                  <HStack>
                    <Box pr="6" whiteSpace="nowrap">
                      {t("admintable.total", "Total count")}: {tableTotalCount}
                    </Box>
                    <IconButton
                      onClick={() => table.setPageIndex(0)}
                      disabled={!table.getCanPreviousPage()}
                      aria-label={t(
                        "admintable.pagination.gotofirstpage",
                        "goto first page"
                      )}
                    >
                      <HiChevronDoubleLeft />
                    </IconButton>
                    <IconButton
                      onClick={() => table.previousPage()}
                      disabled={!table.getCanPreviousPage()}
                      aria-label={t(
                        "admintable.pagination.gotopreviouspage",
                        "goto previous page"
                      )}
                    >
                      <HiChevronLeft />
                    </IconButton>
                    {pageButtonIndexes.map((index) => (
                      <Button
                        key={`b-${index}`}
                        onClick={() => table.setPageIndex(index)}
                        data-active={pageIndex === index ? "" : undefined}
                        // disabled={!canNextPage}
                        aria-label={t(
                          "admintable.pagination.gotopage",
                          "goto page number {{page}}",
                          { page: index + 1 }
                        )}
                      >
                        {index + 1}
                      </Button>
                    ))}
                    <IconButton
                      onClick={() => table.nextPage()}
                      disabled={!table.getCanNextPage()}
                      aria-label={t(
                        "admintable.pagination.gotonextpage",
                        "goto next page"
                      )}
                    >
                      <HiChevronRight />
                    </IconButton>
                    <IconButton
                      onClick={() => table.setPageIndex(tablePageCount - 1)}
                      disabled={!table.getCanNextPage()}
                      aria-label={t(
                        "admintable.pagination.gotolastpage",
                        "goto last page"
                      )}
                    >
                      <HiChevronDoubleRight />
                    </IconButton>
                    <NativeSelect.Root w="auto">
                      <NativeSelect.Field
                        value={pageSize}
                        onChange={(e) => {
                          table.setPageSize(Number(e.target.value));
                        }}
                        onBlur={(e) => {
                          table.setPageSize(Number(e.target.value));
                        }}
                      >
                        {[10, 20, 30, 50, 100].map((pageSize) => (
                          <option key={pageSize} value={pageSize}>
                            {t(
                              "admintable.changepagesize",
                              "{{pageSize}} per page",
                              {
                                pageSize,
                              }
                            )}
                          </option>
                        ))}
                      </NativeSelect.Field>
                      <NativeSelect.Indicator />
                    </NativeSelect.Root>
                  </HStack>
                </Flex>
              </Table.Cell>
            </Table.Row>
          </Table.Footer>
        </Table.Root>
      </Box>
    </>
  );
};
