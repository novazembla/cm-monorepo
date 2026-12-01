import {
  PublishStatus,
  ImageStatus,
  defineAbilityFor,
  defineSystemAbility,
} from "@culturemap/core";

import {
  daoLocation,
  daoTour,
  daoEvent,
  daoPage,
  publicTourStops,
  publicTourStopsWhere,
  tourStopOrderBy,
  daoSharedMapTranslatedColumnsInRowToJson,
  daoSharedGetTranslatedSelectColumns,
} from "../dao/index.js";
import {
  ApiError,
  htmlToTrimmedString,
  htmlToText,
  toPublicImageMeta,
} from "../utils/index.js";
import { getApiConfig } from "../config/index.js";
import { getSettings } from "../services/serviceSetting.js";

import { builder } from "./builder.js";
import { byIdOrder, eventDateOrderBy } from "../dao/order.js";

/** The homepage as assembled from the homepage settings. */
interface HomepageShape {
  highlights?: unknown;
  missionStatementPage?: unknown;
  missionStatement?: unknown;
  metaDesc?: unknown;
}

const Homepage = builder.objectRef<HomepageShape>("Homepage").implement({
  fields: (t) => ({
    highlights: t.expose("highlights", { type: "JSON" }),
    missionStatementPage: t.expose("missionStatementPage", { type: "JSON" }),
    missionStatement: t.expose("missionStatement", { type: "JSON" }),
    metaDesc: t.expose("metaDesc", { type: "JSON" }),
  }),
});

const descriptionMaxLength = 300;

const asTrimmedText = (val: any) => {
  return htmlToTrimmedString(val, descriptionMaxLength);
};

