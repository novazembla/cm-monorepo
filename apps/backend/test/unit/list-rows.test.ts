/**
 * Rows and total of a list table (utils/listRows.ts): the answer wins, the last answer stays while
 * the next request loads, and nothing is shown without an answer and without a request.
 */
import { describe, expect, it } from "vitest";
import { listRows } from "~/utils/listRows";

const answer = (rows: { id: number }[], totalCount: number) => ({
  events: { events: rows, totalCount },
});
const rowsOf = (
  data: Record<string, unknown> | undefined,
  previousData: Record<string, unknown> | undefined,
  loading: boolean
) => listRows(data, previousData, loading, "events", "events");

describe("listRows", () => {
  it("returns the rows and total of the answer", () => {
    expect(
      rowsOf(answer([{ id: 1 }, { id: 2 }], 12), undefined, false)
    ).toEqual({ rows: [{ id: 1 }, { id: 2 }], totalCount: 12 });
  });

  it("keeps the last rows and total while the next request loads", () => {
    expect(rowsOf(undefined, answer([{ id: 1 }], 12), true)).toEqual({
      rows: [{ id: 1 }],
      totalCount: 12,
    });
  });

  it("prefers a new answer over the last one", () => {
    expect(
      rowsOf(answer([{ id: 7 }], 1), answer([{ id: 1 }], 12), true)
    ).toEqual({ rows: [{ id: 7 }], totalCount: 1 });
  });

  it("returns an empty list for an answer with no rows, also after rows were shown before", () => {
    expect(rowsOf(answer([], 0), answer([{ id: 1 }], 12), false)).toEqual({
      rows: [],
      totalCount: 0,
    });
  });

  it("returns an empty list after an error: no answer and no request, even when an older answer exists", () => {
    expect(rowsOf(undefined, answer([{ id: 1 }], 12), false)).toEqual({
      rows: [],
      totalCount: 0,
    });
  });

  it("starts empty on a fresh mount: loading with nothing shown before", () => {
    expect(rowsOf(undefined, undefined, true)).toEqual({
      rows: [],
      totalCount: 0,
    });
  });
});
