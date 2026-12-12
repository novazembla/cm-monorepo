/**
 * The admin's event form edits the German texts of gallery images only: its `images.update` entries carry
 * `alt_de` and `credits_de` and no English key. The English texts stored on an image must survive such a save,
 * also those of an image that a location's gallery uses too.
 */
import type { EventsData } from "./types";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getFactories, testDb } from "../../support/db";
import { eventUpdateMutationGQL, updatePayload } from "./documents";
import { formStateOf } from "./helpers";

describe("eventUpdate: a German-only gallery save", () => {
  it("changes the German texts and leaves the stored English texts of the images as they are, a shared image included", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const image = (n: number) => ({
      alt: { de: `Bild ${n}`, en: `Picture ${n}` },
      credits: { de: `Foto ${n}`, en: `Photo ${n}` },
    });
    const ev = await f.event({ images: [image(1), image(2)] });
    const [own, shared] = ev.images.map((i) => i.id);
    const location = await f.location({});
    await testDb().location.update({
      where: { id: location.id },
      data: { images: { connect: { id: shared } } },
    });
    const editor = await api.loginAs("editor");

    const { images: _images, ...rest } = updatePayload({
      ...(await formStateOf(ev.id)),
    });
    const res = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      {
        id: ev.id,
        data: {
          ...rest,
          images: {
            set: [{ id: shared }, { id: own }],
            update: [
              {
                where: { id: shared },
                data: {
                  orderNumber: 0,
                  alt_de: "Gemeinsam neu",
                  credits_de: "Foto neu",
                },
              },
              {
                where: { id: own },
                data: {
                  orderNumber: 1,
                  alt_de: "Eigenes neu",
                  credits_de: "Foto eigen",
                },
              },
            ],
          },
        },
      },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    const row = await testDb().event.findUniqueOrThrow({
      where: { id: ev.id },
      include: {
        images: { orderBy: [{ orderNumber: "asc" }, { id: "asc" }] },
      },
    });
    expect(
      row.images.map((i) => [
        i.id,
        i.alt_de,
        i.credits_de,
        i.alt_en,
        i.credits_en,
      ])
    ).toEqual([
      [shared, "Gemeinsam neu", "Foto neu", "Picture 2", "Photo 2"],
      [own, "Eigenes neu", "Foto eigen", "Picture 1", "Photo 1"],
    ]);
    // the location still has the shared image, with the same English texts
    const loc = await testDb().location.findUniqueOrThrow({
      where: { id: location.id },
      include: { images: true },
    });
    expect(loc.images.map((i) => [i.id, i.alt_en, i.credits_en])).toEqual([
      [shared, "Picture 2", "Photo 2"],
    ]);
  });
});
