import L from "leaflet";
import "maplibre-gl/dist/maplibre-gl.css";
import { setWorkerUrl } from "maplibre-gl";
import maplibreWorkerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import { maplibreGL } from "@maplibre/maplibre-gl-leaflet";

// The bundler moves maplibre's code away from its worker file, so tell it where the worker is.
setWorkerUrl(maplibreWorkerUrl);

const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">Openstreet Map Contributors</a>';

// Leaflet's own default prefix, without the flag newer Leaflet versions add to it.
const LEAFLET_PREFIX =
  '<a href="https://leafletjs.com" title="A JS library for interactive maps">Leaflet</a>';

/**
 * Draws the vector base map under a Leaflet map and sets the attribution prefix.
 * Returns false when the browser has no WebGL2 and no base map was added.
 */
export function addMaplibreBaseLayer(map: L.Map, style: string): boolean {
  map.attributionControl.setPrefix(LEAFLET_PREFIX);

  // Without WebGL2 maplibre throws while the layer is added, and a half-added layer keeps throwing
  // on every map move. The markers and drawing tools still work on a blank background.
  // The test context is released at once: browsers allow only about 16 live WebGL contexts and
  // drop the oldest one beyond that, which could blank a visible base map.
  const context = document.createElement("canvas").getContext("webgl2");
  context?.getExtension("WEBGL_lose_context")?.loseContext();
  if (!context) return false;

  maplibreGL({
    style,
    attributionControl: { customAttribution: ATTRIBUTION },
  }).addTo(map);

  return true;
}
