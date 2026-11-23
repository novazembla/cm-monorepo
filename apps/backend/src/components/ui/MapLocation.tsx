import { useRef, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Grid, Box, AspectRatio, Text } from "@chakra-ui/react";

import L from "leaflet";
import { addMaplibreBaseLayer } from "~/utils/maplibreBaseLayer";
import "leaflet/dist/leaflet.css";

import type { GeoLocation } from "~/types";
import { useConfig } from "~/hooks";

import icon from "leaflet/dist/images/marker-icon.png";
import iconRetina from "leaflet/dist/images/marker-icon-2x.png";
import iconShadow from "leaflet/dist/images/marker-shadow.png";

const DefaultIcon = L.icon({
  iconRetinaUrl: iconRetina,
  iconUrl: icon,
  shadowUrl: iconShadow,
  iconSize: [25, 41],
  iconAnchor: [12, 41],
});

L.Marker.prototype.options.icon = DefaultIcon;

class LeafletLocationDisplay {
  pin: L.Marker | undefined;
  map: L.Map | undefined;
  hasBaseMap = false;

  constructor(
    refContainer: React.RefObject<HTMLDivElement | null>,
    mapBounds: [GeoLocation, GeoLocation],
    zoom: number,
    style: string
  ) {
    if (refContainer?.current) {
      this.map = L.map(refContainer.current, {
        maxBounds: [
          [mapBounds[0].lat, mapBounds[0].lng],
          [mapBounds[1].lat, mapBounds[1].lng],
        ],
        zoom,
        minZoom: 11,
      });

      this.hasBaseMap = addMaplibreBaseLayer(this.map, style);

      this.pin = undefined;
    } else {
      throw Error("LeafLetMapGeopMan MapContainer Ref not set");
    }
  }

  destroy() {
    this.map?.remove();
    this.map = undefined;
  }

  setPoint(geolocation: GeoLocation) {
    if (!this.map) return;

    if (!this.pin) {
      this.pin = L.marker(L.latLng(geolocation.lat, geolocation.lng), {}).addTo(
        this.map
      );
    } else {
      this.pin.setLatLng(new L.LatLng(geolocation.lat, geolocation.lng));
    }
    this.map.panTo(new L.LatLng(geolocation.lat, geolocation.lng));
  }
}

export const MapLocation = ({
  lat,
  lng,
}: {
  lat: number;
  lng: number;
}) => {
  const { t } = useTranslation();
  const config = useConfig();

  const refMapContainer = useRef<HTMLDivElement>(null);
  const refMap = useRef<LeafletLocationDisplay>(undefined);
  const [hasBaseMap, setHasBaseMap] = useState(true);

  // Remove the map when the screen goes away, so its WebGL context and listeners are released.
  useEffect(() => {
    return () => {
      refMap.current?.destroy();
      refMap.current = undefined;
    };
  }, []);

  useEffect(() => {
    if (
      !window ||
      !refMapContainer.current ||
      !config.mapOuterBounds ||
      !config.mapStyleUrl
    )
      return;

    if (!refMap.current) {
      refMap.current = new LeafletLocationDisplay(
        refMapContainer,
        config.mapOuterBounds,
        13,
        config.mapStyleUrl
      );
      setHasBaseMap(refMap.current.hasBaseMap);
    }

    refMap.current.setPoint({
      lat,
      lng,
    });
  }, [lat, lng, config.mapOuterBounds, config.mapStyleUrl]);

  const format = (val: any) => {
    try {
      if (typeof val === "string") {
        return parseFloat(val).toFixed(8);
      }
      
      return val.toFixed(8);

    } catch (err) {
      return "Number format error";
    }
  }

  return (
    <Grid
      w="100%"
      templateColumns={{ base: "100%", t: "1fr 1fr" }}
      templateRows={{ base: "auto 1fr", t: "auto" }}
      gap={{ base: "4", s: "6" }}
      mt="2"
    >
      <Box>
        {!hasBaseMap && (
          <Text role="status" fontSize="sm" mb="2">
            {t(
              "map.noWebGl2",
              "This browser cannot show the background map. You can still use the map tools."
            )}
          </Text>
        )}
        <AspectRatio ratio={16 / 9}>
          <Box w="100%" h="100%" ref={refMapContainer}></Box>
        </AspectRatio>
      </Box>
      <Box>
        <Text fontSize="md" fontWeight="normal">
          {t("form.geolocation.lat.label", "Latitude")}
          <br />
        </Text>

        <Text>{format(lat)}</Text>

        <Text fontSize="md" fontWeight="normal">
          {t("form.geolocation.lng.label", "Longitude")}
        </Text>

        <Text>{format(lng)}</Text>
      </Box>
    </Grid>
  );
};
