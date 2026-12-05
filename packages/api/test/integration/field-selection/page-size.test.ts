/**
 * The page size of a list when the caller says nothing, or says it in different ways
 * (`schema/helpers/requestedPageSize.ts`). The site config's page size is 2 in this file and the
 * data set is larger, so the page size that applied shows in the number of rows:
 * - `pageSize: 3` written into the document: 3 rows;
 * - no `pageSize`: the configured page size, 2 rows;
 * - a variable that is sent: its value;
 * - a variable that is declared and not sent: the configured page size;
 * - a variable with a default in the operation (`$ps: Int = 3`) and not sent: the default, 3 rows,
 *   and the sent value when one is sent.
 */
import { expectData } from "../../support/graphql-result";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories } from "../../support/db";

type PageData = Record<
  string,
  { totalCount?: number } & Record<string, unknown>
>;

// the first call of a file decides the site config
const startApi = () => startTestApi({ config: { defaultPageSize: 2 } });

const KINDS = [
  { root: "tours", make: () => getFactories().tour() },
  { root: "events", make: () => getFactories().event() },
] as const;

async function seeded(kind: (typeof KINDS)[number]) {
  const api = await startApi();
  for (let i = 0; i < 5; i += 1) await kind.make();
  const editor = await api.loginAs("editor");
  return { api, as: { as: editor } };
}

describe.each(KINDS)("$root: page size", (kind) => {
  const rows = (data: PageData) => data[kind.root][kind.root];

  it("a pageSize written into the document is used", async () => {
    const { api, as } = await seeded(kind);

    const res = await api.gql(
      `query { ${kind.root}(pageSize: 3) { totalCount ${kind.root} { id } } }`,
      {},
      as
    );

    expect(res.errors).toBeUndefined();
    const resData = expectData<PageData>(res);
    expect(resData[kind.root].totalCount).toBe(5);
    expect(rows(resData)).toHaveLength(3);
  });

  it("no pageSize uses the configured page size", async () => {
    const { api, as } = await seeded(kind);

    const res = await api.gql(
      `query { ${kind.root} { totalCount ${kind.root} { id } } }`,
      {},
      as
    );

    expect(res.errors).toBeUndefined();
    const resData = expectData<PageData>(res);
    expect(resData[kind.root].totalCount).toBe(5);
    expect(rows(resData)).toHaveLength(2);
  });

  it("a variable that is sent is used", async () => {
    const { api, as } = await seeded(kind);

    const res = await api.gql(
      `query ($ps: Int) { ${kind.root}(pageSize: $ps) { ${kind.root} { id } } }`,
      { ps: 4 },
      as
    );

    expect(res.errors).toBeUndefined();
    const resData = expectData<PageData>(res);
    expect(rows(resData)).toHaveLength(4);
  });

  it("a variable that is declared and not sent uses the configured page size", async () => {
    const { api, as } = await seeded(kind);

    const res = await api.gql(
      `query ($ps: Int) { ${kind.root}(pageSize: $ps) { totalCount ${kind.root} { id } } }`,
      {},
      as
    );

    expect(res.errors).toBeUndefined();
    const resData = expectData<PageData>(res);
    expect(resData[kind.root].totalCount).toBe(5);
    expect(rows(resData)).toHaveLength(2);
  });

  it("a variable with a default in the operation that is not sent uses that default", async () => {
    const { api, as } = await seeded(kind);

    const res = await api.gql(
      `query ($ps: Int = 3) { ${kind.root}(pageSize: $ps) { ${kind.root} { id } } }`,
      {},
      as
    );

    expect(res.errors).toBeUndefined();
    const resData = expectData<PageData>(res);
    expect(rows(resData)).toHaveLength(3);
  });

  it("a variable with a default in the operation that is sent uses the sent value", async () => {
    const { api, as } = await seeded(kind);

    const res = await api.gql(
      `query ($ps: Int = 3) { ${kind.root}(pageSize: $ps) { ${kind.root} { id } } }`,
      { ps: 4 },
      as
    );

    expect(res.errors).toBeUndefined();
    const resData = expectData<PageData>(res);
    expect(rows(resData)).toHaveLength(4);
  });
});
