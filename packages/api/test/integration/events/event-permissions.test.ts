/**
 * WP1 – what a non-editor may write (test plan Appendix A: E20, E31, E41–E48; §10 Q18, Q21, Q22).
 *
 * Q18: a non-editor may set only DRAFT, FORREVIEW or TRASHED and cannot change the owner;
 *      on create the owner is the caller.
 * Q21: a contributor may not set `isImported`.
 * Q22: re-sending an unchanged status the contributor could not set is allowed (REJECTED, SUGGESTION, IMPORTED);
 *      the exception is a PUBLISHED event: an owner's save of it sends it back to review (FORREVIEW, E48).
 * EV-5…EV-8 hold since the event data layer checks every write against the caller's rules; the variants below
 * pin what must keep working next to them (own owner, DRAFT, unchanged isImported, editors).
 * Tests assert the end state only ("rejected, or stored safely" are both fine).
 */
import type { EventsData } from "./types";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { berlin } from "../../support/time";
import {
  createPayload,
  dateRow,
  eventCreateMutationGQL,
  eventUpdateMutationGQL,
  updatePayload,
} from "./documents";
import { formStateOf } from "./helpers";

describe("contributor: owner (Q18)", () => {
  it("EV-5 a contributor cannot create an event owned by another user (owner.connect)", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const contributor = await api.loginAs("contributor");
    const data = createPayload({
      ownerId: base.users.editor.id,
      slugDe: "fremd-besessen",
      dates: [dateRow(berlin, "2030-06-01")],
    });

    await api.gql<EventsData>(
      eventCreateMutationGQL,
      { data },
      { as: contributor }
    );
    expect(
      await testDb().event.count({ where: { ownerId: base.users.editor.id } })
    ).toBe(0);
  });

  it("EV-5 a contributor cannot change the owner of an own event (owner.connect)", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const ev = await getFactories().event({
      ownerId: base.users.contributor.id,
      status: PublishStatus.DRAFT,
    });
    const contributor = await api.loginAs("contributor");

    await api.gql<EventsData>(
      eventUpdateMutationGQL,
      {
        id: ev.id,
        data: updatePayload({
          ...(await formStateOf(ev.id)),
          ownerId: base.users.editor.id,
        }),
      },
      { as: contributor }
    );
    expect(
      (await testDb().event.findUnique({ where: { id: ev.id } }))?.ownerId
    ).toBe(base.users.contributor.id);
  });

  it("EV-7 a contributor cannot make themselves administrator via eventUpdate owner.update (rejected, role unchanged)", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const ev = await getFactories().event({
      ownerId: base.users.contributor.id,
      status: PublishStatus.DRAFT,
      title: "Eigen",
    });
    const contributor = await api.loginAs("contributor");

    const data = {
      ...updatePayload({
        ...(await formStateOf(ev.id)),
        title: { de: "Eigen geändert", en: "Own changed" },
      }),
      owner: { update: { role: "administrator" } },
    };
    const res = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      { id: ev.id, data },
      { as: contributor }
    );
    expect(
      (
        await testDb().user.findUnique({
          where: { id: base.users.contributor.id },
        })
      )?.role
    ).toBe("contributor");
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect(
      (await testDb().event.findUnique({ where: { id: ev.id } }))?.title_de
    ).toBe("Eigen");
  });

  it("EV-7 a contributor cannot create an administrator via eventCreate owner.create (rejected, no new user)", async () => {
    const api = await startTestApi();
    const contributor = await api.loginAs("contributor");
    const usersBefore = await testDb().user.count();

    const data = {
      ...createPayload({
        ownerId: getBaseline().users.contributor.id,
        slugDe: "neuer-admin",
      }),
      // complete, valid nested create (all required User columns), so only a real guard can stop it
      owner: {
        create: {
          email: "evil-admin@test.local",
          firstName: "Evil",
          lastName: "Admin",
          password: "not-a-hash",
          role: "administrator",
          emailVerified: true,
          acceptedTerms: true,
        },
      },
    };
    const res = await api.gql<EventsData>(
      eventCreateMutationGQL,
      { data },
      { as: contributor }
    );
    expect(await testDb().user.count()).toBe(usersBefore);
    expect(
      await testDb().user.count({ where: { role: "administrator" } })
    ).toBe(1);
    expect(res.errors?.length ?? 0).toBeGreaterThan(0);
    expect(await testDb().event.count()).toBe(0);
  });
});

