/// <reference path="../../types/nexus-typegen.ts" />

import { objectType, extendType } from "nexus";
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
  daoSharedMapTranslatedColumnsInRowToJson,
  daoSharedGetTranslatedSelectColumns,
} from "../../dao";

import {
  htmlToTrimmedString,
  htmlToText,
  toPublicImageMeta,
} from "../../utils";
import { getApiConfig } from "../../config";
import { getSettings } from "../../services/serviceSetting";

export const Homepage = objectType({
  name: "Homepage",
  definition(t) {
    t.json("highlights");
    t.json("missionStatementPage");
    t.json("missionStatement");
    t.json("metaDesc");
  },
});

const descriptionMaxLength = 300;

const asTrimmedText = (val: any) => {
  return htmlToTrimmedString(val, descriptionMaxLength, true);
};

export const HomepageQuery = extendType({
  type: "Query",
  definition(t) {
    t.field("homepage", {
      type: "Homepage",

      async resolve() {
        const settingsHomepage = await getSettings("homepage");
        const settings = await getSettings("settings");

        if (Object.keys(settingsHomepage).length === 0)
          return {
            highlights: [],
            missionStatementPage: null,
            missionStatment: null,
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
                      slug: daoSharedMapTranslatedColumnsInRowToJson(
                        loc,
                        "slug"
                      ),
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
                        loc?.term?.length > 0
                          ? [
                              {
                                id: loc?.term[0].id,
                                name: daoSharedMapTranslatedColumnsInRowToJson(
                                  loc?.term[0],
                                  "name"
                                ),
                                slug: daoSharedMapTranslatedColumnsInRowToJson(
                                  loc?.term[0],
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
                        lat: true,
                        lng: true,
                        ...daoSharedGetTranslatedSelectColumns([
                          "title",
                          "slug",
                        ]),
                        primaryTerms: {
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
                  where: {
                    location: {
                      status: PublishStatus.PUBLISHED,
                    },
                  },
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
                        item?.tourStops.map((ts: any) => ({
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
                  orderBy: {
                    date: "asc",
                  },
                },
                locations: {
                  // as the anonymous event query: a location that is not
                  // published is not shown
                  where: {
                    status: PublishStatus.PUBLISHED,
                  },
                  select: {
                    id: true,
                    lat: true,
                    lng: true,
                    ...daoSharedGetTranslatedSelectColumns(["title", "slug"]),
                    primaryTerms: {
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
          // the page is read with the system ability so that a page that does
          // not exist still stops the query, while one that is not published is
          // only left out (checked below)
          const page = await daoPage.getById(
            defineSystemAbility(),
            settingsHomepage?.missionStatementPage?.id
          );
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
    });
  },
});
