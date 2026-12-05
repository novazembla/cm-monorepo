/**
 * Characterisation of the settings and module API (`settings`, `setting`, `frontendSettings`,
 * `settingsUpdate`, `modules`, `moduleTaxonomies`) through GraphQL: every selected field of the
 * answers with its value, who is refused and with what (anonymous, a logged-in caller without the
 * permission, a caller who only holds the refresh cookie), and that a refused call writes nothing.
 * The administrator's answer of `setting(id)` is left out on purpose (it is a known bug with its
 * own test). Written against the Nexus schema and kept unchanged across the move to Pothos: the
 * answers must not change.
 */
import type { Row } from "./types";
import { expectData, expectFound } from "../../support/graphql-result";
import { describe, expect, it } from "vitest";
import { startTestApi } from "../../support/api";
import { getBaseline, getFactories, testDb } from "../../support/db";
import { PublishStatus } from "../../support/factories";
import { connectLocationTerms, contentSetting } from "./helpers";

const SETTINGS =
  "query ($scope: String!) { settings(scope: $scope) { id key scope value createdAt updatedAt } }";
const SETTING =
  "query ($id: Int!) { setting(id: $id) { id key scope value createdAt updatedAt } }";
const FRONTEND_SETTINGS = `query {
  frontendSettings {
    suggestionsIntro suggestionsIntroEvent suggestionsMetaDesc suggestionsTandCInfo quickSearchInfo defaultMetaDesc
    centerOfGravity taxMapping mapJsonUrl
    taxonomies { id name slug hasIcons collectPrimaryTerm termCount terms { id taxonomyId name slug iconKey color colorDark hasReducedVisibility _count } }
  }
}`;
const SETTINGS_UPDATE = `mutation ($data: [SettingsUpdateInput!]) { settingsUpdate(data: $data) { result } }`;
const SETTINGS_UPDATE_NO_DATA = "mutation { settingsUpdate { result } }";
const MODULES = "query { modules { id key name withTaxonomies } }";
const MODULE_TAXONOMIES = `query ($key: String!) {
  moduleTaxonomies(key: $key) { id name slug collectPrimaryTerm isRequired hasColor terms { id name slug } }
}`;

const FORBIDDEN = [
  { message: "Access Denied", extensions: { code: "FORBIDDEN" } },
];
const REFRESH = [
  {
    message: "Authentication failed (maybe refresh)",
    extensions: { code: "UNAUTHENTICATED" },
  },
];

const settingRows = async () =>
  (await testDb().setting.findMany({ orderBy: { id: "asc" } })).map((s) => ({
    id: s.id,
    scope: s.scope,
    key: s.key,
    value: s.value,
  }));

type FrontendTerm = Row & { id: number };
type FrontendData = {
  frontendSettings: Row & {
    taxonomies: (Row & { id: number; terms: FrontendTerm[] })[];
  };
};

