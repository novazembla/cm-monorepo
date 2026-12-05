import httpStatus from "http-status";
import { PublishStatus, filteredOutputByWhitelist } from "@culturemap/core";
import type { SiteSettings, TaxMapping } from "@culturemap/core";

import {
  daoSettingQuery,
  daoSetting,
  daoTaxonomy,
  daoSharedGetTranslatedSelectColumns,
} from "../dao/index.js";
import type { SettingUpdateData } from "../dao/setting.js";
import { settingUpsertSettings } from "../services/serviceSetting.js";
import { ApiError, parseSettings, settingId } from "../utils/index.js";

import { builder } from "./builder.js";
import { BooleanResult } from "./shared.js";
import { Taxonomy } from "./taxonomy.js";
import type { TaxonomyShape } from "./taxonomy.js";
import type { TermShape } from "./term.js";
import { byIdOrder } from "../dao/order.js";

// TODO this white listing of keys is rather annoying,
const FIELD_KEYS_SETTING = ["id", "key", "value", "createdAt", "updatedAt"];

/** A setting as the settings queries answer it (the whitelisted columns). */
export interface SettingShape {
  id: number;
  key?: string | null;
  scope?: string | null;
  value?: unknown;
  createdAt?: Date | string | null;
  updatedAt?: Date | string | null;
}

const Setting = builder.objectRef<SettingShape>("Setting").implement({
  fields: (t) => ({
    id: t.exposeInt("id", { nullable: false }),
    key: t.exposeString("key"),
    scope: t.exposeString("scope"),
    value: t.expose("value", { type: "JSON" }),
    createdAt: t.expose("createdAt", { type: "DateTime" }),
    updatedAt: t.expose("updatedAt", { type: "DateTime" }),
  }),
});

/** The settings of the public frontend, assembled from the stored settings. */
interface FrontendSettingsShape {
  suggestionsIntro?: unknown;
  suggestionsIntroEvent?: unknown;
  suggestionsMetaDesc?: unknown;
  suggestionsTandCInfo?: unknown;
  quickSearchInfo?: unknown;
  defaultMetaDesc?: unknown;
  centerOfGravity?: unknown;
  taxMapping?: unknown;
  mapJsonUrl?: string | null;
  eventPlaceTermId?: number | null;
  taxonomies?: TaxonomyShape[];
}

const FrontendSettings = builder
  .objectRef<FrontendSettingsShape>("FrontendSettings")
  .implement({
    fields: (t) => ({
      suggestionsIntro: t.expose("suggestionsIntro", { type: "JSON" }),
      suggestionsIntroEvent: t.expose("suggestionsIntroEvent", {
        type: "JSON",
      }),
      suggestionsMetaDesc: t.expose("suggestionsMetaDesc", { type: "JSON" }),
      suggestionsTandCInfo: t.expose("suggestionsTandCInfo", { type: "JSON" }),
      quickSearchInfo: t.expose("quickSearchInfo", { type: "JSON" }),
      defaultMetaDesc: t.expose("defaultMetaDesc", { type: "JSON" }),
      centerOfGravity: t.expose("centerOfGravity", { type: "JSON" }),
      taxMapping: t.expose("taxMapping", { type: "JSON" }),
      mapJsonUrl: t.exposeString("mapJsonUrl"),
      eventPlaceTermId: t.exposeInt("eventPlaceTermId", { nullable: true }),
      taxonomies: t.field({
        type: [Taxonomy],
        nullable: { list: true, items: true },
        resolve: (p) => p.taxonomies,
      }),
    }),
  });

const SettingsUpdateInput = builder.inputType("SettingsUpdateInput", {
  fields: (t) => ({
    key: t.string({ required: true }),
    scope: t.string({ required: true }),
    value: t.field({ type: "JSON", required: true }),
  }),
});

