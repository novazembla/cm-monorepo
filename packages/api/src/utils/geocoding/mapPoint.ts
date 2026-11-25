/** A location's place on the map, `lat` and `lng` as stored. */
export interface MapPoint {
  lat: number;
  lng: number;
}

/**
 * The map point of a location, or null when it has no coordinates: a place
 * that is not known is left off the map instead of being put at 0,0.
 */
export const locationMapPoint = (location: {
  lat?: number | null;
  lng?: number | null;
}): MapPoint | null =>
  typeof location.lat === "number" && typeof location.lng === "number"
    ? { lat: location.lat, lng: location.lng }
    : null;