describe("contributor: status (Q18, Q22)", () => {
  it("EV-6 a contributor cannot create a PUBLISHED event", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const contributor = await api.loginAs("contributor");
    const data = createPayload({
      ownerId: base.users.contributor.id,
      slugDe: "selbst-publiziert",
      status: PublishStatus.PUBLISHED,
    });

    await api.gql<EventsData>(
      eventCreateMutationGQL,
      { data },
      { as: contributor }
    );
    expect(
      await testDb().event.count({ where: { status: PublishStatus.PUBLISHED } })
    ).toBe(0);
  });

  it("EV-6 a contributor cannot publish an own DRAFT event (status stays DRAFT)", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const ev = await getFactories().event({
      ownerId: base.users.contributor.id,
      status: PublishStatus.DRAFT,
    });
    const contributor = await api.loginAs("contributor");

    await api.gql<EventsData>(
      eventUpdateMutationGQL,
      {
        id: ev.id,
        data: updatePayload({
          ...(await formStateOf(ev.id)),
          status: PublishStatus.PUBLISHED,
        }),
      },
      { as: contributor }
    );
    expect(
      (await testDb().event.findUnique({ where: { id: ev.id } }))?.status
    ).toBe(PublishStatus.DRAFT);
  });

  it.each([
    ["DRAFT", PublishStatus.DRAFT, PublishStatus.FORREVIEW],
    ["FORREVIEW", PublishStatus.FORREVIEW, PublishStatus.DRAFT],
    ["TRASHED", PublishStatus.TRASHED, PublishStatus.DRAFT],
  ] as const)(
    "E43 a contributor sets %s on an own event",
    async (_name, target, start) => {
      const api = await startTestApi();
      const base = getBaseline();
      const ev = await getFactories().event({
        ownerId: base.users.contributor.id,
        status: start,
      });
      const contributor = await api.loginAs("contributor");

      const res = await api.gql<EventsData>(
        eventUpdateMutationGQL,
        {
          id: ev.id,
          data: updatePayload({
            ...(await formStateOf(ev.id)),
            status: target,
          }),
        },
        { as: contributor }
      );
      expect(res.errors).toBeUndefined();
      expect(res.data?.eventUpdate?.status).toBe(target);
      expect(
        (await testDb().event.findUnique({ where: { id: ev.id } }))?.status
      ).toBe(target);
    }
  );

  it("E48 a contributor saves an own event an editor PUBLISHED, re-sending status PUBLISHED: it goes back to review (FORREVIEW)", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const ev = await getFactories().event({
      ownerId: base.users.contributor.id,
      status: PublishStatus.DRAFT,
      title: "Vorher",
    });

    const editor = await api.loginAs("editor");
    const published = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      {
        id: ev.id,
        data: updatePayload({
          ...(await formStateOf(ev.id)),
          status: PublishStatus.PUBLISHED,
        }),
      },
      { as: editor }
    );
    expect(published.errors).toBeUndefined();

    const contributor = await api.loginAs("contributor");
    const form = await formStateOf(ev.id);
    expect(form.status).toBe(PublishStatus.PUBLISHED);
    const res = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      {
        id: ev.id,
        data: updatePayload({ ...form, title: { de: "Nachher", en: "After" } }),
      },
      { as: contributor }
    );
    expect(res.errors).toBeUndefined();
    const row = await testDb().event.findUnique({ where: { id: ev.id } });
    expect(row?.title_de).toBe("Nachher");
    expect(row?.status).toBe(PublishStatus.FORREVIEW);
  });
});

