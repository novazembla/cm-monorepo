/**
 * What a link holder's save does to the record: it is stored for review whatever status was sent, the
 * link notes when it saved, the owner is neither needed nor changeable, a save of another record is
 * refused, and the record answers whether its last change came through a link (only to callers who
 * manage links). The stale-save answer is the one every caller gets.
 *
 * Targets:
 * - packages/api/src/schema/helpers/shareSave.ts › withShareReview, shareSaved
 * - packages/api/src/schema/location.ts › locationUpdate, Location.lastSavedByShareLink
 * - packages/api/src/schema/event.ts › eventUpdate, Event.lastSavedByShareLink
 * - packages/api/src/dao/shareLink.ts › daoShareLinkSavedLast
 */
import { describe, expect, it } from "vitest";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { startTestApi } from "../../support/api";
import { PublishStatus } from "../../support/factories";
import { apiModule, holdCall } from "../../support/interleave";
import { expectData } from "../../support/graphql-result";
import { createShareLink, shareLogin } from "../../support/share";
import { berlin } from "../../support/time";
import {
  dateRow,
  eventUpdateMutationGQL,
  updatePayload,
} from "../events/documents";
import { formStateOf } from "../events/helpers";

const LOCATION_UPDATE =
  "mutation ($id: Int!, $data: LocationUpsertInput!) { locationUpdate(id: $id, data: $data) { id status } }";
const SAVED_BY_LINK_LOCATION =
  "query ($id: Int!) { location(id: $id) { id lastSavedByShareLink } }";
const SAVED_BY_LINK_EVENT =
  "query ($id: Int!) { event(id: $id) { id lastSavedByShareLink } }";

const code = (res: { errors?: { extensions?: { code?: string } }[] }) =>
  res.errors?.[0]?.extensions?.code;

/** The data of a location save without the owner: what a link holder's form sends. */
const locationData = async (id: number, status: number, title?: string) => {
  const row = await testDb().location.findUniqueOrThrow({ where: { id } });
  return {
    title: { de: title ?? row.title_de, en: row.title_en },
    slug: { de: row.slug_de, en: row.slug_en },
    status,
  };
};

const sharedLocation = async (status: number) => {
  const api = await startTestApi();
  const ownerId = getBaseline().users.contributor.id;
  const loc = await getFactories().location({ status, ownerId });
  const link = await createShareLink("Location", loc.id);
  const session = await shareLogin(api, link.token);
  return { api, loc, link, as: { token: session.accessToken }, ownerId };
};

const storedStatus = async (id: number) =>
  (await testDb().location.findUniqueOrThrow({ where: { id } })).status;