describe("settings", () => {
  it("settings(scope) answers the rows of that scope for every caller, the scope column is not shown", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const hp = await f.setting({
      key: "highlights",
      scope: "homepage",
      json: [{ type: "page", id: 3 }],
    });
    await f.setting({
      key: "contactEmail",
      scope: "settings",
      json: "a@test.local",
    });
    const row = await testDb().setting.findUniqueOrThrow({
      where: { id: hp.id },
    });
    const expected = {
      settings: [
        {
          id: row.id,
          key: "highlights",
          scope: null,
          value: { json: [{ type: "page", id: 3 }] },
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
        },
      ],
    };
    const user = await api.loginAs("user");

    for (const options of [{}, { cookie: user.refreshCookie }, { as: user }]) {
      const res = await api.gql(SETTINGS, { scope: "homepage" }, options);
      expect(res.errors).toBeUndefined();
      expect(res.data).toEqual(expected);
    }

    const none = await api.gql(SETTINGS, { scope: "nothing" });
    expect(none.data).toEqual({ settings: [] });
  });

  it("setting(id) is refused for everybody but an administrator", async () => {
    const api = await startTestApi();
    const { id } = await contentSetting(
      "settings",
      "contactEmail",
      "a@test.local"
    );
    const editor = await api.loginAs("editor");
    const contributor = await api.loginAs("contributor");

    const anonymous = await api.gql(SETTING, { id });
    expect({ data: anonymous.data, errors: anonymous.errors }).toEqual({
      data: { setting: null },
      errors: FORBIDDEN,
    });
    for (const session of [editor, contributor]) {
      const res = await api.gql(SETTING, { id }, { as: session });
      expect({ data: res.data, errors: res.errors }).toEqual({
        data: { setting: null },
        errors: FORBIDDEN,
      });
    }
    const refreshOnly = await api.gql(
      SETTING,
      { id },
      { cookie: editor.refreshCookie }
    );
    expect({ data: refreshOnly.data, errors: refreshOnly.errors }).toEqual({
      data: { setting: null },
      errors: REFRESH,
    });
  });

  it("frontendSettings answers the public settings and the mapped taxonomies with their terms, for every caller", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const tax = await f.taxonomy({
      name: "Art",
      nameEn: "Kind",
      modules: ["location"],
      terms: [{ name: "Museum", nameEn: "Museum en" }, "Galerie"],
    });
    await f.setting({
      key: "taxMapping",
      json: {
        eventType: String(getBaseline().eventType.taxonomyId),
        typeOfInstitution: String(tax.id),
      },
    });
    await f.setting({
      key: "suggestionsIntro",
      json: { de: "Intro", en: "Intro en" },
    });
    await f.setting({
      key: "suggestionsIntroEvent",
      json: { de: "Intro Ereignis" },
    });
    await f.setting({ key: "suggestionsMetaDesc", json: { de: "Meta" } });
    await f.setting({ key: "suggestionsTandCInfo", json: { de: "AGB" } });
    await f.setting({ key: "quickSearchInfo", json: { de: "Suche" } });
    await f.setting({ key: "defaultMetaDesc", json: { de: "Standard" } });
    await f.setting({ key: "centerOfGravity", json: { lat: 52.5, lng: 13.4 } });
    await f.setting({
      key: "frontendMapStyeJsonUrl",
      json: "https://tiles.test/style.json",
    });
    const loc = await f.location();
    await connectLocationTerms(loc.id, [tax.terms[0].id]);
    const eventTaxonomy = getBaseline().eventType;
    const user = await api.loginAs("user");

    const res = await api.gql(FRONTEND_SETTINGS);
    const resData = expectData<FrontendData>(res);
    expect(res.errors).toBeUndefined();
    const fs = resData.frontendSettings;
    expect(fs).toMatchObject({
      suggestionsIntro: { de: "Intro", en: "Intro en" },
      suggestionsIntroEvent: { de: "Intro Ereignis" },
      suggestionsMetaDesc: { de: "Meta" },
      suggestionsTandCInfo: { de: "AGB" },
      quickSearchInfo: { de: "Suche" },
      defaultMetaDesc: { de: "Standard" },
      centerOfGravity: { lat: 52.5, lng: 13.4 },
      taxMapping: {
        eventType: String(eventTaxonomy.taxonomyId),
        typeOfInstitution: String(tax.id),
      },
      mapJsonUrl: "https://tiles.test/style.json",
    });
    const byId = Object.fromEntries(fs.taxonomies.map((t) => [t.id, t]));
    expect(Object.keys(byId).sort()).toEqual(
      [String(eventTaxonomy.taxonomyId), String(tax.id)].sort()
    );
    expect(byId[tax.id]).toMatchObject({
      id: tax.id,
      name: { de: "Art", en: "Kind" },
      slug: { de: "art", en: "kind" },
      hasIcons: null,
      collectPrimaryTerm: null,
      termCount: 0,
    });
    const museum = byId[tax.id].terms.find(
      (t: { id: number }) => t.id === tax.terms[0].id
    );
    expect(museum).toEqual({
      id: tax.terms[0].id,
      taxonomyId: tax.id,
      name: { de: "Museum", en: "Museum en" },
      slug: { de: "museum", en: "museum-en" },
      iconKey: "",
      color: "",
      colorDark: "",
      hasReducedVisibility: false,
      _count: { locations: 1, events: 0 },
    });
    const galerie = byId[tax.id].terms.find(
      (t: { id: number }) => t.id === tax.terms[1].id
    );
    expect(expectFound(galerie, "term")._count).toEqual({
      locations: 0,
      events: 0,
    });
    expect(byId[eventTaxonomy.taxonomyId].terms).toHaveLength(
      eventTaxonomy.terms.length
    );

    for (const options of [{ cookie: user.refreshCookie }, { as: user }]) {
      const other = await api.gql(FRONTEND_SETTINGS, {}, options);
      expect(other.errors).toBeUndefined();
      expect(other.data).toEqual(res.data);
    }
  });

  it("frontendSettings without any mapping answers empty taxonomies and null settings", async () => {
    const api = await startTestApi();
    await testDb().setting.deleteMany();

    const res = await api.gql(FRONTEND_SETTINGS);

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({
      frontendSettings: {
        suggestionsIntro: null,
        suggestionsIntroEvent: null,
        suggestionsMetaDesc: null,
        suggestionsTandCInfo: null,
        quickSearchInfo: null,
        defaultMetaDesc: null,
        centerOfGravity: null,
        taxMapping: null,
        mapJsonUrl: null,
        taxonomies: [],
      },
    });
  });

  it("frontendSettings.eventPlaceTermId is the stored id as an Int, null when absent or not a whole number", async () => {
    const api = await startTestApi();
    const query = "query { frontendSettings { eventPlaceTermId } }";
    const answer = async () => {
      const res = await api.gql(query);
      const resData = expectData<{
        frontendSettings: { eventPlaceTermId: unknown };
      }>(res);
      expect(res.errors).toBeUndefined();
      return resData.frontendSettings.eventPlaceTermId;
    };
    const store = (json: string | number | null) =>
      testDb().setting.upsert({
        where: { key: "eventPlaceTermId" },
        create: { scope: "settings", key: "eventPlaceTermId", value: { json } },
        update: { value: { json } },
      });

    expect(await answer()).toBeNull();

    await store("12");
    expect(await answer()).toBe(12);

    await store(12);
    expect(await answer()).toBe(12);

    for (const bad of ["abc", "1.5", "-3", 0, 2.5, "", null, "99999999999"]) {
      await store(bad);
      expect(await answer()).toBeNull();
    }
  });

  it("frontendSettings term counts include only published events and locations", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const tax = await f.taxonomy({
      name: "Zaehlung",
      modules: ["event", "location"],
      terms: ["Zaehlterm"],
    });
    await f.setting({
      key: "taxMapping",
      json: { typeOfInstitution: String(tax.id) },
    });
    const termId = tax.terms[0].id;
    await f.event({ termIds: [termId], status: PublishStatus.PUBLISHED });
    await f.event({ termIds: [termId], status: PublishStatus.DRAFT });
    await f.event({ termIds: [termId], status: PublishStatus.TRASHED });
    const published = await f.location({ status: PublishStatus.PUBLISHED });
    const draft = await f.location({ status: PublishStatus.DRAFT });
    await connectLocationTerms(published.id, [termId]);
    await connectLocationTerms(draft.id, [termId]);

    const res = await api.gql(FRONTEND_SETTINGS);
    const resData = expectData<FrontendData>(res);

    expect(res.errors).toBeUndefined();
    const taxonomy = resData.frontendSettings.taxonomies.find(
      (t: { id: number }) => t.id === tax.id
    );
    const { terms } = expectFound(taxonomy, "taxonomy");
    expect(terms).toHaveLength(1);
    expect(terms[0]._count).toEqual({ locations: 1, events: 1 });
  });
});

