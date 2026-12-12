/**
 * One image row can sit in the galleries of several records (a location and an event, or two events
 * after eventDuplicate). Reordering the gallery of one record leaves the order of the other gallery as
 * it was.
 *
 * Targets:
 * - packages/api/src/dao/model.ts › update (nested images update of orderNumber)
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories, testDb } from "../../support/db";
import { eventUpdateMutationGQL, updatePayload } from "../events/documents";
import { formStateOf } from "../events/helpers";

describe("a gallery that shares images with another record", () => {
  it("[BUG] KB-CV53DD reordering one gallery leaves the order of another gallery that shares an image unchanged", async () => {
    const api = await startTestApi();
    const editor = await api.loginAs("editor");
    const f = getFactories();
    const edited = await f.event({ images: 3 });
    const other = await f.event();
    const [a, b, c] = edited.images.map((i) => i.id);
    await testDb().event.update({
      where: { id: other.id },
      data: { images: { connect: [{ id: a }, { id: b }, { id: c }] } },
    });
    const orderOf = async (id: number) =>
      (
        await testDb().event.findUniqueOrThrow({
          where: { id },
          include: {
            images: { orderBy: [{ orderNumber: "asc" }, { id: "asc" }] },
          },
        })
      ).images.map((i) => i.id);
    expect(await orderOf(other.id)).toEqual([a, b, c]);

    const res = await api.gql(
      eventUpdateMutationGQL,
      {
        id: edited.id,
        data: updatePayload({
          ...(await formStateOf(edited.id)),
          images: [{ id: c }, { id: a }, { id: b }],
        }),
      },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(await orderOf(edited.id)).toEqual([c, a, b]);
    expect(await orderOf(other.id)).toEqual([a, b, c]);
  });
});