describe("a location save by a link holder", () => {
  it("is stored FORREVIEW whatever status the form sent, also on a published record", async () => {
    const { api, loc, as } = await sharedLocation(PublishStatus.PUBLISHED);

    for (const sent of [
      PublishStatus.PUBLISHED,
      PublishStatus.DRAFT,
      PublishStatus.REJECTED,
      PublishStatus.TRASHED,
      PublishStatus.FORREVIEW,
    ]) {
      await testDb().location.update({
        where: { id: loc.id },
        data: { status: PublishStatus.PUBLISHED },
      });
      const res = await api.gql<{ locationUpdate: { status: number } }>(
        LOCATION_UPDATE,
        { id: loc.id, data: await locationData(loc.id, sent) },
        as
      );

      expect(
        expectData<{ locationUpdate: { status: number } }>(res).locationUpdate
          .status
      ).toBe(PublishStatus.FORREVIEW);
      expect(await storedStatus(loc.id)).toBe(PublishStatus.FORREVIEW);
    }
  });

  it("stores a draft as FORREVIEW", async () => {
    const { api, loc, as } = await sharedLocation(PublishStatus.DRAFT);

    const res = await api.gql(
      LOCATION_UPDATE,
      {
        id: loc.id,
        data: await locationData(loc.id, PublishStatus.DRAFT, "Neu"),
      },
      as
    );

    expect(res.errors).toBeUndefined();
    const row = await testDb().location.findUniqueOrThrow({
      where: { id: loc.id },
    });
    expect(row.status).toBe(PublishStatus.FORREVIEW);
    expect(row.title_de).toBe("Neu");
  });

  it("needs no owner and leaves the stored owner as it is", async () => {
    const { api, loc, as, ownerId } = await sharedLocation(PublishStatus.DRAFT);

    const res = await api.gql(
      LOCATION_UPDATE,
      { id: loc.id, data: await locationData(loc.id, PublishStatus.FORREVIEW) },
      as
    );

    expect(res.errors).toBeUndefined();
    expect(
      (await testDb().location.findUniqueOrThrow({ where: { id: loc.id } }))
        .ownerId
    ).toBe(ownerId);
  });

  it("passes with the stored owner sent again and is refused with another owner", async () => {
    const { api, loc, as, ownerId } = await sharedLocation(PublishStatus.DRAFT);
    const data = await locationData(loc.id, PublishStatus.FORREVIEW);

    const same = await api.gql(
      LOCATION_UPDATE,
      { id: loc.id, data: { ...data, owner: { connect: { id: ownerId } } } },
      as
    );
    const other = await api.gql(
      LOCATION_UPDATE,
      {
        id: loc.id,
        data: {
          ...data,
          owner: { connect: { id: getBaseline().users.editor.id } },
        },
      },
      as
    );

    expect(same.errors).toBeUndefined();
    expect(code(other)).toBe("FORBIDDEN");
    expect(
      (await testDb().location.findUniqueOrThrow({ where: { id: loc.id } }))
        .ownerId
    ).toBe(ownerId);
  });

  it("notes the time on the link that saved, and only on that link", async () => {
    const { api, loc, link, as } = await sharedLocation(PublishStatus.DRAFT);
    const second = await createShareLink("Location", loc.id);
    const before = Date.now();

    await api.gql(
      LOCATION_UPDATE,
      { id: loc.id, data: await locationData(loc.id, PublishStatus.FORREVIEW) },
      as
    );

    const saved = await testDb().shareLink.findUniqueOrThrow({
      where: { id: link.id },
    });
    const untouched = await testDb().shareLink.findUniqueOrThrow({
      where: { id: second.id },
    });
    expect(saved.lastSavedAt?.getTime()).toBeGreaterThanOrEqual(before);
    expect(untouched.lastSavedAt).toBeNull();
  });

  it("does not note a time when the save is refused", async () => {
    const { api, link, as } = await sharedLocation(PublishStatus.DRAFT);
    const other = await getFactories().location({
      status: PublishStatus.DRAFT,
    });

    const res = await api.gql(
      LOCATION_UPDATE,
      {
        id: other.id,
        data: await locationData(other.id, PublishStatus.FORREVIEW),
      },
      as
    );

    expect(code(res)).toBe("FORBIDDEN");
    expect(
      (await testDb().shareLink.findUniqueOrThrow({ where: { id: link.id } }))
        .lastSavedAt
    ).toBeNull();
    expect(await storedStatus(other.id)).toBe(PublishStatus.DRAFT);
  });
});

