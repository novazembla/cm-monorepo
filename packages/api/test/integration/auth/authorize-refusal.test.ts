/**
 * A logged-in caller refused by an `authorize` callback that returns `false` gets
 * "Access Denied" / FORBIDDEN – one case per module (events, locations, pages, tours,
 * tour stops, data imports, data exports). Each case reaches the `return false` of the callback
 * (the contributor has the base permission but does not own the record), not a helper throw.
 * An anonymous caller is refused by the helper before the callback and keeps its answer.
 */
import { describe, expect, it } from "vitest";
import { getBaseline, getFactories } from "../../support/db";
import { startTestApi } from "../../support/api";
import { DataExportStatus, DataImportStatus } from "../../support/factories";
import { expectFound } from "../../support/graphql-result";

const OWNER = (id: number) => ({ connect: { id } });

const refusals = (
  editorId: number,
  records: {
    event: number;
    location: number;
    page: number;
    tour: number;
    dataImport: number;
    dataExport: number;
  }
) => [
  {
    name: "eventUpdate",
    doc: `mutation ($id: Int!, $data: EventUpsertInput!) { eventUpdate(id: $id, data: $data) { id } }`,
    vars: {
      id: records.event,
      data: {
        title: { de: "x" },
        slug: { de: "x" },
        status: 1,
        address: "a",
        isFree: true,
        organiser: "o",
        ticketFee: "0",
        owner: OWNER(editorId),
      },
    },
  },
  {
    name: "locationUpdate",
    doc: `mutation ($id: Int!, $data: LocationUpsertInput!) { locationUpdate(id: $id, data: $data) { id } }`,
    vars: {
      id: records.location,
      data: {
        title: { de: "x" },
        slug: { de: "x" },
        status: 1,
        owner: OWNER(editorId),
      },
    },
  },
  {
    name: "pageUpdate",
    doc: `mutation ($id: Int!, $data: PageUpsertInput!) { pageUpdate(id: $id, data: $data) { id } }`,
    vars: {
      id: records.page,
      data: {
        title: { de: "x" },
        slug: { de: "x" },
        intro: { de: "x" },
        content: { de: "x" },
        status: 1,
        owner: OWNER(editorId),
      },
    },
  },
  {
    name: "tourUpdate",
    doc: `mutation ($id: Int!, $data: TourUpsertInput!) { tourUpdate(id: $id, data: $data) { id } }`,
    vars: {
      id: records.tour,
      data: {
        title: { de: "x" },
        slug: { de: "x" },
        teaser: { de: "x" },
        description: { de: "x" },
        distance: {},
        duration: {},
        path: {},
        orderNumber: 1,
        status: 1,
        owner: OWNER(editorId),
      },
    },
  },
  {
    name: "tourStopCreate",
    doc: `mutation ($data: TourStopCreateInput!) { tourStopCreate(data: $data) { id } }`,
    vars: {
      data: {
        title: { de: "x" },
        teaser: { de: "x" },
        description: { de: "x" },
        tourId: records.tour,
        locationId: records.location,
      },
    },
  },
  {
    name: "dataImportRead",
    doc: `query ($id: Int!) { dataImportRead(id: $id, type: "event") { id } }`,
    vars: { id: records.dataImport },
  },
  {
    name: "dataExportRead",
    doc: `query ($id: Int!) { dataExportRead(id: $id, type: "event") { id } }`,
    vars: { id: records.dataExport },
  },
];

const setup = async () => {
  const api = await startTestApi();
  const f = getFactories();
  const editorId = getBaseline().users.editor.id;
  const records = {
    event: (await f.event({ ownerId: editorId })).id,
    location: (await f.location({ ownerId: editorId })).id,
    page: (await f.page({ ownerId: editorId })).id,
    tour: (await f.tour({ ownerId: editorId })).id,
    dataImport: (
      await f.dataImport({
        type: "event",
        status: DataImportStatus.ASSIGN,
        ownerId: editorId,
      })
    ).id,
    dataExport: (
      await f.dataExport({
        type: "event",
        status: DataExportStatus.PROCESS,
        ownerId: editorId,
      })
    ).id,
  };
  return { api, editorId, records };
};

describe("a logged-in caller refused by an authorize callback that returns false", () => {
  it.each([
    "eventUpdate",
    "locationUpdate",
    "pageUpdate",
    "tourUpdate",
    "tourStopCreate",
    "dataImportRead",
    "dataExportRead",
  ])("%s answers Access Denied / FORBIDDEN", async (name) => {
    const { api, editorId, records } = await setup();
    const contributor = await api.loginAs("contributor");
    const probe = expectFound(
      refusals(editorId, records).find((r) => r.name === name),
      "refusal probe"
    );

    const res = await api.gql(probe.doc, probe.vars, { as: contributor });

    expect(res.errors).toEqual([
      { message: "Access Denied", extensions: { code: "FORBIDDEN" } },
    ]);
  });

  it("an anonymous caller is refused by the helper and keeps Access Denied / FORBIDDEN", async () => {
    const { api, editorId, records } = await setup();
    const probe = expectFound(
      refusals(editorId, records).find((r) => r.name === "eventUpdate"),
      "refusal probe"
    );

    const res = await api.gql(probe.doc, probe.vars);

    expect(res.errors).toEqual([
      { message: "Access Denied", extensions: { code: "FORBIDDEN" } },
    ]);
  });
});
