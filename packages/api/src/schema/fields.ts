import type { ArgBuilder as ArgBuilderOf, FieldRef } from "@pothos/core";

import { DEFAULT_PAGE_SIZE } from "../config/index.js";
import { daoSharedMapTranslatedColumnsInRowToJson } from "../dao/index.js";

import type { builder } from "./builder.js";

type BuilderTypes = PothosSchemaTypes.ExtendDefaultTypes<
  typeof builder extends PothosSchemaTypes.SchemaBuilder<infer T> ? T : never
>;

type ObjectFieldBuilder = PothosSchemaTypes.ObjectFieldBuilder<
  BuilderTypes,
  object
>;

/**
 * A translated text: the columns `<column>_<lang>` of the row as one JSON
 * object keyed by the active languages (`{ de: …, en: … }`, a missing value is
 * `null`).
 */
export const translatedField = (
  t: ObjectFieldBuilder,
  column: string
): FieldRef<BuilderTypes, unknown, "Object"> =>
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
