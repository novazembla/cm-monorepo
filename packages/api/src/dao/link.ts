import type { Prisma } from "../generated/prisma/client.js";
import { caslSubject, defineAbilityFor } from "@culturemap/core";
import type { AppAbility } from "@culturemap/core";

import { authorizationRejected } from "../errors/index.js";
import { getPrismaClient } from "../db/client.js";
import { allowlist, invalidInput } from "./allowlist.js";
import type { LinkRule, RelationAction } from "./allowlist.js";

type Row = Record<string, any>;

const delegateOf = (model: Prisma.ModelName): any =>
  (getPrismaClient() as any)[model.charAt(0).toLowerCase() + model.slice(1)];

/** the ids of one reference or a list of them */
const idsOf = (refs: unknown): number[] => {
  if (refs === undefined || refs === null) return [];

  return (Array.isArray(refs) ? refs : [refs]).map((ref: Row) => ref.id);
};

/** one relation of the input: the rows it newly links, and the images whose texts it writes */
interface Plan {
  key: string;
  rule: LinkRule;
  newIds: number[];
  written: Array<{ id: number; data: Row }>;
}

/**
 * The relations of the input whose rows are not the caller's own: what the
 * rules say about the caller and the rows it links to.
 *
 * - A row that is newly linked must exist (else invalid input) and the caller
 *   needs the rule's action on it (else access denied).
 * - Changing the texts of a linked image needs the right to update that image;
 *   a save that sends the stored values again changes nothing and needs none.
 * - Letting go of a row needs nothing: the right to change the record covers it.
 *
 * It runs after the checks of the record itself, so a caller who may not
 * change the record is refused first. The shape of the input was checked
 * before (`allowlist`).
 */
export const assertCanLink = async (
  ability: AppAbility,
  prismaModel: Prisma.ModelName,
  input: Row,
  stored: Row | null,
  action: RelationAction
): Promise<void> => {
  const entries = Object.entries(allowlist[prismaModel].relations).filter(
    ([key, rule]) =>
      rule.link && rule.on.includes(action) && input[key] !== undefined
  );

  if (entries.length === 0) return;

  const toMany = entries.filter(([, rule]) => !rule.link!.column);

  // the rows that are linked now: only a stored record has any, and only lists need them
  let linkedNow: Row = {};
  if (stored && toMany.length > 0) {
    linkedNow =
      (await delegateOf(prismaModel).findUnique({
        where: { id: stored.id },
        select: Object.fromEntries(
          toMany.map(([key]) => [key, { select: { id: true } }])
        ),
      })) ?? {};
  }

  const plans: Plan[] = entries.map(([key, rule]) => {
    const link = rule.link!;
    const value = input[key] as Row;

    if (link.column) {
      const storedId: number | null = stored?.[link.column] ?? null;
      const connectId: number | undefined = value.connect?.id;
      const target = connectId ?? storedId;

      if (link.writesImages && value.update && target === null)
        throw invalidInput(key);

      return {
        key,
        rule: link,
        newIds:
          connectId !== undefined && connectId !== storedId ? [connectId] : [],
        written:
          link.writesImages && value.update
            ? [{ id: target as number, data: value.update }]
            : [],
      };
    }

    const linked = new Set<number>(
      ((linkedNow[key] as Row[] | undefined) ?? []).map((row) => row.id)
    );
    const connected = idsOf(value.connect);
    const set = value.set === undefined ? undefined : idsOf(value.set);
    const afterwards = new Set<number>(set ?? [...linked, ...connected]);
    idsOf(value.disconnect).forEach((id) => {
      afterwards.delete(id);
    });

    const written: Plan["written"] = [];
    ((value.update as Row[] | undefined) ?? []).forEach((one) => {
      // only an image of the gallery that results from this save can be changed through it
      if (!afterwards.has(one.where.id)) throw invalidInput(key);

      written.push({ id: one.where.id, data: one.data });
    });

    return {
      key,
      rule: link,
      newIds: [...connected, ...(set ?? [])].filter((id) => !linked.has(id)),
      written,
    };
  });

  // one load per kind of target
  const wanted = new Map<Prisma.ModelName, Set<number>>();
  plans.forEach(({ rule, newIds, written }) => {
    const ids = wanted.get(rule.target) ?? new Set<number>();
    [...newIds, ...written.map((one) => one.id)].forEach((id) => {
      ids.add(id);
    });
    wanted.set(rule.target, ids);
  });

  const rows = new Map<Prisma.ModelName, Map<number, Row>>();
  for (const [target, ids] of wanted) {
    const found: Row[] =
      ids.size === 0
        ? []
        : await delegateOf(target).findMany({
            where: { id: { in: [...ids] } },
          });
    rows.set(target, new Map(found.map((row) => [row.id, row])));
  }

  const parents = new Map<Prisma.ModelName, Map<number, Row>>();
  for (const { rule, newIds } of plans) {
    if (!rule.parent || newIds.length === 0) continue;

    const parentIds = newIds
      .map((id) => rows.get(rule.target)!.get(id)?.[rule.parent!.column])
      .filter((id): id is number => typeof id === "number");

    const found: Row[] = await delegateOf(rule.parent.target).findMany({
      where: { id: { in: parentIds } },
    });
    parents.set(
      rule.parent.target,
      new Map([
        ...(parents.get(rule.parent.target) ?? []),
        ...found.map((row): [number, Row] => [row.id, row]),
      ])
    );
  }

  plans.forEach(({ key, rule, newIds, written }) => {
    const targets = rows.get(rule.target)!;

    newIds.forEach((id) => {
      const row = targets.get(id);
      if (!row) throw invalidInput(key);

      if (rule.parent) {
        const parent = parents
          .get(rule.parent.target)
          ?.get(row[rule.parent.column]);
        if (!parent) throw invalidInput(key);

        if (!ability.can(rule.action, caslSubject(rule.parent.subject, parent)))
          throw authorizationRejected();
        return;
      }

      const subject = caslSubject(rule.subject, row);
      if (
        !ability.can(rule.action, subject) &&
        !(rule.action === "read" && defineAbilityFor(null).can("read", subject))
      )
        throw authorizationRejected();
    });

    written.forEach(({ id, data }) => {
      const row = targets.get(id);
      if (!row) throw invalidInput(key);

      // the order of a gallery belongs to the record that holds it and every save of the form writes it
      const changes = Object.keys(data).some(
        (column) =>
          column !== "orderNumber" &&
          data[column] !== undefined &&
          data[column] !== row[column]
      );

      if (changes && !ability.can("update", caslSubject(rule.subject, row)))
        throw authorizationRejected();
    });
  });
};

/**
 * Every id is a row of `model` that belongs to the parent `parentId` through
 * `parentColumn`; otherwise the input is refused as a whole. For lists of ids
 * that a caller sends next to the parent's id (the stops of a tour).
 */
export const assertChildrenOf = async (
  model: Prisma.ModelName,
  parentColumn: string,
  parentId: number,
  ids: number[],
  field: string
): Promise<void> => {
  const unique = [...new Set(ids)];

  const rows: Row[] = await delegateOf(model).findMany({
    where: { id: { in: unique } },
    select: { id: true, [parentColumn]: true },
  });

  if (
    rows.length !== unique.length ||
    rows.some((row) => row[parentColumn] !== parentId)
  )
    throw invalidInput(field);
};
