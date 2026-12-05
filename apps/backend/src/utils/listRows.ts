/**
 * Rows and total count for a list table, read from a list query result such as
 * `{ events: { events: [...], totalCount: 3 } }` (`listKey` "events", `rowsKey`
 * "events"). Once an answer is there they come from it. While the next request
 * loads and has no data yet, they come from the last answer (`previousData`), so
 * the table never blinks empty between two requests. Without an answer and
 * without a request (an error) the list is empty.
 */
export function listRows<T = Record<string, unknown>>(
  data: Record<string, unknown> | undefined,
  previousData: Record<string, unknown> | undefined,
  loading: boolean,
  listKey: string,
  rowsKey: string
): { rows: T[]; totalCount: number } {
  const list = (data ?? (loading ? previousData : undefined))?.[listKey] as
    | Record<string, unknown>
    | null
    | undefined;

  return {
    rows: (list?.[rowsKey] as T[] | null | undefined) ?? [],
    totalCount: (list?.totalCount as number | null | undefined) ?? 0,
  };
}
