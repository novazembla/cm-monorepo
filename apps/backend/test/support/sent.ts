/**
 * What the admin forms send, as the tests read it. The recording Apollo client keeps the variables of every
 * operation as loose `Record<string, unknown>`; the tests read nested fields of them (`variables.data.dates`).
 * `SentVariables` names the fields the tests read, over all operations: a field is only present for the
 * operations that send it. Fields that a test only passes to `expect` are `unknown` or a loose object.
 * Through `r.apollo` (renderWithProviders) the recorded calls already carry this type; a handler gets its
 * variables untyped and reads them through `sentVariables(v)`.
 */
import type { GqlVariables, RecordedCall, TestApollo } from "./apollo";

type Localized = Record<string, string>;
type Input = Record<string, unknown>;

export interface SentDate {
  id?: number;
  date: string;
  begin: string;
  end: string;
}

/** An event update sends the rows as an array, an event create as `{ create: rows }`. */
export type SentDates = SentDate[] & { create: SentDate[] };

export interface SentImages {
  set: unknown;
  update: {
    where: { id: number };
    data: { orderNumber: number; alt_de: string };
  }[];
}

export interface SentPathFeature {
  geometry: { type: string; coordinates: unknown[] };
  properties: { type: string };
}

export interface SentData {
  owner: { connect?: { id?: number } };
  status: unknown;
  lat: number;
  lng: number;
  terms: Input;
  primaryTerms: Input;
  placeTerms: Input;
  locations: unknown;
  geoCodingInfo: unknown;
  heroImage: Input;
  images: SentImages;
  address: unknown;
  contactInfo: unknown;
  socialMedia: unknown;
  fullAddress: unknown;
  agency: unknown;
  directions: unknown;
  hasOwnPlace: unknown;
  hasColor: unknown;
  collectPrimaryTerm: unknown;
  isRequired: unknown;
  iconKey: unknown;
  berlinDeKey: unknown;
  hasReducedVisibility: unknown;
  color: unknown;
  colorDark: unknown;
  taxonomyId: unknown;
  tourId: unknown;
  locationId: unknown;
  modules: unknown;
  firstName: unknown;
  lastName: unknown;
  email: unknown;
  mapping: unknown;
  meta: Input;
  title: Localized;
  name: Localized;
  slug: Localized;
  metaDesc: Localized;
  intro: Localized;
  content: Localized;
  offers: Localized;
  teaser: Localized;
  description: Localized;
  dates: SentDates;
  path: { type: string; features: SentPathFeature[] };
}

export interface SentVariables {
  id: number;
  taxonomyId: number;
  where: { fullText?: { contains?: string } } | null | undefined;
  data: SentData;
}

export interface SentCall extends RecordedCall {
  variables: GqlVariables & SentVariables;
}

export interface SentApollo
  extends Omit<TestApollo, "calls" | "callsOf" | "lastCall"> {
  calls: SentCall[];
  callsOf(operationName: string): SentCall[];
  lastCall(operationName: string): SentCall | undefined;
}

export const sentApollo = (apollo: TestApollo): SentApollo =>
  apollo as SentApollo;

/** The variables of an operation, typed for reading in a handler. */
export const sentVariables = (variables: GqlVariables): SentVariables =>
  variables as GqlVariables & SentVariables;

/**
 * A recorded call with its loose variables, for operations whose `data` is not the usual input object
 * (the settings update sends a list of rows).
 */
export const asRecorded = (
  call: SentCall | undefined
): RecordedCall | undefined => call;