builder.queryFields((t) => ({
  homepage: t.field({
    type: Homepage,
    resolve: async () => {
      const settingsHomepage = await getSettings("homepage");
      const settings = await getSettings("settings");

      if (Object.keys(settingsHomepage).length === 0)
        return {
          highlights: [],
          missionStatementPage: null,
          missionStatement: null,
        };

      let highlights: any[] = [];

      if (settingsHomepage?.highlights?.length) {
        let mappedHighlights: any = settingsHomepage?.highlights.reduce(
          (acc: any, item: any) => {
            return {
              ...acc,
              [`${item.type}_${item.id}`]: null,
            };
          },
          {}
        );

        const cLocations = settingsHomepage?.highlights.reduce(
          (acc: any[], h: any, index: number) => {
            if (h.type === "location" && h?.id && h?.item?.id)
              acc.push({
                ...h,
                index,
              });

            return acc;
          },
          []
        );

        if (cLocations?.length) {
          const locations = await daoLocation.query(defineAbilityFor(null), {
            where: {
              id: {
                in: cLocations.map((l: any) => l.id),
              },
              status: PublishStatus.PUBLISHED,
            },
            select: {
              id: true,
              lat: true,
              lng: true,
              ...daoSharedGetTranslatedSelectColumns([
                "title",
                "slug",
                "description",
              ]),
              primaryTerms: {
                orderBy: byIdOrder,
                select: {
                  id: true,
                  ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
                  color: true,
                  colorDark: true,
                },
                take: 1,
                where: {
                  taxonomyId: parseInt(
                    settings?.taxMapping?.typeOfInstitution ?? "0"
                  ),
                },
              },
              terms: {
                orderBy: byIdOrder,
                select: {
                  id: true,
                  ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
                  color: true,
                  colorDark: true,
                },
                take: 1,
                where: {
                  taxonomyId: parseInt(
                    settings?.taxMapping?.typeOfInstitution ?? "0"
                  ),
                },
              },
              heroImage: {
                select: {
                  id: true,
                  status: true,
                  meta: true,
                  ...daoSharedGetTranslatedSelectColumns(["credits", "alt"]),
                  cropPosition: true,
                },
              },
            },
            orderBy: {
              id: "asc",
            },
            pageSize: getApiConfig().db.defaultPageSize * 3,
          });

          if (locations?.length) {
            mappedHighlights = locations.reduce((acc, loc: any) => {
              if (`location_${loc.id}` in mappedHighlights)
                return {
                  ...acc,
                  [`location_${loc.id}`]: {
                    id: loc.id,
                    lng: loc.lng,
                    lat: loc.lat,
                    type: "location",
                    title: daoSharedMapTranslatedColumnsInRowToJson(
                      loc,
                      "title"
                    ),
                    slug: daoSharedMapTranslatedColumnsInRowToJson(loc, "slug"),
                    description: daoSharedMapTranslatedColumnsInRowToJson(
                      loc,
                      "description",
                      asTrimmedText
                    ),
                    primaryTerms:
                      loc?.primaryTerms?.length > 0
                        ? [
                            {
                              id: loc?.primaryTerms[0].id,
                              name: daoSharedMapTranslatedColumnsInRowToJson(
                                loc?.primaryTerms[0],
                                "name"
                              ),
                              slug: daoSharedMapTranslatedColumnsInRowToJson(
                                loc?.primaryTerms[0],
                                "slug"
                              ),
                            },
                          ]
                        : [],
                    terms:
                      loc?.terms?.length > 0
                        ? [
                            {
                              id: loc?.terms[0].id,
                              name: daoSharedMapTranslatedColumnsInRowToJson(
                                loc?.terms[0],
                                "name"
                              ),
                              slug: daoSharedMapTranslatedColumnsInRowToJson(
                                loc?.terms[0],
                                "slug"
                              ),
                            },
                          ]
                        : [],
                    heroImage:
                      loc?.heroImage?.id &&
                      loc?.heroImage?.status === ImageStatus.READY
                        ? {
                            id: loc?.heroImage.id,
                            meta: toPublicImageMeta(loc?.heroImage.meta),
                            status: loc?.heroImage.status,
                            cropPosition: loc?.heroImage.cropPosition,
                            alt: daoSharedMapTranslatedColumnsInRowToJson(
                              loc?.heroImage,
                              "alt"
                            ),
                            credits: daoSharedMapTranslatedColumnsInRowToJson(
                              loc?.heroImage,
                              "credits"
                            ),
                          }
                        : undefined,
                  },
                };
              return acc;
            }, mappedHighlights);
          }
        }

        const cTours = settingsHomepage?.highlights.reduce(
          (acc: any[], h: any, index: number) => {
            if (h.type === "tour" && h?.id && h?.item?.id)
              acc.push({
                ...h,
                index,
              });

            return acc;
          },
          []
        );

        if (cTours?.length) {
          const tours = await daoTour.query(defineAbilityFor(null), {
            where: {
              id: {
                in: cTours.map((l: any) => l.id),
              },
              status: PublishStatus.PUBLISHED,
            },
            select: {
              id: true,
              ...daoSharedGetTranslatedSelectColumns([
                "title",
                "slug",
                "teaser",
              ]),
              path: true,
              heroImage: {
                select: {
                  id: true,
                  status: true,
                  meta: true,
                  ...daoSharedGetTranslatedSelectColumns(["credits", "alt"]),
                  cropPosition: true,
                },
              },
              tourStops: {
                select: {
                  id: true,
                  number: true,
                  ...daoSharedGetTranslatedSelectColumns(["title"]),
                  location: {
                    select: {
                      id: true,
                      status: true,
                      lat: true,
                      lng: true,
                      ...daoSharedGetTranslatedSelectColumns(["title", "slug"]),
                      primaryTerms: {
                        orderBy: byIdOrder,
                        select: {
                          id: true,
                          ...daoSharedGetTranslatedSelectColumns([
                            "name",
                            "slug",
                          ]),
                          color: true,
                          colorDark: true,
                        },
                        where: {
                          taxonomyId: parseInt(
                            settings?.taxMapping?.typeOfInstitution ?? "0"
                          ),
                        },
                      },
                      terms: {
                        orderBy: byIdOrder,
                        select: {
                          id: true,
                          ...daoSharedGetTranslatedSelectColumns([
                            "name",
                            "slug",
                          ]),
                          color: true,
                          colorDark: true,
                        },
                        where: {
                          taxonomyId: parseInt(
                            settings?.taxMapping?.typeOfInstitution ?? "0"
                          ),
                        },
                      },
                    },
                  },
                },
                where: publicTourStopsWhere,
                orderBy: tourStopOrderBy,
              },
            },
            orderBy: {
              id: "asc",
            },
            pageSize: getApiConfig().db.defaultPageSize * 3,
          });

          if (tours?.length) {
            mappedHighlights = tours.reduce((acc, item: any) => {
              if (`tour_${item.id}` in mappedHighlights)
                return {
                  ...acc,
                  [`tour_${item.id}`]: {
                    id: item.id,
                    type: "tour",
                    title: daoSharedMapTranslatedColumnsInRowToJson(
                      item,
                      "title"
                    ),
                    slug: daoSharedMapTranslatedColumnsInRowToJson(
                      item,
                      "slug"
                    ),
                    teaser: daoSharedMapTranslatedColumnsInRowToJson(
                      item,
                      "teaser",
                      asTrimmedText
                    ),
                    tourStops:
                      publicTourStops(item?.tourStops ?? []).map((ts: any) => ({
                        id: ts.id,
                        number: ts.number,
                        title: daoSharedMapTranslatedColumnsInRowToJson(
                          ts,
                          "title"
                        ),
                        location: ts?.location
                          ? {
                              id: ts?.location.id,
                              lng: ts?.location.lng,
                              lat: ts?.location.lat,
                              title: daoSharedMapTranslatedColumnsInRowToJson(
                                ts?.location,
                                "title"
                              ),
                              slug: daoSharedMapTranslatedColumnsInRowToJson(
                                ts?.location,
                                "slug"
                              ),
                              primaryTerms: ts?.location?.primaryTerms?.length
                                ? ts?.location?.primaryTerms.map(
                                    (term: any) => ({
                                      id: term.id,
                                      color: term.color,
                                      colorDark: term.colorDark,
                                      name: daoSharedMapTranslatedColumnsInRowToJson(
                                        term,
                                        "name"
                                      ),
                                      slug: daoSharedMapTranslatedColumnsInRowToJson(
                                        term,
                                        "slug"
                                      ),
                                    })
                                  )
                                : null,
                              terms: ts?.location?.terms?.length
                                ? ts?.location?.terms.map((term: any) => ({
                                    id: term.id,
                                    color: term.color,
                                    colorDark: term.colorDark,
                                    name: daoSharedMapTranslatedColumnsInRowToJson(
                                      term,
                                      "name"
                                    ),
                                    slug: daoSharedMapTranslatedColumnsInRowToJson(
                                      term,
                                      "slug"
                                    ),
                                  }))
                                : null,
                            }
                          : null,
                      })) ?? [],
                    heroImage:
                      item?.heroImage?.id &&
                      item?.heroImage?.status === ImageStatus.READY
                        ? {
                            id: item?.heroImage.id,
                            meta: toPublicImageMeta(item?.heroImage.meta),
                            status: item?.heroImage.status,
                            cropPosition: item?.heroImage.cropPosition,
                            alt: daoSharedMapTranslatedColumnsInRowToJson(
                              item?.heroImage,
                              "alt"
                            ),
                            credits: daoSharedMapTranslatedColumnsInRowToJson(
                              item?.heroImage,
                              "credits"
                            ),
                          }
                        : undefined,
                  },
                };
              return acc;
            }, mappedHighlights);
          }
        }

        const cEvents = settingsHomepage?.highlights.reduce(
          (acc: any[], h: any, index: number) => {
            if (h.type === "event" && h?.id && h?.item?.id)
              acc.push({
                ...h,
                index,
              });

            return acc;
          },
          []
        );

        if (cEvents?.length) {
          const events = await daoEvent.query(defineAbilityFor(null), {
            where: {
              id: {
                in: cEvents.map((l: any) => l.id),
              },
              status: PublishStatus.PUBLISHED,
            },
            select: {
              id: true,
              ...daoSharedGetTranslatedSelectColumns([
                "title",
                "slug",
                "description",
              ]),
              firstEventDate: true,
              lastEventDate: true,
              hasOwnPlace: true,
              lat: true,
              lng: true,
              heroImage: {
                select: {
                  id: true,
                  status: true,
                  meta: true,
                  ...daoSharedGetTranslatedSelectColumns(["credits", "alt"]),
                  cropPosition: true,
                },
              },
              dates: {
                select: {
                  id: true,
                  date: true,
                  begin: true,
                  end: true,
                },
                orderBy: eventDateOrderBy,
              },
              locations: {
                // as the anonymous event query: a location that is not
                // published is not shown
                where: {
                  status: PublishStatus.PUBLISHED,
                },
                orderBy: byIdOrder,
                select: {
                  id: true,
                  lat: true,
                  lng: true,
                  ...daoSharedGetTranslatedSelectColumns(["title", "slug"]),
                  primaryTerms: {
                    orderBy: byIdOrder,
                    select: {
                      id: true,
                      ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
                      color: true,
                      colorDark: true,
                    },
                    where: {
                      taxonomyId: parseInt(
                        settings?.taxMapping?.typeOfInstitution ?? "0"
                      ),
                    },
                  },
                  terms: {
                    orderBy: byIdOrder,
                    select: {
                      id: true,
                      ...daoSharedGetTranslatedSelectColumns(["name", "slug"]),
                      color: true,
                      colorDark: true,
                    },
                    where: {
                      taxonomyId: parseInt(
                        settings?.taxMapping?.typeOfInstitution ?? "0"
                      ),
                    },
                  },
                },
              },
            },
            orderBy: {
              id: "asc",
            },
            pageSize: getApiConfig().db.defaultPageSize * 3,
          });

          if (events?.length) {
            mappedHighlights = events.reduce((acc, item: any) => {
              if (`event_${item.id}` in mappedHighlights)
                return {
                  ...acc,
                  [`event_${item.id}`]: {
                    id: item.id,
                    type: "event",
                    title: daoSharedMapTranslatedColumnsInRowToJson(
                      item,
                      "title"
                    ),
                    slug: daoSharedMapTranslatedColumnsInRowToJson(
                      item,
                      "slug"
                    ),
                    description: daoSharedMapTranslatedColumnsInRowToJson(
                      item,
                      "description",
                      asTrimmedText
                    ),
                    dates: item?.dates?.length > 0 ? item?.dates : [],
                    // the point to draw: the event's own while it has its own
                    // place, else that of the venue shown in `location`
                    hasOwnPlace: item?.hasOwnPlace === true,
                    lat: item?.hasOwnPlace
                      ? (item?.lat ?? null)
                      : (item?.locations?.[0]?.lat ?? null),
                    lng: item?.hasOwnPlace
                      ? (item?.lng ?? null)
                      : (item?.locations?.[0]?.lng ?? null),
                    location:
                      item?.locations?.length > 0
                        ? {
                            id: item?.locations[0].id,
                            lng: item?.locations[0].lng,
                            lat: item?.locations[0].lat,
                            title: daoSharedMapTranslatedColumnsInRowToJson(
                              item?.locations[0],
                              "title"
                            ),
                            slug: daoSharedMapTranslatedColumnsInRowToJson(
                              item?.locations[0],
                              "slug"
                            ),
                            primaryTerms: item?.locations[0].primaryTerms
                              ?.length
                              ? item?.locations[0].primaryTerms.map(
                                  (term: any) => ({
                                    id: term.id,
                                    color: term.color,
                                    colorDark: term.colorDark,
                                    name: daoSharedMapTranslatedColumnsInRowToJson(
                                      term,
                                      "name"
                                    ),
                                    slug: daoSharedMapTranslatedColumnsInRowToJson(
                                      term,
                                      "slug"
                                    ),
                                  })
                                )
                              : null,
                            terms: item?.locations[0].terms?.length
                              ? item?.locations[0].terms.map((term: any) => ({
                                  id: term.id,
                                  color: term.color,
                                  colorDark: term.colorDark,
                                  name: daoSharedMapTranslatedColumnsInRowToJson(
                                    term,
                                    "name"
                                  ),
                                  slug: daoSharedMapTranslatedColumnsInRowToJson(
                                    term,
                                    "slug"
                                  ),
                                }))
                              : null,
                          }
                        : null,
                    firstEventDate: item?.firstEventDate ?? null,
                    lastEventDate: item?.lastEventDate ?? null,
                    heroImage:
                      item?.heroImage?.id &&
                      item?.heroImage?.status === ImageStatus.READY
                        ? {
                            id: item?.heroImage.id,
                            meta: toPublicImageMeta(item?.heroImage.meta),
                            status: item?.heroImage.status,
                            cropPosition: item?.heroImage.cropPosition,
                            alt: daoSharedMapTranslatedColumnsInRowToJson(
                              item?.heroImage,
                              "alt"
                            ),
                            credits: daoSharedMapTranslatedColumnsInRowToJson(
                              item?.heroImage,
                              "credits"
                            ),
                          }
                        : undefined,
                  },
                };
              return acc;
            }, mappedHighlights);
          }
        }

        highlights = Object.keys(mappedHighlights).reduce(
          (acc: any, key: any) => {
            if (mappedHighlights[key]) acc.push(mappedHighlights[key]);

            return acc;
          },
          []
        );
      }

      let missionStatementPage: any;
      if (settingsHomepage?.missionStatementPage?.id) {
        // the page is read with the system ability: one that does not exist
        // or is not published is left out (checked below)
        const page = await daoPage
          .getById(
            defineSystemAbility(),
            settingsHomepage?.missionStatementPage?.id
          )
          .catch((err) => {
            // a page that was deleted is left out, the rest of the homepage is served
            if (err instanceof ApiError && err.statusCode === 404) return null;
            throw err;
          });
        if (page && page?.status === PublishStatus.PUBLISHED) {
          missionStatementPage = {
            id: page.id,
            title: daoSharedMapTranslatedColumnsInRowToJson(page, "title"),
            slug: daoSharedMapTranslatedColumnsInRowToJson(page, "slug"),
          };
        }
      }

      let missionStatement: any;
      if (settingsHomepage?.missionStatement) {
        missionStatement = Object.keys(
          settingsHomepage?.missionStatement
        ).reduce(
          (accMS: any, lang: any) => ({
            ...accMS,
            [lang]: htmlToText(settingsHomepage?.missionStatement[lang]),
          }),
          {}
        );
      }

      let metaDesc: any;
      if (settingsHomepage?.metaDesc) {
        metaDesc = Object.keys(settingsHomepage?.metaDesc).reduce(
          (accMS: any, lang: any) => ({
            ...accMS,
            [lang]: htmlToText(settingsHomepage?.metaDesc[lang]),
          }),
          {}
        );
      }

      return {
        highlights,
        missionStatementPage,
        missionStatement,
        metaDesc,
      };
    },
  }),
}));
