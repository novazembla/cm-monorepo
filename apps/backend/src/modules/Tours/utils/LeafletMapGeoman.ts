import L from "leaflet";
import { addMaplibreBaseLayer } from "~/utils/maplibreBaseLayer";
import "leaflet/dist/leaflet.css";
import "@geoman-io/leaflet-geoman-free";
import "@geoman-io/leaflet-geoman-free/dist/leaflet-geoman.css";
import pick from "lodash/pick";
import isEmpty from "lodash/isEmpty";

/** The toolbar languages Geoman ships. */
export type GeomanLang = L.PM.SupportLocales;

/** The paths the map draws, as GeoJSON. */
export type TourGeoJson = {
  type: string;
  features: GeoJSON.Feature[];
};

/** A numbered stop that the map shows as a marker. */
export type TourStopPoint = { number?: number; lat?: number; lng?: number };

/** What the map tracks of a layer it manages itself. */
type PathLayer = L.Polyline | L.Marker | L.CircleMarker;

/** A layer that Leaflet built from a GeoJSON feature, before it is recreated as its own shape. */
type FeatureLayer = {
  _latlng?: unknown;
  feature: { properties: { type?: string } };
  options: L.PathOptions & L.MarkerOptions;
  getLatLng(): L.LatLng;
  getLatLngs(): unknown;
};

export class LeafletMapGeoman {
  map: L.Map | undefined;
  lang: GeomanLang;
  /** False when the browser cannot draw the vector base map (no WebGL2). */
  readonly hasBaseMap: boolean = false;
  bounds: [[number, number], [number, number]];
  setGeoJson: (geoJson: TourGeoJson) => void;

  constructor(
    refContainer: React.RefObject<HTMLDivElement | null>,
    setGeoJson: (geoJson: TourGeoJson) => void,
    topLat: number,
    topLng: number,
    bottomLat: number,
    bottomLng: number,
    centerLat: number,
    centerLng: number,
    zoom: number,
    style: string,
    lang: GeomanLang
  ) {
    this.bounds = [
      [topLng, topLat],
      [bottomLng, bottomLat],
    ];

    this.setGeoJson = setGeoJson;
    this.lang = lang;

    if (refContainer?.current) {
      this.map = L.map(refContainer.current, {
        center: L.latLng(centerLat, centerLng),
        maxBounds: [
          [topLat, topLng],
          [bottomLat, bottomLng],
        ],
        zoom,
        minZoom: 11,
        maxZoom: 20,
      });

      this.hasBaseMap = addMaplibreBaseLayer(this.map, style);

      this.map.pm.setPathOptions({
        weight: 2,
        color: "black",
        fillColor: "green",
        fillOpacity: 0.4,
      });
      this.map.pm.setLang(lang);
      this.map.pm.addControls({
        drawControls: true,
        drawMarker: false,
        drawPolygon: false,
        drawCircle: false,
        drawRectangle: false,
        drawCircleMarker: false,
        drawPolyline: true,
        // newer Geoman versions offer a text tool by default; the tour path has no text layers
        drawText: false,
        oneBlock: true,
      });

      this.map.createPane("tour");
      const pane = this.map.getPane("tour");
      if (pane) {
        pane.style.zIndex = "200";
        pane.style.pointerEvents = "none";
      }

      this.map.on("pm:create", (event) => {
        this.attachEvents(event.layer);
        this.generateGeoJson();
      });
      this.map.on("pm:remove", (/* event */) => {
        this.generateGeoJson();
      });
    } else {
      throw Error("LeafLetMapGeopMan MapContainer Ref not set");
    }
  }

  /** Switches the drawing toolbar to another language; the map and its layers stay. */
  // fallow-ignore-next-line unused-class-member -- called through the map ref in TourPathEditor
  setLang(lang: GeomanLang) {
    if (lang === this.lang) return;
    this.lang = lang;
    if (!this.map) return;
    const { pm } = this.map;
    pm.setLang(lang);

    // Geoman rebuilds the toolbar buttons for the new language, all switched off. A mode that is
    // still running (e.g. a path half drawn) gets its button back, with its Finish/Cancel actions.
    const toolbar = pm.Toolbar as typeof pm.Toolbar & {
      toggleButton(
        name: string,
        status: boolean,
        disableOthers?: boolean
      ): boolean;
    };
    const line = pm.Draw.Line as unknown as { enabled(): boolean } | undefined;
    const running: [string, boolean][] = [
      ["drawPolyline", !!line?.enabled()],
      ["editMode", pm.globalEditModeEnabled()],
      ["dragMode", pm.globalDragModeEnabled()],
      ["cutPolygon", pm.globalCutModeEnabled()],
      ["removalMode", pm.globalRemovalModeEnabled()],
      ["rotateMode", pm.globalRotateModeEnabled()],
    ];
    for (const [button, enabled] of running)
      if (enabled) toolbar.toggleButton(button, true, false);
  }

  // fallow-ignore-next-line unused-class-member -- called through the map ref in TourPathEditor
  destroy() {
    this.map?.remove();
    this.map = undefined;
  }

  attachEvents(layer: L.Layer) {
    layer.on("pm:edit", () => {
      this.generateGeoJson();
    });
    layer.on("pm:cut", (e) => {
      this.attachEvents(e.layer);
      this.generateGeoJson();
    });
  }

