/**
 * The answer shapes the location tests read. Each type names only the fields
 * the tests look at; it is the tests' own statement, not the schema.
 */
interface Localized {
  de: string;
  en: string;
}

interface LocationNode {
  id: number;
  status: number;
  ownerId: number;
  title: Localized;
  meta: Record<string, unknown> | null;
  contactInfo: Record<string, unknown>;
  lat: number | null;
  lng: number | null;
  terms: { id: number }[];
  primaryTerms: { id: number; name: Localized }[];
  heroImage: Record<string, unknown> | null;
  events: {
    id: number;
    hasOwnPlace: boolean | null;
    dates: { date: string }[];
  }[];
}

/** The answer of any location query or mutation the tests send. */
export interface LocationsData {
  locations: { totalCount?: number; locations: LocationNode[] };
  location: LocationNode;
  locationCreate: LocationNode;
  locationUpdate: LocationNode;
  locationDelete: { result: boolean };
  suggestion: LocationNode;
  geocode: { count: number; geojson: unknown };
}
