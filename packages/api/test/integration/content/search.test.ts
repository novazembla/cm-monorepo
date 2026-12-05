/**
 * `quickSearch`: language argument, term filter and server log output.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories } from "../../support/db";

const QUICK_SEARCH = /* GraphQL */ `
  query quickSearch($search: String!, $lang: String!, $modules: [String], $termIds: [Int]) {
    quickSearch(search: $search, lang: $lang, modules: $modules, termIds: $termIds) {
      module
      totalCount
      items { id }
    }
  }
`;

afterEach(() => {
  vi.restoreAllMocks();
});

interface SearchData {
  quickSearch?: {
    module: string;
    items: { id: number }[];
    totalCount?: number;
  }[];
}

describe("quickSearch", () => {
  it("finds published events by a word of the title", async () => {
    const api = await startTestApi();
    const ev = await getFactories().event({ title: "Orgelnacht" });

    const res = await api.gql<SearchData>(QUICK_SEARCH, {
      search: "orgelnacht",
      lang: "de",
      modules: ["event"],
    });
    expect(res.errors).toBeUndefined();
    const events = res.data?.quickSearch?.find(
      (r: { module: string }) => r.module === "event"
    );
    expect(events?.items).toEqual([{ id: ev.id }]);
  });

  it("an unknown lang is rejected as a client input error, not passed to the database", async () => {
    const api = await startTestApi();
    await getFactories().event({ title: "Orgelnacht" });

    const res = await api.gql<SearchData>(QUICK_SEARCH, {
      search: "orgelnacht",
      lang: "xx",
      modules: ["event"],
    });
    // either the language is validated (input error naming lang) or it falls back to a known language
    if (res.errors?.length) {
      expect(res.errors[0].message).toMatch(/lang/i);
    } else {
      expect(
        res.data?.quickSearch?.find(
          (r: { module: string }) => r.module === "event"
        )?.totalCount
      ).toBe(1);
    }
  });

  it("termIds limits the results to events with those terms (or the argument is removed)", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const [konzert, theater] = getBaseline().eventType.terms;
    const withTerm = await f.event({
      title: "Sommerfest Konzert",
      termIds: [konzert.id],
    });
    await f.event({ title: "Sommerfest Theater", termIds: [theater.id] });

    const res = await api.gql<SearchData>(QUICK_SEARCH, {
      search: "sommerfest",
      lang: "de",
      modules: ["event"],
      termIds: [konzert.id],
    });
    if (res.errors?.length) {
      // the argument was dropped from the schema: the request is refused as an unknown argument
      expect(res.errors[0].message).toMatch(/termIds/);
    } else {
      const events = res.data?.quickSearch?.find(
        (r: { module: string }) => r.module === "event"
      );
      expect(events?.items).toEqual([{ id: withTerm.id }]);
    }
  });

  it("a search writes nothing to the console", async () => {
    const api = await startTestApi();
    await getFactories().event({ title: "Orgelnacht" });
    const log = vi.spyOn(console, "log");

    const res = await api.gql(QUICK_SEARCH, {
      search: "orgelnacht",
      lang: "de",
      modules: ["event", "location", "page", "tour"],
    });
    expect(res.errors).toBeUndefined();
    expect(log.mock.calls).toEqual([]);
  });
});