describe("editor path (guards the EV-5/EV-6 fixes)", () => {
  it("E46 an editor sets PUBLISHED and changes the owner", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const ev = await getFactories().event({
      ownerId: base.users.contributor.id,
      status: PublishStatus.FORREVIEW,
    });
    const editor = await api.loginAs("editor");

    const data = updatePayload({
      ...(await formStateOf(ev.id)),
      status: PublishStatus.PUBLISHED,
      ownerId: base.users.administrator.id,
    });
    const res = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      { id: ev.id, data },
      { as: editor }
    );
    expect(res.errors).toBeUndefined();
    expect(res.data?.eventUpdate).toMatchObject({
      status: PublishStatus.PUBLISHED,
      ownerId: base.users.administrator.id,
    });
    const row = await testDb().event.findUnique({ where: { id: ev.id } });
    expect(row?.status).toBe(PublishStatus.PUBLISHED);
    expect(row?.ownerId).toBe(base.users.administrator.id);
  });
});

describe("contributor: isImported (Q21)", () => {
  it("EV-8 a contributor cannot set isImported: true via eventCreate", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const contributor = await api.loginAs("contributor");
    const data = createPayload({
      ownerId: base.users.contributor.id,
      slugDe: "importiert",
      isImported: true,
    });

    await api.gql<EventsData>(
      eventCreateMutationGQL,
      { data },
      { as: contributor }
    );
    expect(await testDb().event.count({ where: { isImported: true } })).toBe(0);
  });

  it("EV-8 a contributor cannot set isImported: true via eventUpdate of an own event with isImported: false", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const ev = await getFactories().event({
      ownerId: base.users.contributor.id,
      status: PublishStatus.DRAFT,
      isImported: false,
    });
    const contributor = await api.loginAs("contributor");

    await api.gql<EventsData>(
      eventUpdateMutationGQL,
      {
        id: ev.id,
        data: updatePayload({
          ...(await formStateOf(ev.id)),
          isImported: true,
        }),
      },
      { as: contributor }
    );
    expect(await testDb().event.count({ where: { isImported: true } })).toBe(0);
  });
});

