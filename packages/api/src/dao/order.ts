import type { Prisma } from "../generated/prisma/client.js";

type Entry = Record<string, unknown>;

/**
 * The order of a list as an array. Entries of `nullsLast` columns put empty values last in both
 * directions, and `id` (ascending) closes the order unless an entry already names it: rows equal
 * in the requested order keep one fixed order, so paging neither repeats nor skips a row.
 * Always returns a new array, so a shared order constant is never changed.
 */
export const stableOrderBy = (
  orderBy: unknown,
  nullsLast: readonly string[] = []
): Entry[] => {
  const list = (
    Array.isArray(orderBy) ? orderBy : orderBy ? [orderBy] : []
  ).filter((o): o is Entry => !!o && typeof o === "object");

  const entries = list.map((entry): Entry => {
    const keys = Object.keys(entry);
    const [key] = keys;
    const value = key === undefined ? undefined : entry[key];

    if (
      keys.length === 1 &&
      nullsLast.includes(key) &&
      (value === "asc" || value === "desc")
    )
      return { [key]: { sort: value, nulls: "last" } };

    return { ...entry };
  });

  return list.some((o) => Object.keys(o).includes("id"))
    ? entries
    : [...entries, { id: "asc" }];
};

/** the order of a nested list that has no natural order */
export const byIdOrder = { id: "asc" } as const;

/** a gallery: by its order number, images with the same number by id */
export const galleryOrderBy: Prisma.ImageOrderByWithRelationInput[] = [
  { orderNumber: "asc" },
  { id: "asc" },
];

/** the dates of an event: by day, showings on one day by start time */
export const eventDateOrderBy: Prisma.EventDateOrderByWithRelationInput[] = [
  { date: "asc" },
  { begin: "asc" },
  { id: "asc" },
];