builder.queryFields((t) => ({
  settings: t.field({
    type: [Setting],
    nullable: { list: true, items: true },
    args: {
      scope: t.arg.string({ required: true }),
    },
    resolve: async (_root, args, ctx) => {
      const settings = await daoSettingQuery(ctx.ability, {
        scope: args.scope,
      });
      return filteredOutputByWhitelist(settings, FIELD_KEYS_SETTING, "value");
    },
  }),

  setting: t.field({
    type: [Setting],
    nullable: { list: true, items: true },
    args: {
      id: t.arg.int({ required: true }),
    },
    authScopes: { permission: "settingRead" },
    resolve: async (_root, args, ctx) => {
      const setting = await daoSetting.getById(ctx.ability, args.id);

      // the field is declared as a list: it holds the one requested setting
      return filteredOutputByWhitelist([setting], FIELD_KEYS_SETTING, "value");
    },
  }),

  frontendSettings: t.field({
    type: FrontendSettings,
    resolve: async (_root, _args, ctx) => {
      const settingsInDb = await daoSettingQuery(ctx.ability, {
        scope: "settings",
      });

      const settings = parseSettings<SiteSettings>(settingsInDb);

      const taxMapping = settings?.taxMapping;

      const taxonomies = await daoTaxonomy.query<TaxonomyShape>(ctx.ability, {
        where: {
          id: {
            in: taxMapping
              ? Object.keys(taxMapping).map((key) =>
                  parseInt(taxMapping[key as keyof TaxMapping] ?? "0", 10)
                )
              : [],
          },
        },
        select: {
          id: true,
          ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),

          terms: {
            orderBy: byIdOrder,
            select: {
              id: true,
              iconKey: true,
              hasReducedVisibility: true,
              color: true,
              colorDark: true,
              taxonomyId: true,
              ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
              // the public site counts what the public site lists
              _count: {
                select: {
                  events: { where: { status: PublishStatus.PUBLISHED } },
                  locations: { where: { status: PublishStatus.PUBLISHED } },
                },
              },
            },
          },
        },
      });
      return {
        centerOfGravity: settings?.centerOfGravity,
        taxMapping: settings?.taxMapping,
        suggestionsIntro: settings?.suggestionsIntro,
        suggestionsIntroEvent: settings?.suggestionsIntroEvent,
        quickSearchInfo: settings?.quickSearchInfo,
        suggestionsMetaDesc: settings?.suggestionsMetaDesc,
        defaultMetaDesc: settings?.defaultMetaDesc,
        suggestionsTandCInfo: settings?.suggestionsTandCInfo,
        taxonomies: taxonomies?.length
          ? taxonomies.map((tax) => ({
              ...tax,
              terms:
                (tax?.terms?.length ?? 0) > 0
                  ? tax?.terms?.map((tt) => {
                      const count = (tt as TermShape)._count as
                        | { locations?: number; events?: number }
                        | undefined;
                      return {
                        ...tt,
                        _count: {
                          locations: count?.locations ?? 0,
                          events: count?.events ?? 0,
                        },
                      };
                    })
                  : [],
            }))
          : [],
        mapJsonUrl: settings?.frontendMapStyeJsonUrl,
        eventPlaceTermId: settingId(settings?.eventPlaceTermId),
      };
    },
  }),
}));

builder.mutationFields((t) => ({
  settingsUpdate: t.field({
    type: BooleanResult,
    nullable: false,
    args: {
      data: t.arg({
        type: [SettingsUpdateInput],
        required: { list: false, items: true },
      }),
    },
    authScopes: { permission: "settingUpdate" },
    resolve: async (_root, args, ctx) => {
      let result = false;

      if (args?.data)
        result = await settingUpsertSettings(
          ctx.ability,
          // a required JSON input field is typed optional; `JSON!` guarantees `value`
          args.data as SettingUpdateData[]
        );

      if (!result)
        throw new ApiError(
          httpStatus.INTERNAL_SERVER_ERROR,
          "Settings update failed"
        );

      return { result };
    },
  }),
}));