describe("the rules on the allowed side (variants of EV-5…EV-8)", () => {
  const FORBIDDEN = "FORBIDDEN";

  it("a contributor saves an own event with owner.connect on themselves", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const ev = await getFactories().event({
      ownerId: base.users.contributor.id,
      status: PublishStatus.DRAFT,
      title: "Eigen",
    });
    const contributor = await api.loginAs("contributor");

    const data = updatePayload({
      ...(await formStateOf(ev.id)),
      title: { de: "Eigen geändert", en: "Own changed" },
    });
    const res = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      { id: ev.id, data },
      { as: contributor }
    );

    expect(res.errors).toBeUndefined();
    const row = await testDb().event.findUnique({ where: { id: ev.id } });
    expect(row?.title_de).toBe("Eigen geändert");
    expect(row?.ownerId).toBe(base.users.contributor.id);
  });

  it("an editor creates an event for another user (owner.connect)", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const editor = await api.loginAs("editor");
    const data = createPayload({
      ownerId: base.users.contributor.id,
      slugDe: "fuer-andere",
      status: PublishStatus.PUBLISHED,
    });

    const res = await api.gql<EventsData>(
      eventCreateMutationGQL,
      { data },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data?.eventCreate).toMatchObject({
      ownerId: base.users.contributor.id,
      status: PublishStatus.PUBLISHED,
    });
  });

  it("a contributor creates an own DRAFT event", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const contributor = await api.loginAs("contributor");
    const data = createPayload({
      ownerId: base.users.contributor.id,
      slugDe: "entwurf",
      status: PublishStatus.DRAFT,
    });

    const res = await api.gql<EventsData>(
      eventCreateMutationGQL,
      { data },
      { as: contributor }
    );

    expect(res.errors).toBeUndefined();
    expect(res.data?.eventCreate).toMatchObject({
      ownerId: base.users.contributor.id,
      status: PublishStatus.DRAFT,
    });
    expect(
      (
        await testDb().event.findUnique({
          where: { id: res.data?.eventCreate?.id },
        })
      )?.isImported
    ).toBe(false);
  });

  it("a contributor cannot move an own event from FORREVIEW to PUBLISHED (refused, status unchanged)", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const ev = await getFactories().event({
      ownerId: base.users.contributor.id,
      status: PublishStatus.FORREVIEW,
    });
    const contributor = await api.loginAs("contributor");

    const res = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      {
        id: ev.id,
        data: updatePayload({
          ...(await formStateOf(ev.id)),
          status: PublishStatus.PUBLISHED,
        }),
      },
      { as: contributor }
    );

    expect(res.errors?.[0]?.extensions?.code).toBe(FORBIDDEN);
    expect(
      (await testDb().event.findUnique({ where: { id: ev.id } }))?.status
    ).toBe(PublishStatus.FORREVIEW);
  });

  it("a contributor cannot create an event for another user: refused with FORBIDDEN", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const contributor = await api.loginAs("contributor");
    const data = createPayload({
      ownerId: base.users.editor.id,
      slugDe: "fremd-forbidden",
    });

    const res = await api.gql<EventsData>(
      eventCreateMutationGQL,
      { data },
      { as: contributor }
    );

    expect(res.errors?.[0]?.extensions?.code).toBe(FORBIDDEN);
    expect(await testDb().event.count()).toBe(0);
  });

  it("an editor cannot create a user or change a role through owner.create or owner.update (rejected, nothing changed)", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const ev = await getFactories().event({
      ownerId: base.users.contributor.id,
      status: PublishStatus.DRAFT,
      title: "Eigen",
    });
    const editor = await api.loginAs("editor");
    const usersBefore = await testDb().user.count();

    const update = {
      ...updatePayload({
        ...(await formStateOf(ev.id)),
        title: { de: "Geändert", en: "Changed" },
      }),
      owner: { update: { role: "administrator" } },
    };
    const updateRes = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      { id: ev.id, data: update },
      { as: editor }
    );
    expect(updateRes.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
    expect(
      (
        await testDb().user.findUnique({
          where: { id: base.users.contributor.id },
        })
      )?.role
    ).toBe("contributor");
    expect(
      (await testDb().event.findUnique({ where: { id: ev.id } }))?.title_de
    ).toBe("Eigen");

    const create = {
      ...createPayload({
        ownerId: base.users.editor.id,
        slugDe: "neuer-admin-editor",
      }),
      owner: {
        create: {
          email: "evil-admin2@test.local",
          firstName: "Evil",
          lastName: "Admin",
          password: "not-a-hash",
          role: "administrator",
          emailVerified: true,
          acceptedTerms: true,
        },
      },
    };
    const createRes = await api.gql<EventsData>(
      eventCreateMutationGQL,
      { data: create },
      { as: editor }
    );
    expect(createRes.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");

    expect(await testDb().user.count()).toBe(usersBefore);
    expect(await testDb().event.count()).toBe(1);
  });

  it("owner: connect together with an update is rejected, for an editor too", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const ev = await getFactories().event({
      ownerId: base.users.contributor.id,
      status: PublishStatus.DRAFT,
    });
    const editor = await api.loginAs("editor");

    const data = {
      ...updatePayload(await formStateOf(ev.id)),
      owner: {
        connect: { id: base.users.contributor.id },
        update: { role: "administrator" },
      },
    };
    const res = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      { id: ev.id, data },
      { as: editor }
    );

    expect(res.errors?.[0]?.extensions?.code).toBe("BAD_USER_INPUT");
    expect(
      (
        await testDb().user.findUnique({
          where: { id: base.users.contributor.id },
        })
      )?.role
    ).toBe("contributor");
  });

  it("a contributor saves an own imported event that sends isImported: true unchanged", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const ev = await getFactories().event({
      ownerId: base.users.contributor.id,
      status: PublishStatus.DRAFT,
      isImported: true,
      title: "Importiert",
    });
    const contributor = await api.loginAs("contributor");

    const data = updatePayload({
      ...(await formStateOf(ev.id)),
      title: { de: "Importiert geändert", en: "Imported changed" },
    });
    expect(data.isImported).toBe(true);
    const res = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      { id: ev.id, data },
      { as: contributor }
    );

    expect(res.errors).toBeUndefined();
    const row = await testDb().event.findUnique({ where: { id: ev.id } });
    expect(row?.title_de).toBe("Importiert geändert");
    expect(row?.isImported).toBe(true);
  });

  it("a contributor creates an event with isImported: null (the default applies)", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const contributor = await api.loginAs("contributor");
    const data = {
      ...createPayload({
        ownerId: base.users.contributor.id,
        slugDe: "ohne-import",
      }),
      isImported: null,
    };

    const res = await api.gql<EventsData>(
      eventCreateMutationGQL,
      { data },
      { as: contributor }
    );

    expect(res.errors).toBeUndefined();
    expect(
      (
        await testDb().event.findUnique({
          where: { id: res.data?.eventCreate?.id },
        })
      )?.isImported
    ).toBe(false);
  });

  it("an editor sets isImported: true", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const ev = await getFactories().event({
      ownerId: base.users.contributor.id,
      status: PublishStatus.DRAFT,
      isImported: false,
    });
    const editor = await api.loginAs("editor");

    const res = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      {
        id: ev.id,
        data: updatePayload({
          ...(await formStateOf(ev.id)),
          isImported: true,
        }),
      },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    expect(
      (await testDb().event.findUnique({ where: { id: ev.id } }))?.isImported
    ).toBe(true);
  });

  it("an editor re-saving a PUBLISHED event keeps it PUBLISHED", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const ev = await getFactories().event({
      ownerId: base.users.contributor.id,
      status: PublishStatus.PUBLISHED,
      title: "Vorher",
    });
    const editor = await api.loginAs("editor");

    const res = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      {
        id: ev.id,
        data: updatePayload({
          ...(await formStateOf(ev.id)),
          title: { de: "Nachher", en: "After" },
        }),
      },
      { as: editor }
    );

    expect(res.errors).toBeUndefined();
    const row = await testDb().event.findUnique({ where: { id: ev.id } });
    expect(row?.title_de).toBe("Nachher");
    expect(row?.status).toBe(PublishStatus.PUBLISHED);
  });
});

