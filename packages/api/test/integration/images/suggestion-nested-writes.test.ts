/**
 * Public `eventSuggestion`: nested Prisma writes to user records through the untyped JSON
 * inputs `terms` and `heroImage.update`.
 *
 * Intended behaviour: a public suggestion can only connect existing terms by id and set the alt
 * text, credits and crop position of its own suggestion image; every other nested operation is
 * rejected and nothing is written. In particular no user is created and no user is changed.
 */
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { ImageStatus } from "../../support/factories";
import { suggestionClaimKey } from "../../support/suggestion-claim";
import { hashPassword } from "../../support/passwords";
import { berlin } from "../../support/time";
import { EVENT_SUGGESTION } from "./documents";

const suggestion = (extra: Record<string, unknown>) => ({
  title: { de: "Hofkonzert", en: "Courtyard concert" },
  slug: { de: "hofkonzert", en: "courtyard-concert" },
  description: { de: "<p>Vorschlag</p>", en: "<p>Suggestion</p>" },
  address: "Hof 1",
  organiser: "Nachbarschaft",
  isFree: true,
  ticketFee: "",
  meta: {},
  dates: {
    create: [
      {
        date: berlin("2030-07-01 00:00").toISOString(),
        begin: berlin("2030-07-01 17:00").toISOString(),
        end: berlin("2030-07-01 19:00").toISOString(),
      },
    ],
  },
  ...extra,
});

describe("eventSuggestion nested writes to users", () => {
  it("an anonymous eventSuggestion cannot create an administrator through terms.create[].locations.create[].owner.create", async () => {
    const api = await startTestApi();
    await getFactories().user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const email = "suggested-admin@test.local";
    const usersBefore = await testDb().user.count();

    await api.gql(EVENT_SUGGESTION, {
      data: suggestion({
        terms: {
          create: [
            {
              name_de: "x",
              slug_de: "x",
              taxonomy: { connect: { id: getBaseline().eventType.taxonomyId } },
              locations: {
                create: [
                  {
                    status: 0,
                    owner: {
                      create: {
                        email,
                        firstName: "a",
                        lastName: "a",
                        password: await hashPassword("pw-suggested-admin"),
                        role: "administrator",
                        emailVerified: true,
                      },
                    },
                  },
                ],
              },
            },
          ],
        },
      }),
    });

    expect(await testDb().user.findFirst({ where: { email } })).toBeNull();
    expect(await testDb().user.count()).toBe(usersBefore);
  });

  it("an anonymous eventSuggestion cannot change password and role of the suggestions owner through heroImage.update.owner.update", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const owner = await f.user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const image = await f.image({
      ownerId: owner.id,
      type: "suggestion",
      status: ImageStatus.UPLOADED,
    });
    const { id: imageId } = image;
    const before = await testDb().user.findUnique({ where: { id: owner.id } });

    await api.gql(EVENT_SUGGESTION, {
      data: suggestion({
        heroImage: {
          connect: { id: imageId, claimKey: await suggestionClaimKey(image) },
          update: {
            owner: {
              update: {
                password: await hashPassword("pw-taken-over"),
                role: "administrator",
              },
            },
          },
        },
      }),
    });

    const after = await testDb().user.findUnique({ where: { id: owner.id } });
    expect({ role: after?.role, password: after?.password }).toEqual({
      role: before?.role,
      password: before?.password,
    });
  });
});

describe("eventSuggestion nested writes through the other relations of the hero image", () => {
  it("an anonymous eventSuggestion cannot change password and role of a staff account through heroImage.update.profileImageUsers.update: rejected, nothing created", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const owner = await f.user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const staff = getBaseline().users.editor;
    const image = await f.image({
      ownerId: owner.id,
      type: "suggestion",
      status: ImageStatus.UPLOADED,
    });
    const { id: imageId } = image;
    await testDb().user.update({
      where: { id: staff.id },
      data: { profileImageId: imageId },
    });
    const before = await testDb().user.findUnique({ where: { id: staff.id } });

    const res = await api.gql(EVENT_SUGGESTION, {
      data: suggestion({
        heroImage: {
          connect: { id: imageId, claimKey: await suggestionClaimKey(image) },
          update: {
            profileImageUsers: {
              update: {
                where: { id: staff.id },
                data: {
                  password: await hashPassword("pw-taken-over"),
                  role: "administrator",
                },
              },
            },
          },
        },
      }),
    });

    expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
    const after = await testDb().user.findUnique({ where: { id: staff.id } });
    expect({ role: after?.role, password: after?.password }).toEqual({
      role: before?.role,
      password: before?.password,
    });
    expect(await testDb().event.count()).toBe(0);
  });

  it("an anonymous eventSuggestion cannot create users through heroImage.update.heroImageEvents.create[].owner.create: rejected, nothing created", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const owner = await f.user({
      role: "editor",
      ownsSubmittedSuggestions: true,
    });
    const image = await f.image({
      ownerId: owner.id,
      type: "suggestion",
      status: ImageStatus.UPLOADED,
    });
    const { id: imageId } = image;
    const usersBefore = await testDb().user.count();

    const res = await api.gql(EVENT_SUGGESTION, {
      data: suggestion({
        heroImage: {
          connect: { id: imageId, claimKey: await suggestionClaimKey(image) },
          update: {
            heroImageEvents: {
              create: [
                {
                  title_de: "x",
                  slug_de: "x",
                  owner: {
                    create: {
                      email: "x@test.local",
                      firstName: "a",
                      lastName: "a",
                      password: await hashPassword("pw"),
                      role: "administrator",
                    },
                  },
                },
              ],
            },
          },
        },
      }),
    });

    expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
    expect(await testDb().user.count()).toBe(usersBefore);
    expect(await testDb().event.count()).toBe(0);
  });
});
