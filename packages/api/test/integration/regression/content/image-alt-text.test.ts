/**
 * Image alt texts are written per language (`alt_<lang>`), an empty value as "".
 * The payload is the one the admin event form builds for the event's own hero image
 * (`heroImage: { connect: { id }, update: { cropPosition, alt_<lang>, credits_<lang> } }`).
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../../support/api";
import { getFactories, testDb } from "../../../support/db";
import { eventUpdateMutationGQL, updatePayload } from "../../events/documents";
import { formStateOf } from "../../events/helpers";
import { expectFound } from "../../../support/graphql-result";

describe("event hero image alt text", () => {
  it("an event update with an empty English alt text clears the image's English alt text and keeps the German one", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({ heroImage: true });
    const form = await formStateOf(ev.id);
    const imageId = expectFound(form.heroImage, "form.heroImage").id;
    await testDb().image.update({
      where: { id: imageId },
      data: {
        alt_de: "Bühne",
        alt_en: "Stage",
        credits_de: "A",
        credits_en: "A",
      },
    });

    const editor = await api.loginAs("editor");
    const data = updatePayload({
      ...form,
      heroImage: {
        id: imageId,
        cropPosition: 0,
        alt: { de: "Bühne", en: "" },
        credits: { de: "A", en: "A" },
      },
    });
    expect(data.heroImage).toEqual({
      connect: { id: imageId },
      update: {
        cropPosition: 0,
        alt_de: "Bühne",
        alt_en: "",
        credits_de: "A",
        credits_en: "A",
      },
    });
    const res = await api.gql(
      eventUpdateMutationGQL,
      { id: ev.id, data },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();

    const image = await testDb().image.findUnique({ where: { id: imageId } });
    expect(image).toMatchObject({
      alt_de: "Bühne",
      alt_en: "",
      credits_de: "A",
      credits_en: "A",
    });
    expect(
      (await testDb().event.findUnique({ where: { id: ev.id } }))?.heroImageId
    ).toBe(imageId);
  });
});
