import type { Prisma } from "../generated/prisma/client.js";
import { caslSubject, defineAbilityFor } from "@culturemap/core";
import type { AppAbility } from "@culturemap/core";

import { authorizationRejected } from "../errors/index.js";
import { getPrismaClient } from "../db/client.js";
import type { ApiDbClient } from "../db/client.js";
import { allowlist, invalidInput } from "./allowlist.js";
import type { ModelDelegate, Row } from "./model.js";
import type { LinkRule, RelationAction } from "./allowlist.js";

type IdRow = Row & { id: number };

/** what a write sends for one relation: the parts the allowlist lets through */
interface RelationInput {
  connect?: { id?: number };
  set?: unknown;
  disconnect?: unknown;
  update?: unknown;
}

const delegateOf = (
  model: Prisma.ModelName,
  client: ApiDbClient = getPrismaClient()
): ModelDelegate =>
  (client as unknown as Record<string, ModelDelegate>)[
    model.charAt(0).toLowerCase() + model.slice(1)
  ];

/** the ids of one reference or a list of them */
const idsOf = (refs: unknown): number[] => {
  if (refs === undefined || refs === null) return [];

  return (Array.isArray(refs) ? refs : [refs]).map((ref: IdRow) => ref.id);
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
 * before (`allowlist`). `client` is the transaction's client when the write is
 * one step of a transaction: the reads then use its connection.
 */
export const assertCanLink = async (
  ability: AppAbility,
  prismaModel: Prisma.ModelName,
  input: Row,
  stored: Row | null,
  action: RelationAction,
  client?: ApiDbClient
): Promise<void> => {
  const entries = Object.entries(allowlist[prismaModel].relations).flatMap(
    ([key, rule]) =>
      rule.link && rule.on.includes(action) && input[key] !== undefined
        ? [{ key, link: rule.link }]
        : []
  );

  if (entries.length === 0) return;

  const toMany = entries.filter(({ link }) => !link.column);

  // the rows that are linked now: only a stored record has any, and only lists need them
  let linkedNow: Record<string, IdRow[] | undefined> = {};
  if (stored && toMany.length > 0) {
    linkedNow =
      ((await delegateOf(prismaModel, client).findUnique({
        where: { id: stored.id },
        select: Object.fromEntries(
          toMany.map(({ key }) => [key, { select: { id: true } }])
        ),
      })) as Record<string, IdRow[] | undefined> | null) ?? {};
  }

  const plans: Plan[] = entries.map(({ key, link }) => {
    const value = input[key] as RelationInput;

    if (link.column) {
      const storedId =
        (stored?.[link.column] as number | null | undefined) ?? null;
      const connectId = value.connect?.id;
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
            ? [{ id: target as number, data: value.update as Row }]
            : [],
      };
    }

    const linked = new Set<number>((linkedNow[key] ?? []).map((row) => row.id));
    const connected = idsOf(value.connect);
    const set = value.set === undefined ? undefined : idsOf(value.set);
    const afterwards = new Set<number>(set ?? [...linked, ...connected]);
    idsOf(value.disconnect).forEach((id) => {
      afterwards.delete(id);
    });

    const written: Plan["written"] = [];
    (
      (value.update as
        | Array<{ where: { id: number }; data: Row }>
        | undefined) ?? []
    ).forEach((one) => {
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
    const found =
      ids.size === 0
        ? []
        : ((await delegateOf(target, client).findMany({
            where: { id: { in: [...ids] } },
          })) as IdRow[]);
    rows.set(target, new Map(found.map((row) => [row.id, row])));
  }

  const parents = new Map<Prisma.ModelName, Map<number, Row>>();
  for (const { rule, newIds } of plans) {
    const parentRule = rule.parent;
    if (!parentRule || newIds.length === 0) continue;

    const parentIds = newIds
      .map((id) => rows.get(rule.target)?.get(id)?.[parentRule.column])
      .filter((id): id is number => typeof id === "number");

    const found = (await delegateOf(parentRule.target, client).findMany({
      where: { id: { in: parentIds } },
    })) as IdRow[];
    parents.set(
      parentRule.target,
      new Map([
        ...(parents.get(parentRule.target) ?? []),
        ...found.map((row): [number, Row] => [row.id, row]),
      ])
    );
  }

  plans.forEach(({ key, rule, newIds, written }) => {
    const targets = rows.get(rule.target) ?? new Map<number, Row>();

    newIds.forEach((id) => {
      const row = targets.get(id);
      if (!row) throw invalidInput(key);

      if (rule.parent) {
        const parent = parents
          .get(rule.parent.target)
          ?.get(row[rule.parent.column] as number);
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

  const rows = await delegateOf(model).findMany({
    where: { id: { in: unique } },
    select: { id: true, [parentColumn]: true },
  });

  if (
    rows.length !== unique.length ||
    rows.some((row) => row[parentColumn] !== parentId)
  )
    throw invalidInput(field);
};
