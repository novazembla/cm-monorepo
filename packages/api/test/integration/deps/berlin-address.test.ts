/**
 * Pins the organiser and address strings the berlin.de import stores today
 * (`scripts/import.berlin.de.calendar.ts`: two `dedent` template literals over the feed's
 * organiser and venue fields, then `convertToHtml`), run in-process against the fixture
 * server like `berlin-de/*`. The values hold literal backslash sequences (`\t`, `\$`,
 * `\{`, `\u00e4`, `\x41`, `\\`), which today's `dedent` keeps as they are; a `dedent`
 * that unescapes them would change the stored text. Date frozen at the recorded day
 * 08:00 Berlin; the one event lies 5 days later.
 */
import { beforeEach, describe, expect, it } from "vitest";
import {
  addEvent,
  pick,
  termin,
  variant,
} from "../../fixtures/berlin-de/variants";
import { addDays } from "../../support/time";
import {
  base,
  DAY,
  events,
  freezeAt,
  importOwner,
  sync,
} from "../berlin-de/sync-helpers";

const ORGANISER_ID = 9500001;
const VENUE_ID = 9600001;

describe("berlin.de import: stored organiser and address", () => {
  beforeEach(async () => {
    freezeAt("08:00");
    await importOwner();
  });

  it("stores both address strings with literal backslash sequences unchanged", async () => {
    const feed = variant(
      base(),
      pick([]),
      (f) => {
        f.veranstalter[String(ORGANISER_ID)] = {
          id: ORGANISER_ID,
          name: "Kunst\\tHaus \\$5 \\{x} \\u00e4 \\x41 C:\\\\pfad",
          strasse: "  Müllerstraße ",
          hausnummer: "12",
          plz: "10115 ",
          ort: "Berlin",
          telefon: "",
          bezirk_id: 1,
        };
        f.veranstaltungsorte[String(VENUE_ID)] = {
          id: VENUE_ID,
          name: "Großer Saal",
          strasse: "Treskowallee",
          hausnummer: "",
          plz: "10318",
          ort: "Berlin\\t",
          telefon: "",
          bezirk_id: 1,
        };
      },
      addEvent({
        termine: [termin({ day: addDays(DAY, 5) })],
        organiserId: ORGANISER_ID,
        venueId: VENUE_ID,
      })
    );

    await sync(feed);

    const stored = (await events()).map((e) => ({
      organiser: e.organiser,
      address: e.address,
    }));
    expect(stored).toEqual([
      {
        organiser:
          "<p>Kunst\\tHaus \\$5 \\{x} \\u00e4 \\x41 C:\\\\pfad<br>Müllerstraße 12<br>10115 Berlin</p>",
        address: "<p>Großer Saal<br>Treskowallee <br>10318 Berlin\\t</p>",
      },
    ]);
  });
});