describe("settingsUpdate", () => {
  const DATA = [
    { scope: "settings", key: "contactEmail", value: "neu@test.local" },
    { scope: "homepage", key: "highlights", value: [{ type: "page", id: 4 }] },
  ];

  it("an administrator saves the settings and gets result true", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");

    const res = await api.gql(SETTINGS_UPDATE, { data: DATA }, { as: admin });

    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ settingsUpdate: { result: true } });
    const rows = await testDb().setting.findMany({
      where: { key: { in: ["contactEmail", "highlights"] } },
      orderBy: { key: "asc" },
    });
    expect(
      rows.map((r) => ({ scope: r.scope, key: r.key, value: r.value }))
    ).toEqual([
      {
        scope: "settings",
        key: "contactEmail",
        value: { json: "neu@test.local" },
      },
      {
        scope: "homepage",
        key: "highlights",
        value: { json: [{ type: "page", id: 4 }] },
      },
    ]);
  });

  it("without data an administrator gets the failure answer and nothing changes", async () => {
    const api = await startTestApi();
    const admin = await api.loginAs("administrator");
    const before = await settingRows();

    const res = await api.gql(SETTINGS_UPDATE_NO_DATA, {}, { as: admin });

    expect(res.data).toBeNull();
    expect(
      res.errors?.map((e) => ({
        message: e.message,
        code: e.extensions?.code,
        path: e.path,
      }))
    ).toEqual([
      {
        message: "Settings update failed",
        code: "INTERNAL_SERVER_ERROR",
        path: ["settingsUpdate"],
      },
    ]);
    expect(await settingRows()).toEqual(before);
  });

  it("anonymous, a contributor and an editor are refused, the refresh-only caller is asked to refresh, nothing is written", async () => {
    const api = await startTestApi();
    const before = await settingRows();
    const editor = await api.loginAs("editor");
    const contributor = await api.loginAs("contributor");

    const anonymous = await api.gql(SETTINGS_UPDATE, { data: DATA });
    expect({ data: anonymous.data, errors: anonymous.errors }).toEqual({
      data: null,
      errors: FORBIDDEN,
    });
    for (const session of [editor, contributor]) {
      const res = await api.gql(
        SETTINGS_UPDATE,
        { data: DATA },
        { as: session }
      );
      expect({ data: res.data, errors: res.errors }).toEqual({
        data: null,
        errors: FORBIDDEN,
      });
    }
    const refreshOnly = await api.gql(
      SETTINGS_UPDATE,
      { data: DATA },
      { cookie: editor.refreshCookie }
    );
    expect({ data: refreshOnly.data, errors: refreshOnly.errors }).toEqual({
      data: null,
      errors: REFRESH,
    });

    expect(await settingRows()).toEqual(before);
  });
});

