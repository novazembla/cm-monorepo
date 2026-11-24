/** The seed area (packages/api/src/db/seed/dev/DESIGN.md): an ellipse around the centre, 9 km north–south, 7 km east–west. */
export const CENTRE = { lat: 52.511721, lng: 13.497919 };
export const AREA = { northSouthM: 9000, eastWestM: 7000 };

export function distanceM(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371000;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** True when the point lies inside the AREA ellipse around CENTRE. */
export function inArea(p: { lat: number; lng: number }): boolean {
  const ns = distanceM(CENTRE, { lat: p.lat, lng: CENTRE.lng });
  const ew = distanceM(CENTRE, { lat: CENTRE.lat, lng: p.lng });
  return (ns / AREA.northSouthM) ** 2 + (ew / AREA.eastWestM) ** 2 <= 1;
}
