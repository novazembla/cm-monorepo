/**
 * The event form's place mapping (modules/Events/forms/eventPlace.ts): the stored event to the form values
 * and the form values to the place part of eventCreate and eventUpdate; and the pick of the mapped place
 * taxonomies (components/forms/placeTaxonomies.ts).
 */
import { describe, expect, it } from "vitest";
import {
  directionsToEditorHtml,
  eventPlaceFromFormValues,
  eventPlaceToFormValues,
} from "~/modules/Events/forms/eventPlace";
import {
  PLACE_TAXONOMY_KEYS,
  pickPlaceTaxonomies,
} from "~/components/forms/placeTaxonomies";

const taxonomy = (id: number, termIds: number[]) => ({
  id,
  name: { de: `T${id}` },
  terms: termIds.map((t) => ({ id: t, name: { de: `Term ${t}` } })),
});

describe("eventPlaceFromFormValues", () => {
  const empty = {};

  it("sends the empty address, no directions, no point and no own place for an empty form", () => {
    expect(eventPlaceFromFormValues(empty, "update")).toEqual({
      fullAddress: {},
      directions: null,
      hasOwnPlace: false,
      lat: null,
      lng: null,
      placeTerms: { set: [] },
    });
  });

  it("create sends no placeTerms without a checked term, and connects the checked ones", () => {
    expect(eventPlaceFromFormValues(empty, "create")).not.toHaveProperty(
      "placeTerms"
    );
    expect(
      eventPlaceFromFormValues(
        { placeterm_4: true, placeterm_5: false, placeterm_6: true },
        "create"
      ).placeTerms
    ).toEqual({ connect: [{ id: 4 }, { id: 6 }] });
  });

  it("update sets exactly the checked place terms, and leaves the event's own terms alone", () => {
    expect(
      eventPlaceFromFormValues(
        { placeterm_4: true, placeterm_5: false, tax_1_2: true },
        "update"
      ).placeTerms
    ).toEqual({ set: [{ id: 4 }] });
  });

  it("the full address holds only the fields with text, so a cleared field disappears", () => {
    expect(
      eventPlaceFromFormValues(
        {
          street1: "Hauptstrasse",
          houseNumber: "12a",
          street2: "",
          co: "   ",
          postCode: "10115",
          city: "Berlin",
        },
        "update"
      ).fullAddress
    ).toEqual({
      street1: "Hauptstrasse",
      houseNumber: "12a",
      postCode: "10115",
      city: "Berlin",
    });
  });

  it.each(["create", "update"] as const)(
    "%s: a city alone is no full address, so the empty address is sent",
    (mode) => {
      for (const values of [
        { city: "Berlin" },
        {
          city: "Berlin",
          street1: "",
          houseNumber: "  ",
          co: "",
          postCode: "",
        },
        { city: "Potsdam" },
      ])
        expect(eventPlaceFromFormValues(values, mode).fullAddress).toEqual({});
    }
  );

  it.each(["create", "update"] as const)(
    "%s: a city with any one other field sends both",
    (mode) => {
      for (const key of ["street1", "houseNumber", "street2", "co", "postCode"])
        expect(
          eventPlaceFromFormValues({ city: "Berlin", [key]: "x" }, mode)
            .fullAddress
        ).toEqual({ city: "Berlin", [key]: "x" });
    }
  );

  it("the point is the number when finite, else null; 0 is a coordinate", () => {
    expect(
      eventPlaceFromFormValues({ lat: 0, lng: 13.4 }, "update")
    ).toMatchObject({ lat: 0, lng: 13.4 });
    for (const value of [undefined, null, Number.NaN, "", "52.5"])
      expect(
        eventPlaceFromFormValues({ lat: value, lng: value }, "update")
      ).toMatchObject({ lat: null, lng: null });
  });

  it("the directions are the HTML of the editor, null when empty", () => {
    expect(
      eventPlaceFromFormValues(
        { directions: "<p>Take the <strong>U2</strong></p>" },
        "update"
      ).directions
    ).toBe("<p>Take the <strong>U2</strong></p>");
    expect(
      eventPlaceFromFormValues({ directions: "" }, "update").directions
    ).toBeNull();
  });

  it.each(["<p></p>", "<p> </p>", "<p><br></p>", "  "])(
    "directions that show no text (%j) are sent as null",
    (html) => {
      expect(
        eventPlaceFromFormValues({ directions: html }, "update").directions
      ).toBeNull();
    }
  );

  it("hasOwnPlace is a boolean", () => {
    expect(
      eventPlaceFromFormValues({ hasOwnPlace: true }, "update").hasOwnPlace
    ).toBe(true);
    expect(
      eventPlaceFromFormValues({ hasOwnPlace: undefined }, "update").hasOwnPlace
    ).toBe(false);
  });
});