describe("modules", () => {
  it("modules answers every module with its translated name for every caller", async () => {
    const api = await startTestApi();
    const m = getBaseline().modules;
    const user = await api.loginAs("user");
    const expected = {
      modules: [
        {
          id: m.location.id,
          key: "location",
          name: { de: "Kartenpunkte", en: "Locations" },
          withTaxonomies: true,
        },
        {
          id: m.event.id,
          key: "event",
          name: { de: "Veranstaltungen", en: "Events" },
          withTaxonomies: true,
        },
        {
          id: m.tour.id,
          key: "tour",
          name: { de: "Touren", en: "Tours" },
          withTaxonomies: false,
        },
        {
          id: m.page.id,
          key: "page",
          name: { de: "Seiten", en: "Pages" },
          withTaxonomies: false,
        },
        {
          id: m.users.id,
          key: "users",
          name: { de: "Nutzer", en: "Users" },
          withTaxonomies: false,
        },
        {
          id: m.settings.id,
          key: "settings",
          name: { de: "Einstellungen", en: "Settings" },
          withTaxonomies: false,
        },
      ],
    };

    for (const options of [{}, { cookie: user.refreshCookie }, { as: user }]) {
      const res = await api.gql(MODULES, {}, options);
      expect(res.errors).toBeUndefined();
      expect(res.data).toEqual(expected);
    }
  });

  it("moduleTaxonomies(key) answers the taxonomies of the module with their terms, for every caller", async () => {
    const api = await startTestApi();
    const f = getFactories();
    const tax = await f.taxonomy({
      name: "Art",
      nameEn: "Kind",
      modules: ["location"],
      terms: ["Museum", "Galerie"],
      isRequired: true,
    });
    const user = await api.loginAs("user");

    for (const options of [{}, { cookie: user.refreshCookie }, { as: user }]) {
      const res = await api.gql(
        MODULE_TAXONOMIES,
        { key: "location" },
        options
      );
      expect(res.errors).toBeUndefined();
      expect(res.data).toEqual({
        moduleTaxonomies: [
          {
            id: tax.id,
            name: { de: "Art", en: "Kind" },
            slug: { de: "art", en: "kind" },
            collectPrimaryTerm: false,
            isRequired: true,
            hasColor: false,
            terms: [
              {
                id: tax.terms[1].id,
                name: { de: "Galerie", en: "Galerie" },
                slug: { de: "galerie", en: "galerie" },
              },
              {
                id: tax.terms[0].id,
                name: { de: "Museum", en: "Museum" },
                slug: { de: "museum", en: "museum" },
              },
            ],
          },
        ],
      });
    }
  });

  it("moduleTaxonomies of an unknown module answers null", async () => {
    const api = await startTestApi();
    const res = await api.gql(MODULE_TAXONOMIES, { key: "nothing" });
    expect(res.errors).toBeUndefined();
    expect(res.data).toEqual({ moduleTaxonomies: null });
  });
});
