/**
 * The answer shapes the tour tests read. Each type names only the fields the
 * tests look at; it is the tests' own statement, not the schema.
 */
interface Localized {
  de: string;
  en: string;
}

export interface TourStopNode {
  id: number;
  number: number;
  locationId: number | null;
  title: Localized;
  location: { id: number; title: Localized; lat: number; lng: number };
  heroImage: Record<string, unknown> | null;
  images: { id: number }[];
  tour: TourNode;
}

export interface TourNode {
  id: number;
  status: number;
  ownerId: number;
  title: Localized;
  path: unknown;
  heroImage: Record<string, unknown> | null;
  tourStopCount: number;
  tourStops: TourStopNode[];
}

/** The answer of any tour or tour stop query or mutation the tests send. */
export interface ToursData {
  tours: { totalCount?: number; tours: TourNode[] };
  tour: TourNode;
  tourCreate: TourNode;
  tourUpdate: TourNode;
  tourDelete: { result: boolean };
  tourReorderTourStops: TourNode;
  tourStopRead: TourStopNode;
  tourStopCreate: TourStopNode;
  tourStopDelete: { result: boolean };
  adminUsers: { id: number }[];
}