describe("eventPlaceToFormValues", () => {
  const shown = [taxonomy(10, [1, 2]), taxonomy(11, [3])];

  it("an event without a place gives empty fields and unchecked options", () => {
    expect(
      eventPlaceToFormValues(
        {
          fullAddress: {},
          directions: null,
          hasOwnPlace: false,
          lat: null,
          lng: null,
          placeTerms: [],
        },
        shown
      )
    ).toEqual({
      hasOwnPlace: false,
      lat: null,
      lng: null,
      directions: "",
      street1: "",
      houseNumber: "",
      street2: "",
      co: "",
      postCode: "",
      city: "",
      placeterm_1: false,
      placeterm_2: false,
      placeterm_3: false,
    });
  });

  it("a stored place fills the address fields, the point, the directions and the checked terms", () => {
    const values = eventPlaceToFormValues(
      {
        fullAddress: {
          street1: "Hauptstrasse",
          city: "Berlin",
          postCode: 10115,
        },
        directions: "U2",
        hasOwnPlace: true,
        lat: 52.5,
        lng: 13.4,
        placeTerms: [{ id: 2 }],
      },
      shown
    );
    expect(values).toMatchObject({
      hasOwnPlace: true,
      street1: "Hauptstrasse",
      city: "Berlin",
      postCode: "10115",
      houseNumber: "",
      directions: "U2",
      lat: 52.5,
      lng: 13.4,
      placeterm_1: false,
      placeterm_2: true,
    });
  });

  it("a stored term the form does not offer is checked, so a save sends it back", () => {
    const values = eventPlaceToFormValues({ placeTerms: [{ id: 99 }] }, shown);
    expect(values.placeterm_99).toBe(true);
    expect(eventPlaceFromFormValues(values, "update").placeTerms).toEqual({
      set: [{ id: 99 }],
    });
  });

  it("a missing event or a full address that is no object gives empty fields", () => {
    expect(eventPlaceToFormValues(undefined, [])).toMatchObject({
      hasOwnPlace: false,
      street1: "",
    });
    expect(eventPlaceToFormValues({ fullAddress: "x" }, []).street1).toBe("");
  });
});

describe("pickPlaceTaxonomies", () => {
  const all = [
    taxonomy(10, [1]),
    taxonomy(11, [2]),
    taxonomy(12, [3]),
    taxonomy(13, [4]),
  ];

  it("takes the mapped taxonomies in the fixed order, ids compared as text", () => {
    expect(PLACE_TAXONOMY_KEYS).toEqual([
      "typeOfInstitution",
      "typeOfOrganisation",
      "targetAudience",
    ]);
    expect(
      pickPlaceTaxonomies(
        {
          typeOfInstitution: "12",
          typeOfOrganisation: 10,
          targetAudience: "11",
          eventType: "13",
        },
        all
      ).map((t) => t.id)
    ).toEqual([12, 10, 11]);
  });

  it("leaves out an empty mapping, a missing taxonomy and everything for no mapping or no taxonomies", () => {
    expect(
      pickPlaceTaxonomies(
        {
          typeOfInstitution: "",
          typeOfOrganisation: "99",
          targetAudience: "11",
        },
        all
      ).map((t) => t.id)
    ).toEqual([11]);
    expect(pickPlaceTaxonomies(undefined, all)).toEqual([]);
    expect(pickPlaceTaxonomies({ typeOfInstitution: "10" }, undefined)).toEqual(
      []
    );
    expect(pickPlaceTaxonomies({ typeOfInstitution: "10" }, null)).toEqual([]);
  });
});

describe("directionsToEditorHtml", () => {
  it("leaves HTML as it is", () => {
    expect(directionsToEditorHtml("<p>A <em>b</em><br>c</p>")).toBe(
      "<p>A <em>b</em><br>c</p>"
    );
  });

  it("turns plain text into escaped paragraphs and line breaks without loss", () => {
    expect(directionsToEditorHtml("Take the U2")).toBe("<p>Take the U2</p>");
    expect(directionsToEditorHtml("Line 1\nLine 2\r\n\r\nNext & <3 'x'")).toBe(
      "<p>Line 1<br>Line 2</p><p>Next &amp; &lt;3 &#39;x&#39;</p>"
    );
  });

  it("gives an empty editor for nothing", () => {
    expect(directionsToEditorHtml(null)).toBe("");
    expect(directionsToEditorHtml("")).toBe("");
  });
});