  generateGeoJson() {
    const layers = this.findLayers();

    const geo = {
      type: "FeatureCollection",
      features: [] as GeoJSON.Feature[],
    };

    layers.forEach((layer) => {
      const geoJson = layer.toGeoJSON();
      if (!geoJson.properties) {
        geoJson.properties = {};
      }

      geoJson.properties.options = pick(layer.options as L.PathOptions, [
        "weight",
        "color",
      ]);

      const circleRadius = (layer.options as L.CircleMarkerOptions).radius;
      if (circleRadius) {
        const radius = parseFloat(String(circleRadius));
        if (radius % 1 !== 0) {
          geoJson.properties.options.radius = radius.toFixed(6);
        } else {
          geoJson.properties.options.radius = radius.toFixed(0);
        }
      }

      if (layer instanceof L.Rectangle) {
        geoJson.properties.type = "rectangle";
      } else if (layer instanceof L.Circle) {
        geoJson.properties.type = "circle";
      } else if (layer instanceof L.CircleMarker) {
        geoJson.properties.type = "circlemarker";
      } else if (layer instanceof L.Polygon) {
        geoJson.properties.type = "polygon";
      } else if (layer instanceof L.Polyline) {
        geoJson.properties.type = "polyline";
      } else if (layer instanceof L.Marker) {
        geoJson.properties.type = "marker";
      }

      geoJson.id = `id-${this.hashCode(JSON.stringify(geoJson))}`;
      geo.features.push(
        pick(geoJson, ["type", "properties", "geometry", "id"])
      );
    });

    this.setGeoJson(geo);
  }

  findLayers() {
    let layers: PathLayer[] = [];

    if (!this.map) return layers;

    this.map.eachLayer((layer) => {
      if (
        layer instanceof L.Polyline ||
        layer instanceof L.Marker ||
        layer instanceof L.Circle ||
        layer instanceof L.CircleMarker
      ) {
        layers.push(layer);
      }
    });

    // filter out layers that don't have the leaflet-geoman instance
    layers = layers.filter((layer) => !!layer.pm);

    // filter out everything that's leaflet-geoman specific temporary stuff
    layers = layers.filter(
      (layer) => !(layer as { _pmTempLayer?: boolean })._pmTempLayer
    );

    return layers;
  }

  hashCode(str: string) {
    let hash = 0;
    let i: number;
    let chr: number;
    if (str.length === 0) return hash;
    for (i = 0; i < str.length; i++) {
      chr = str.charCodeAt(i);
      hash = (hash << 5) - hash + chr;
      hash |= 0; // Convert to 32bit integer
    }
    return hash;
  }

  // fallow-ignore-next-line unused-class-member -- called through the map ref in TourPathEditor
  setTourStops(stops: TourStopPoint[]) {
    if (!this.map) return;

    if (!Array.isArray(stops)) return;

    this.map.eachLayer((layer) => {
      if (!(layer as { pm?: unknown }).pm && layer instanceof L.Marker) {
        layer.remove();
      }
    });

    const points = stops.map((stop) => ({
      type: "Feature",
      properties: {
        number: stop.number,
        show_on_map: true,
      },
      geometry: {
        type: "Point",
        coordinates: [stop.lng, stop.lat],
      },
    }));

    // Leaflet takes a plain list of features as well
    L.geoJSON(points as unknown as GeoJSON.FeatureCollection, {
      pointToLayer: (feature, latlng) => {
        const numberIcon = L.divIcon({
          className: "number-icon",
          iconSize: [20, 20],
          iconAnchor: [10, 10],
          html: feature.properties.number,
        });

        return new L.Marker(latlng, {
          icon: numberIcon,
          pmIgnore: true,
          pane: "tour",
        });
      },
    }).addTo(this.map);
  }

  // fallow-ignore-next-line unused-class-member -- called through the map ref in TourPathEditor
  loadGeoJson(features: Record<string, unknown>) {
    if (!this.map) return;

    this.findLayers().forEach((layer) => {
      layer.remove();
    });

    if (isEmpty(features)) return;

    try {
      const geoLayer = L.geoJSON(features as unknown as GeoJSON.GeoJsonObject, {
        style: (feature) => {
          return feature?.properties?.options;
        },
        pointToLayer: (feature, latlng) => {
          switch (feature.properties.type) {
            case "marker":
              return new L.Marker(latlng);
            case "circle":
              return new L.Circle(latlng, feature.properties.options);
            case "circlemarker":
              return new L.CircleMarker(latlng, feature.properties.options);
          }
          // Leaflet leaves out a point that gets no layer
          return null as unknown as L.Layer;
        },
      });

      geoLayer.getLayers().forEach((geoJsonLayer) => {
        if (!this.map) return;

        const layer = geoJsonLayer as unknown as FeatureLayer;
        // the layer kinds differ in what they take, and the GeoJSON names the kind
        let latlng: unknown;
        if (layer._latlng) {
          latlng = layer.getLatLng();
        } else {
          latlng = layer.getLatLngs();
        }

        let newLayer: L.Layer | undefined;
        switch (layer.feature.properties.type) {
          case "rectangle":
            newLayer = new L.Rectangle(
              latlng as L.LatLngBoundsExpression,
              layer.options
            ).addTo(this.map);
            break;
          case "circle":
            newLayer = new L.Circle(
              latlng as L.LatLngExpression,
              layer.options
            ).addTo(this.map);
            break;
          case "polygon":
            newLayer = new L.Polygon(
              latlng as L.LatLngExpression[],
              layer.options
            ).addTo(this.map);
            break;
          case "polyline":
            newLayer = new L.Polyline(
              latlng as L.LatLngExpression[],
              layer.options
            ).addTo(this.map);
            break;
          case "marker":
            newLayer = new L.Marker(
              latlng as L.LatLngExpression,
              layer.options
            ).addTo(this.map);
            break;
          case "circlemarker":
            newLayer = new L.CircleMarker(
              latlng as L.LatLngExpression,
              layer.options
            ).addTo(this.map);
            break;
        }

        if (newLayer) this.attachEvents(newLayer);
      });
    } catch (err) {
      console.error(err);
    }

    this.generateGeoJson();
  }
}
