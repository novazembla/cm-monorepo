import type { ArgBuilder as ArgBuilderOf } from "@pothos/core";

import { DEFAULT_PAGE_SIZE } from "../config";
import { daoSharedMapTranslatedColumnsInRowToJson } from "../dao";

import { builder } from "./builder";

type ObjectFieldBuilder = PothosSchemaTypes.ObjectFieldBuilder<
  PothosSchemaTypes.ExtendDefaultTypes<
    typeof builder extends PothosSchemaTypes.SchemaBuilder<infer T> ? T : never
  >,
  object
>;

/**
 * A translated text: the columns `<column>_<lang>` of the row as one JSON
 * object keyed by the active languages (`{ de: …, en: … }`, a missing value is
 * `null`).
 */
export const translatedField = (t: ObjectFieldBuilder, column: string) =>
  t.field({
    type: "JSON",
    resolve: (parent) =>
      daoSharedMapTranslatedColumnsInRowToJson(parent, column),
  });

type ArgBuilder = ArgBuilderOf<
  typeof builder extends PothosSchemaTypes.SchemaBuilder<infer T> ? T : never
>;

/**
 * The arguments of a paged list: `pageIndex` (default 0), `pageSize` (printed
 * default `DEFAULT_PAGE_SIZE`; a list asked without it uses the configured
 * page size, see `requestedPageSize`), `orderBy` and `where`.
 */
export const listArgs = (t: ArgBuilder) => ({
  pageIndex: t.int({ defaultValue: 0 }),
  pageSize: t.int({ defaultValue: DEFAULT_PAGE_SIZE }),
  orderBy: t({ type: "JSON" }),
  where: t({ type: "JSON" }),
});
