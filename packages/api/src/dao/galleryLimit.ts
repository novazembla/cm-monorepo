import httpStatus from "http-status";
import { Prisma } from "../generated/prisma/client.js";
import type { ApiTransactionClient } from "../db/client.js";
import { ApiError } from "../utils/index.js";
import { GALLERY_LIMIT_MESSAGE, allowlist } from "./allowlist.js";
import type { Row } from "./model.js";

/** one gallery of one record: the model, the record's id and the relation that holds the images */
export interface GalleryTarget {
  model: Prisma.ModelName;
  id: number;
  key: string;
}

type Count = { _count: Record<string, number> } | null;

interface CountDelegate {
  findUnique(args: object): Promise<Count>;
}

const isPlain = (value: unknown): value is Row =>
  !!value && typeof value === "object" && !Array.isArray(value);

/** the ids of one reference or a list of them; anything else names none */
const idsOf = (refs: unknown): number[] =>
  (Array.isArray(refs) ? refs : refs === undefined ? [] : [refs]).flatMap(
    (ref) =>
      isPlain(ref) && Number.isInteger(ref.id) ? [ref.id as number] : []
  );

const delegateOf = (tx: ApiTransactionClient, model: Prisma.ModelName) =>
  (tx as unknown as Record<string, CountDelegate>)[
    model.charAt(0).toLowerCase() + model.slice(1)
  ];

/** the relations of the model that hold at most a number of rows */
export const limitedRelations = (
  model: Prisma.ModelName
): Array<{ key: string; max: number }> =>
  Object.entries(allowlist[model].relations).flatMap(([key, rule]) =>
    rule.max === undefined ? [] : [{ key, max: rule.max }]
  );

const maxOf = ({ model, key }: GalleryTarget): number => {
  const max = allowlist[model].relations[key]?.max;
  if (max === undefined) throw new Error(`${model}.${key} has no limit`);
  return max;
};

/**
 * A new row has exactly the gallery its input names (`set` and `connect`
 * without `disconnect`, each image once): nobody else can link to a row that
 * is not stored yet, so the input is all there is to count.
 */
export const assertNewGalleriesWithinLimit = (
  model: Prisma.ModelName,
  input: Row
): void => {
  for (const { key, max } of limitedRelations(model)) {
    const value = input[key];
    if (!isPlain(value)) continue;

    const ids = new Set([...idsOf(value.set), ...idsOf(value.connect)]);
    idsOf(value.disconnect).forEach((id) => {
      ids.delete(id);
    });

    if (ids.size > max)
      throw new ApiError(
        httpStatus.UNPROCESSABLE_ENTITY,
        GALLERY_LIMIT_MESSAGE
      );
  }
};

/** the limited galleries of one record that an update's input writes to */
export const limitedTargetsOf = (
  model: Prisma.ModelName,
  input: Row,
  id: number
): GalleryTarget[] =>
  limitedRelations(model)
    .filter(({ key }) => input[key] !== undefined)
    .map(({ key }) => ({ model, id, key }));

/**
 * The limited galleries that an upload's `connectWith` adds the new image to:
 * `{ locations: { connect: { id } } }` is the gallery of that location. A
 * value of another shape names none; the create refuses it.
 */
export const uploadGalleryTargets = (connectWith: Row): GalleryTarget[] => {
  const seen = new Set<string>();
  const targets: GalleryTarget[] = [];

  for (const [relationKey, rule] of Object.entries(allowlist.Image.relations)) {
    const value = connectWith[relationKey];
    if (!rule.into || !rule.link || !isPlain(value)) continue;

    for (const id of idsOf(value.connect)) {
      const target = { model: rule.link.target, id, key: rule.into };
      const name = `${target.model}:${id}:${target.key}`;
      if (seen.has(name)) continue;

      seen.add(name);
      targets.push(target);
    }
  }

  return targets;
};

/** the records in one fixed order, so two writes never lock them in opposite order */
const lockOrder = (targets: GalleryTarget[]) =>
  [...targets].sort((a, b) => a.model.localeCompare(b.model) || a.id - b.id);

/**
 * Locks the rows of the records as an update of them does, until the
 * transaction ends. A write that changes one of their galleries takes this
 * lock first, so those writes follow each other and each counts the result of
 * the one before.
 */
export const daoGalleryLock = async (
  tx: ApiTransactionClient,
  targets: GalleryTarget[]
): Promise<void> => {
  const locked = new Set<string>();

  for (const { model, id } of lockOrder(targets)) {
    if (locked.has(`${model}:${id}`)) continue;

    locked.add(`${model}:${id}`);
    await tx.$queryRaw`SELECT "id" FROM ${Prisma.raw(`"${model}"`)} WHERE "id" = ${id} FOR UPDATE`;
  }
};

/**
 * Counts each gallery as it is stored now, inside the transaction that wrote
 * it, and refuses when one holds more than its limit. The refusal ends the
 * transaction, so nothing of the write stays.
 */
export const daoGalleryAssertWithinLimit = async (
  tx: ApiTransactionClient,
  targets: GalleryTarget[],
  status: number
): Promise<void> => {
  for (const target of lockOrder(targets)) {
    const row = await delegateOf(tx, target.model).findUnique({
      where: { id: target.id },
      select: { _count: { select: { [target.key]: true } } },
    });

    if ((row?._count[target.key] ?? 0) > maxOf(target))
      throw new ApiError(status, GALLERY_LIMIT_MESSAGE);
  }
};