describe("an event save by a link holder", () => {
  const sharedEvent = async (status: number) => {
    const api = await startTestApi();
    const ev = await getFactories().event({
      status,
      ownerId: getBaseline().users.contributor.id,
      dates: [{ day: "2030-05-01" }],
    });
    const link = await createShareLink("Event", ev.id);
    const session = await shareLogin(api, link.token);
    return { api, ev, link, as: { token: session.accessToken } };
  };

  /** The data of the update form without the owner, the way a link holder's form sends it. */
  const eventData = async (
    id: number,
    change: Record<string, unknown> = {}
  ) => {
    const { owner: _owner, ...rest } = updatePayload({
      ...(await formStateOf(id)),
      ...change,
    }) as { owner: unknown };
    return rest;
  };

  it("saves the whole form without the owner and stores it FORREVIEW", async () => {
    const { api, ev, as } = await sharedEvent(PublishStatus.PUBLISHED);

    const res = await api.gql(
      eventUpdateMutationGQL,
      {
        id: ev.id,
        data: await eventData(ev.id, {
          status: PublishStatus.PUBLISHED,
          title: { de: "Neuer Titel", en: "New title" },
        }),
      },
      as
    );

    expect(res.errors).toBeUndefined();
    const row = await testDb().event.findUniqueOrThrow({
      where: { id: ev.id },
      include: { dates: true },
    });
    expect(row.status).toBe(PublishStatus.FORREVIEW);
    expect(row.title_de).toBe("Neuer Titel");
    expect(row.dates).toHaveLength(1);
  });

  it("is refused for another event and for an imported flag that changes", async () => {
    const { api, ev, as } = await sharedEvent(PublishStatus.DRAFT);
    const other = await getFactories().event({ status: PublishStatus.DRAFT });

    const foreign = await api.gql(
      eventUpdateMutationGQL,
      { id: other.id, data: await eventData(other.id) },
      as
    );
    const imported = await api.gql(
      eventUpdateMutationGQL,
      { id: ev.id, data: await eventData(ev.id, { isImported: true }) },
      as
    );

    expect(code(foreign)).toBe("FORBIDDEN");
    expect(code(imported)).toBe("FORBIDDEN");
    expect(
      (await testDb().event.findUniqueOrThrow({ where: { id: ev.id } }))
        .isImported
    ).toBe(false);
  });

  it("answers a stale save as every caller gets it: the record is being changed by someone else", async () => {
    const { api, ev, as } = await sharedEvent(PublishStatus.DRAFT);
    const eventDao =
      await apiModule<typeof import("../../../src/dao/event")>("dao/event");
    const hold = holdCall(eventDao.daoEvent, "update");
    const data = await eventData(ev.id, {
      dates: [dateRow(berlin, "2030-06-10", "10:00", "12:00")],
    });

    const saving = api.gql(eventUpdateMutationGQL, { id: ev.id, data }, as);
    await hold.reached;
    await testDb().eventDate.updateMany({
      where: { eventId: ev.id },
      data: { begin: new Date("2030-05-01T07:00:00Z") },
    });
    hold.release();
    const res = await saving;

    expect(res.errors?.[0]?.message).toBe(
      "The record is being changed by someone else, please try again"
    );
  });
});

