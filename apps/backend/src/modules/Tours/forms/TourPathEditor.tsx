import { useRef, useEffect, useEffectEvent, useState } from "react";
import type { RefObject } from "react";

import { Box, Heading } from "@chakra-ui/react";

import { geoJSONLineLength, LeafletMapGeoman } from "../utils";
import type {
  GeoJsonLineGeometry,
  GeomanLang,
  TourGeoJson,
  TourStopPoint,
} from "../utils";
import { NoBaseMapNotice } from "~/components/ui/NoBaseMapNotice";
import { useConfig } from "~/hooks";
import { useTranslation } from "react-i18next";
import { useFormContext } from "react-hook-form";

export const TourPathEditor = ({
  tourStops,
  name,
  path,
}: {
  tourStops: TourStopPoint[];
  path: Record<string, unknown>;
  name: string;
}) => {
  const { setValue, register } = useFormContext();
  const config = useConfig();
  const { t, i18n } = useTranslation();

  const refMapContainer = useRef<HTMLDivElement>(null);
  const refMap = useRef<LeafletMapGeoman>(undefined);
  const refInitialDataSet = useRef<boolean>(true);

  const [geoJSON, setGeoJSON] = useState<Partial<TourGeoJson>>({});
  const [hasBaseMap, setHasBaseMap] = useState(true);

  let length = 0;
  const geoJSONFeatures = geoJSON?.features;
  if (Array.isArray(geoJSONFeatures)) {
    length = geoJSONFeatures.reduce((l: number, f) => {
      // a geometry that is no line has no length
      return l + (geoJSONLineLength(f.geometry as GeoJsonLineGeometry) ?? 0);
    }, 0);
  }

  // The map is built once from the values of the render that mounts it (the config is static); a
  // language switch only changes the toolbar language (below), so an unsaved drawn path stays.
  const buildMap = useEffectEvent(
    (container: RefObject<HTMLDivElement | null>) => {
      const bounds = [
        [
          config?.mapOuterBounds?.[0].lat ?? 0,
          config?.mapOuterBounds?.[0].lng ?? 0,
        ],
        [
          config?.mapOuterBounds?.[1].lat ?? 0,
          config?.mapOuterBounds?.[1].lng ?? 0,
        ],
      ];

      return new LeafletMapGeoman(
        container,
        (gJSON) => {
          setGeoJSON(gJSON);
          setValue(name, gJSON, { shouldDirty: !refInitialDataSet.current });
        },
        bounds[0][0],
        bounds[0][1],
        bounds[1][0],
        bounds[1][1],
        (bounds[0][0] + bounds[1][0]) / 2,
        (bounds[0][1] + bounds[1][1]) / 2,
        13,
        config.mapStyleUrl ?? "",
        i18n.language as GeomanLang
      );
    }
  );

  useEffect(() => {
    if (!window || !refMapContainer.current || refMap.current) return;

    refMap.current = buildMap(refMapContainer);
    setHasBaseMap(refMap.current.hasBaseMap);

    // give the other effect a little bit of time to be applied
    // and then make any path change dirty the form
    const timer = setTimeout(() => {
      refInitialDataSet.current = false;
    }, 500);

    // remove the map when the screen goes away; a rebuilt map starts its gate again
    return () => {
      clearTimeout(timer);
      refInitialDataSet.current = true;
      refMap.current?.destroy();
      refMap.current = undefined;
    };
  }, []);

  useEffect(() => {
    refMap.current?.setLang(i18n.language as GeomanLang);
  }, [i18n.language]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the path is pushed to the map when the map object or the serialised path changes
  useEffect(() => {
    if (refMap.current) {
      refMap.current.setTourStops(tourStops);
      refMap.current.loadGeoJson(path);
    }
  }, [refMap.current, JSON.stringify(path)]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the tour stops are pushed to the map when the map object or the stops change
  useEffect(() => {
    if (refMap.current) {
      refMap.current.setTourStops(tourStops);
    }
  }, [refMap.current, JSON.stringify(tourStops)]);

  return (
    <Box>
      <Heading as="h2" mb="3" mt="10">
        {t("module.tour.heading.tourPath", "Tour path")}
      </Heading>
      {!hasBaseMap && <NoBaseMapNotice />}
      <Box position="relative" w="100%" h="0" pb="66.66%">
        <Box position="absolute" top="0" left="0" w="100%" h="100%" bg="#fff">
          <Box className="mapcontainer" h="100%" ref={refMapContainer}></Box>
          <Box
            position="absolute"
            bottom="2"
            left="2"
            zIndex="9999"
            p="1"
            bg="#fff"
            borderRadius="md"
            border="1px solid"
            fontSize="sm"
            borderColor="gray.400"
          >
            ~{(length / 1000).toFixed(2)}km / {(length / 1600).toFixed(2)}mi
          </Box>
        </Box>
      </Box>
      <input type="hidden" {...register(name)} />
    </Box>
  );
};
