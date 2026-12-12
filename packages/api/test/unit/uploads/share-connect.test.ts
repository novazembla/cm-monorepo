/**
 * What an upload of a link holder may connect to: the shared record, by one of its own image
 * relations, and nothing else. An upload that connects to nothing is refused.
 *
 * Targets:
 * - packages/api/src/uploads/shareConnect.ts › isSharedConnectWith
 */
import { describe, expect, it } from "vitest";
import type { ShareGrant } from "@culturemap/core";
import { isSharedConnectWith } from "../../../src/uploads/shareConnect";

const grant = (subject: ShareGrant["subject"], recordId = 7): ShareGrant => ({
  subject,
  recordId,
  creatorId: 1,
  imageIds: [],
  editableImageIds: [],
});

describe("isSharedConnectWith", () => {
  it.each([
    ["Location", { heroImageLocations: { connect: { id: 7 } } }],
    ["Location", { locations: { connect: { id: 7 } } }],
    ["Location", { locations: { connect: [{ id: 7 }] } }],
    [
      "Location",
      {
        heroImageLocations: { connect: { id: 7 } },
        locations: { connect: { id: 7 } },
      },
    ],
    ["Event", { heroImageEvents: { connect: { id: 7 } } }],
    ["Event", { events: { connect: { id: 7 } } }],
    ["Event", { events: { connect: [{ id: 7 }] } }],
    [
      "Event",
      {
        heroImageEvents: { connect: { id: 7 } },
        events: { connect: { id: 7 } },
      },
    ],
  ] as const)("accepts %s with %j", (subject, connectWith) => {
    expect(isSharedConnectWith(grant(subject), connectWith)).toBe(true);
  });

  it.each([
    ["Location", {}],
    ["Location", { heroImageLocations: { connect: { id: 8 } } }],
    ["Location", { locations: { connect: [{ id: 7 }, { id: 8 }] } }],
    ["Location", { locations: { connect: [] } }],
    ["Location", { heroImageEvents: { connect: { id: 7 } } }],
    ["Location", { tourStops: { connect: { id: 7 } } }],
    ["Location", { profileImageUsers: { connect: { id: 7 } } }],
    ["Location", { heroImageLocations: { connect: { id: "7" } } }],
    ["Location", { heroImageLocations: { connect: { name: "x" } } }],
    ["Location", { heroImageLocations: null }],
    ["Location", { heroImageLocations: "connect" }],
    ["Event", { locations: { connect: { id: 7 } } }],
    ["Event", { heroImageLocations: { connect: { id: 7 } } }],
    ["Event", { events: { connect: { id: 8 } } }],
    ["Event", { events: { connect: [{ id: 7 }, { id: 8 }] } }],
    ["Event", { events: { connect: [] } }],
    ["Location", { events: { connect: { id: 7 } } }],
    [
      "Location",
      {
        heroImageLocations: { connect: { id: 7 } },
        heroImageTours: { connect: { id: 7 } },
      },
    ],
  ] as const)("refuses %s with %j", (subject, connectWith) => {
    expect(isSharedConnectWith(grant(subject), connectWith)).toBe(false);
  });
});