describe("Location.lastSavedByShareLink and Event.lastSavedByShareLink", () => {
  it("is false before a link saved, true after it, and false again after an editor saved", async () => {
    const { api, loc, as } = await sharedLocation(PublishStatus.DRAFT);
    const editor = await api.loginAs("editor");
    const read = async () =>
      expectData<{ location: { lastSavedByShareLink: boolean | null } }>(
        await api.gql(SAVED_BY_LINK_LOCATION, { id: loc.id }, { as: editor })
      ).location.lastSavedByShareLink;

    expect(await read()).toBe(false);

    await api.gql(
      LOCATION_UPDATE,
      { id: loc.id, data: await locationData(loc.id, PublishStatus.FORREVIEW) },
      as
    );
    expect(await read()).toBe(true);

    const ownerId = (
      await testDb().location.findUniqueOrThrow({ where: { id: loc.id } })
    ).ownerId;
    const edited = await api.gql(
      LOCATION_UPDATE,
      {
        id: loc.id,
        data: {
          ...(await locationData(loc.id, PublishStatus.DRAFT, "Editor")),
          owner: { connect: { id: ownerId } },
        },
      },
      { as: editor }
    );
    expect(edited.errors).toBeUndefined();
    expect(await read()).toBe(false);
  });

  it("is false in the answer of an editor's save that publishes a location a link holder changed, and in the next read", async () => {
    const { api, loc, as } = await sharedLocation(PublishStatus.PUBLISHED);
    const editor = await api.loginAs("editor");
    await api.gql(
      LOCATION_UPDATE,
      { id: loc.id, data: await locationData(loc.id, PublishStatus.FORREVIEW) },
      as
    );
    const read = async () =>
      expectData<{ location: { lastSavedByShareLink: boolean | null } }>(
        await api.gql(SAVED_BY_LINK_LOCATION, { id: loc.id }, { as: editor })
      ).location.lastSavedByShareLink;
    expect(await read()).toBe(true);

    const ownerId = (
      await testDb().location.findUniqueOrThrow({ where: { id: loc.id } })
    ).ownerId;
    const published = await api.gql<{
      locationUpdate: { status: number; lastSavedByShareLink: boolean | null };
    }>(
      "mutation ($id: Int!, $data: LocationUpsertInput!) { locationUpdate(id: $id, data: $data) { id status lastSavedByShareLink updatedAt } }",
      {
        id: loc.id,
        data: {
          ...(await locationData(loc.id, PublishStatus.PUBLISHED)),
          owner: { connect: { id: ownerId } },
        },
      },
      { as: editor }
    );

    expect(
      expectData<typeof published.data & object>(published).locationUpdate
    ).toMatchObject({
      status: PublishStatus.PUBLISHED,
      lastSavedByShareLink: false,
    });
    expect(await read()).toBe(false);
  });

  it("is false in the answer of an editor's save that publishes an event a link holder changed, and in the next read", async () => {
    const api = await startTestApi();
    const contributorId = getBaseline().users.contributor.id;
    const ev = await getFactories().event({
      status: PublishStatus.PUBLISHED,
      ownerId: contributorId,
      dates: [{ day: "2030-05-01" }],
    });
    const link = await createShareLink("Event", ev.id);
    const session = await shareLogin(api, link.token);
    const editor = await api.loginAs("editor");
    const { owner: _owner, ...holderData } = updatePayload({
      ...(await formStateOf(ev.id)),
      title: { de: "Vom Link", en: "From the link" },
    }) as { owner: unknown };
    expect(
      (
        await api.gql(
          eventUpdateMutationGQL,
          { id: ev.id, data: holderData },
          { token: session.accessToken }
        )
      ).errors
    ).toBeUndefined();
    const read = async () =>
      expectData<{ event: { lastSavedByShareLink: boolean | null } }>(
        await api.gql(SAVED_BY_LINK_EVENT, { id: ev.id }, { as: editor })
      ).event.lastSavedByShareLink;
    expect(await read()).toBe(true);

    const published = await api.gql<{
      eventUpdate: { status: number; lastSavedByShareLink: boolean | null };
    }>(
      "mutation ($id: Int!, $data: EventUpsertInput!) { eventUpdate(id: $id, data: $data) { id status lastSavedByShareLink updatedAt } }",
      {
        id: ev.id,
        data: updatePayload({
          ...(await formStateOf(ev.id)),
          status: PublishStatus.PUBLISHED,
        }),
      },
      { as: editor }
    );

    expect(
      expectData<typeof published.data & object>(published).eventUpdate
    ).toMatchObject({
      status: PublishStatus.PUBLISHED,
      lastSavedByShareLink: false,
    });
    expect(await read()).toBe(false);
  });

  it("is null for a contributor and for the link holder, and answers an event too", async () => {
    const { api, loc, as } = await sharedLocation(PublishStatus.DRAFT);
    const contributor = await api.loginAs("contributor");
    const ev = await getFactories().event({
      status: PublishStatus.DRAFT,
      ownerId: contributor.user.id,
    });
    await createShareLink("Event", ev.id);
    const editor = await api.loginAs("editor");

    const own = await api.gql<{
      event: { lastSavedByShareLink: boolean | null };
    }>(SAVED_BY_LINK_EVENT, { id: ev.id }, { as: contributor });
    const holder = await api.gql<{
      location: { lastSavedByShareLink: boolean | null };
    }>(SAVED_BY_LINK_LOCATION, { id: loc.id }, as);
    const manager = await api.gql<{
      event: { lastSavedByShareLink: boolean | null };
    }>(SAVED_BY_LINK_EVENT, { id: ev.id }, { as: editor });

    expect(
      expectData<typeof own.data & object>(own).event.lastSavedByShareLink
    ).toBeNull();
    expect(
      expectData<typeof holder.data & object>(holder).location
        .lastSavedByShareLink
    ).toBeNull();
    expect(
      expectData<typeof manager.data & object>(manager).event
        .lastSavedByShareLink
    ).toBe(false);
  });
});