describe("contributor: own place", () => {
  it("a contributor sets an own place with point, directions and place terms on an own event, and creates one", async () => {
    const api = await startTestApi();
    const base = getBaseline();
    const f = getFactories();
    const contributor = await api.loginAs("contributor");
    const taxonomy = await f.taxonomy({
      name: "Institution",
      modules: ["event"],
      terms: ["Museum"],
    });
    await testDb().setting.update({
      where: { key: "taxMapping" },
      data: {
        value: {
          json: {
            eventType: String(base.eventType.taxonomyId),
            typeOfInstitution: String(taxonomy.id),
          },
        },
      },
    });
    const placeTermId = taxonomy.terms[0].id;
    const place = {
      hasOwnPlace: true,
      fullAddress: {
        street1: "Parkweg",
        houseNumber: "7",
        postCode: "10115",
        city: "Berlin",
      },
      lat: 52.52,
      lng: 13.405,
      directions: "Vom Tor links",
    };
    const READ = `query ($id: Int) { event(id: $id) { hasOwnPlace lat lng directions placeTerms { id } } }`;
    const expected = {
      hasOwnPlace: true,
      lat: 52.52,
      lng: 13.405,
      directions: "Vom Tor links",
      placeTerms: [{ id: placeTermId }],
    };

    const created = await api.gql<EventsData>(
      eventCreateMutationGQL,
      {
        data: {
          ...createPayload({
            ownerId: base.users.contributor.id,
            slugDe: "eigener-ort-beitrag",
            status: PublishStatus.DRAFT,
          }),
          ...place,
          placeTerms: { connect: [{ id: placeTermId }] },
        },
      },
      { as: contributor }
    );
    expect(created.errors).toBeUndefined();
    const createdRead = await api.gql<EventsData>(
      READ,
      { id: created.data?.eventCreate.id },
      { as: contributor }
    );
    expect(createdRead.errors).toBeUndefined();
    expect(createdRead.data?.event).toEqual(expected);

    const own = await getFactories().event({
      ownerId: base.users.contributor.id,
      status: PublishStatus.DRAFT,
    });
    const updated = await api.gql<EventsData>(
      eventUpdateMutationGQL,
      {
        id: own.id,
        data: {
          ...updatePayload((await formStateOf(own.id)) as never),
          ...place,
          placeTerms: { set: [{ id: placeTermId }] },
        },
      },
      { as: contributor }
    );
    expect(updated.errors).toBeUndefined();
    const updatedRead = await api.gql<EventsData>(
      READ,
      { id: own.id },
      { as: contributor }
    );
    expect(updatedRead.errors).toBeUndefined();
    expect(updatedRead.data?.event).toEqual(expected);
  });
});
