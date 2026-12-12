/**
 * The answer shapes the event tests read. Each type names only the fields the
 * tests look at; it is the tests' own statement, not the schema.
 */
export interface Localized {
  de: string;
  en: string;
}

export interface EventNode {
  id: number;
  status: number;
  ownerId: number;
  title: Localized;
  address: string;
  hasOwnPlace: boolean;
  lat: number | null;
  lng: number | null;
  directions: string;
  fullAddress: Record<string, unknown>;
  placeTerms: { id: number; taxonomyId: number }[];
  meta: Record<string, unknown> & { suggestionSubmittersPhone?: string };
  dates: { id: number; date: string; begin: string; end: string }[];
  terms: { id: number; name: Localized }[];
  primaryTerms: { id: number; name: Localized }[];
  locations: {
    id: number;
    title: Localized;
    address: Record<string, unknown>;
    terms: { id: number; taxonomyId: number; iconKey: string }[];
  }[];
  heroImage: Record<string, unknown> | null;
  images?: ({
    id: number;
    status: number;
    alt: Localized;
    credits: Localized;
  } | null)[];
}

export interface TaxonomyNode {
  id: number;
  terms: { id: number }[];
}

/** The answer of any event query or mutation the tests send. */
export interface EventsData {
  events: { totalCount?: number; events: EventNode[] };
  locations: { totalCount?: number; locations: { id: number }[] };
  tours: { totalCount?: number; tours: { id: number }[] };
  event: EventNode;
  eventCreate: EventNode;
  eventUpdate: EventNode;
  eventDuplicate: EventNode;
  eventSuggestion: EventNode;
  eventDelete: { id: number };
  imageDelete: { id: number };
  moduleTaxonomies: TaxonomyNode[];
  adminUsers: { id: number; firstName: string; lastName: string }[];
}
