/**
 * The served schema keeps the order the fields were defined in (`toSchema({ sortSchema: false })`).
 * An input object reaches a resolver with its keys in that order, and the DAO and its error
 * messages see them in it; sorted by name they would change. The expected orders are the ones of the
 * Nexus definitions the types were ported from.
 *
 * Targets:
 * - packages/api/src/schema/schema.ts › schema
 * - packages/api/src/schema/taxonomy.ts, term.ts, event.ts, location.ts, tour.ts, tourStop.ts, page.ts, setting.ts, search.ts,
 *   user.ts, auth.ts, image.ts, dataImport.ts, dataExport.ts
 */
import { describe, expect, it } from "vitest";
import type { GraphQLInputObjectType, GraphQLObjectType } from "graphql";

import { schema } from "../../../src/schema/schema";

const inputKeys = (name: string) =>
  Object.keys((schema.getType(name) as GraphQLInputObjectType).getFields());
const argKeys = (type: "Query" | "Mutation", field: string) =>
  (schema.getType(type) as GraphQLObjectType)
    .getFields()
    [field].args.map((a) => a.name);

describe("field order of the served schema", () => {
  it("TaxonomyUpsertInput lists its keys as the Nexus type did", () => {
    expect(inputKeys("TaxonomyUpsertInput")).toEqual([
      "name",
      "slug",
      "hasIcons",
      "hasReducedVisibility",
      "hasColor",
      "isRequired",
      "collectPrimaryTerm",
      "modules",
    ]);
  });

  it("TermCreateInput and TermUpdateInput list their keys as the Nexus types did", () => {
    expect(inputKeys("TermCreateInput")).toEqual([
      "name",
      "slug",
      "taxonomyId",
      "hasReducedVisibility",
      "iconKey",
      "berlinDeKey",
      "color",
      "colorDark",
    ]);
    expect(inputKeys("TermUpdateInput")).toEqual([
      "name",
      "slug",
      "hasReducedVisibility",
      "iconKey",
      "berlinDeKey",
      "color",
      "colorDark",
    ]);
  });

  it("the event and location inputs list their keys as the Nexus types did", () => {
    expect(inputKeys("EventUpsertInput")).toEqual([
      "title",
      "slug",
      "status",
      "isFree",
      "ticketFee",
      "isImported",
      "address",
      "fullAddress",
      "directions",
      "hasOwnPlace",
      "lat",
      "lng",
      "organiser",
      "description",
      "metaDesc",
      "owner",
      "terms",
      "primaryTerms",
      "placeTerms",
      "dates",
      "locations",
      "heroImage",
      "images",
      "socialMedia",
    ]);
    expect(inputKeys("EventSuggestionInput")).toEqual([
      "title",
      "slug",
      "description",
      "fullAddress",
      "directions",
      "organiser",
      "isFree",
      "ticketFee",
      "meta",
      "terms",
      "heroImage",
      "dates",
      "socialMedia",
    ]);
    expect(inputKeys("LocationUpsertInput")).toEqual([
      "title",
      "slug",
      "status",
      "metaDesc",
      "description",
      "address",
      "geoCodingInfo",
      "contactInfo",
      "accessibilityInformation",
      "socialMedia",
      "offers",
      "eventLocationId",
      "agency",
      "owner",
      "lat",
      "lng",
      "terms",
      "primaryTerms",
      "heroImage",
      "images",
    ]);
    expect(inputKeys("LocationSuggestionInput")).toEqual([
      "title",
      "slug",
      "description",
      "meta",
      "address",
      "contactInfo",
      "socialMedia",
      "offers",
      "terms",
      "heroImage",
    ]);
  });

  it("the tour and tour stop inputs list their keys as the Nexus types did", () => {
    expect(inputKeys("TourUpsertInput")).toEqual([
      "title",
      "slug",
      "duration",
      "distance",
      "teaser",
      "description",
      "path",
      "metaDesc",
      "heroImage",
      "owner",
      "status",
      "orderNumber",
    ]);
    expect(inputKeys("TourStopOrderInput")).toEqual(["id", "number"]);
    expect(inputKeys("TourStopCreateInput")).toEqual([
      "title",
      "tourId",
      "teaser",
      "description",
      "metaDesc",
      "locationId",
    ]);
    expect(inputKeys("TourStopUpdateInput")).toEqual([
      "title",
      "tourId",
      "teaser",
      "description",
      "locationId",
      "metaDesc",
      "heroImage",
      "images",
    ]);
  });

  it("the page and settings inputs list their keys as the Nexus types did", () => {
    expect(inputKeys("PageUpsertInput")).toEqual([
      "title",
      "slug",
      "heroImage",
      "intro",
      "content",
      "metaDesc",
      "owner",
      "status",
    ]);
    expect(inputKeys("SettingsUpdateInput")).toEqual(["key", "scope", "value"]);
  });

  it("the arguments of the page, settings and search fields keep their order", () => {
    expect(argKeys("Query", "pages")).toEqual([
      "pageIndex",
      "pageSize",
      "orderBy",
      "where",
    ]);
    expect(argKeys("Query", "page")).toEqual(["slug", "id"]);
    expect(argKeys("Mutation", "pageCreate")).toEqual(["data"]);
    expect(argKeys("Mutation", "pageUpdate")).toEqual(["id", "data"]);
    expect(argKeys("Mutation", "pageDelete")).toEqual(["id"]);
    expect(argKeys("Query", "quickSearch")).toEqual([
      "search",
      "lang",
      "termIds",
      "modules",
    ]);
    expect(argKeys("Query", "settings")).toEqual(["scope"]);
    expect(argKeys("Mutation", "settingsUpdate")).toEqual(["data"]);
    expect(argKeys("Query", "moduleTaxonomies")).toEqual(["key"]);
    expect(argKeys("Query", "geocode")).toEqual(["q"]);
  });

  it("the arguments of the list fields keep their order", () => {
    expect(argKeys("Query", "terms")).toEqual([
      "taxonomyId",
      "pageIndex",
      "pageSize",
      "orderBy",
      "where",
    ]);
    expect(argKeys("Query", "taxonomies")).toEqual([
      "pageIndex",
      "pageSize",
      "orderBy",
      "where",
    ]);
    expect(argKeys("Mutation", "taxonomyUpdate")).toEqual(["id", "data"]);
    for (const field of ["events", "locations", "tours"])
      expect(argKeys("Query", field)).toEqual([
        "pageIndex",
        "pageSize",
        "orderBy",
        "where",
      ]);
    expect(argKeys("Query", "event")).toEqual(["slug", "id"]);
    expect(argKeys("Mutation", "eventUpdate")).toEqual(["id", "data"]);
    expect(argKeys("Mutation", "tourReorderTourStops")).toEqual(["id", "data"]);
  });

  it("the user, image, import and export inputs list their keys as the Nexus types did", () => {
    expect(inputKeys("UserSignupInput")).toEqual([
      "firstName",
      "lastName",
      "email",
      "password",
      "acceptedTerms",
    ]);
    expect(inputKeys("UserProfileUpdateInput")).toEqual([
      "firstName",
      "lastName",
      "email",
    ]);
    expect(inputKeys("UserCreateInput")).toEqual([
      "firstName",
      "lastName",
      "email",
      "password",
      "role",
      "userBanned",
      "ownsEventImports",
      "ownsContentOnDelete",
      "ownsSubmittedSuggestions",
      "acceptedTerms",
    ]);
    expect(inputKeys("UserUpdateInput")).toEqual([
      "firstName",
      "lastName",
      "email",
      "role",
      "userBanned",
      "ownsEventImports",
      "ownsContentOnDelete",
      "ownsSubmittedSuggestions",
    ]);
    expect(inputKeys("ImageUpdateInput")).toEqual(["meta", "ownerId"]);
    expect(inputKeys("DataImportUpsertInput")).toEqual([
      "title",
      "type",
      "log",
      "errors",
      "warnings",
      "mapping",
      "lang",
      "status",
    ]);
    expect(inputKeys("DataExportUpsertInput")).toEqual([
      "title",
      "type",
      "lang",
      "meta",
    ]);
  });

  it("the arguments of the user, image, import, export and auth fields keep their order", () => {
    expect(argKeys("Query", "users")).toEqual([
      "pageIndex",
      "pageSize",
      "orderBy",
      "where",
    ]);
    expect(argKeys("Query", "images")).toEqual([
      "taxonomyId",
      "pageIndex",
      "pageSize",
      "orderBy",
      "where",
    ]);
    expect(argKeys("Query", "dataImports")).toEqual([
      "pageIndex",
      "pageSize",
      "orderBy",
      "where",
    ]);
    expect(argKeys("Query", "dataExports")).toEqual([
      "pageIndex",
      "pageSize",
      "orderBy",
      "where",
    ]);
    expect(argKeys("Mutation", "authLogin")).toEqual([
      "scope",
      "email",
      "password",
    ]);
    expect(argKeys("Mutation", "authPasswordReset")).toEqual([
      "password",
      "token",
    ]);
    expect(argKeys("Mutation", "userProfileUpdate")).toEqual([
      "scope",
      "id",
      "data",
    ]);
    expect(argKeys("Mutation", "dataImportFileDelete")).toEqual(["id", "type"]);
  });
});
