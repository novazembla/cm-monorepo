/**
 * WP6 unit: taxonomy term checkboxes <-> data (utils/checkboxArrayHelper.ts) and
 * primary terms (utils/taxonomyHelper.ts). The tests pin the behaviour of both helpers.
 * Leaf imports only (the ~/utils barrel pulls ~/config and the UI stack).
 */
import { describe, expect, it } from "vitest";
import {
  mapDataToGroupOptions,
  mapGroupOptionsToData,
} from "~/utils/checkboxArrayHelper";
import { mapDataToPrimaryTerms } from "~/utils/taxonomyHelper";

const terms = [{ id: 7 }, { id: 8 }, { id: 9 }];

describe("mapGroupOptionsToData", () => {
  it("returns [{ id }] for every checked tax_<taxId>_<termId> key, in option order", () => {
    expect(
      mapGroupOptionsToData(
        { tax_3_9: true, tax_3_7: true, tax_3_8: false, tax_4_8: true },
        terms,
        "tax_3"
      )
    ).toEqual([{ id: 7 }, { id: 9 }]);
  });

  it("returns [] without form data or options", () => {
    expect(mapGroupOptionsToData(undefined, terms, "tax_3")).toEqual([]);
    expect(
      mapGroupOptionsToData({ tax_3_7: true }, undefined, "tax_3")
    ).toEqual([]);
  });
});

describe("mapDataToGroupOptions", () => {
  it("returns one boolean per option: true for assigned terms, false otherwise", () => {
    expect(
      mapDataToGroupOptions(
        [{ id: 8, name: { de: "Theater" } }],
        terms,
        "tax_3"
      )
    ).toEqual({
      tax_3_7: false,
      tax_3_8: true,
      tax_3_9: false,
    });
  });

  it("returns {} when the event has no terms", () => {
    expect(mapDataToGroupOptions([], terms, "tax_3")).toEqual({});
    expect(mapDataToGroupOptions(null, terms, "tax_3")).toEqual({});
  });
});

describe("mapDataToPrimaryTerms", () => {
  const taxonomies = [
    {
      id: 1,
      collectPrimaryTerm: true,
      terms: [{ id: 1 }, { id: 2 }, { id: 3 }],
    },
    { id: 2, collectPrimaryTerm: false, terms: [{ id: 10 }, { id: 11 }] },
    { id: 3, collectPrimaryTerm: true, terms: [{ id: 20 }] },
  ];

  it("maps primary terms to primary_tax_<taxId> only for taxonomies with collectPrimaryTerm", () => {
    expect(mapDataToPrimaryTerms([{ id: 2 }, { id: 11 }], taxonomies)).toEqual({
      primary_tax_1: 2,
      primary_tax_3: undefined,
    });
  });

  it("returns {} when there are no primary terms or no taxonomies", () => {
    expect(mapDataToPrimaryTerms([], taxonomies)).toEqual({});
    expect(mapDataToPrimaryTerms([{ id: 2 }], undefined)).toEqual({});
  });
});
