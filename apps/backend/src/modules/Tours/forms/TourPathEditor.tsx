import React, { useRef, useEffect, useState } from "react";

import { Box, Heading, Text } from "@chakra-ui/react";


import { geoJSONLineLength, LeafletMapGeoman } from "../utils";
import { useConfig } from "~/hooks";
import { useTranslation } from "react-i18next";
import { useFormContext } from "react-hook-form";


export const TourPathEditor = ({
  tourStops,
  name,
  path,
}: {
  tourStops: any[];
  path: Record<string, any>;
  name: string;
}) => {
  const { setValue, register } = useFormContext();
  const config = useConfig();
  const { t, i18n } = useTranslation();

  const refMapContainer = useRef<HTMLDivElement>(null);
  const refMap = useRef<LeafletMapGeoman>(undefined);
  const refInitialDataSet = useRef<boolean>(true);

  const [geoJSON, setGeoJSON] = useState<any>({});
  const [hasBaseMap, setHasBaseMap] = useState(true);
  

  let length = 0;
  if (geoJSON && geoJSON?.features && Array.isArray(geoJSON?.features)) {
    length = geoJSON.features.reduce((l: number, f: any) => {
      return l + geoJSONLineLength(f.geometry);
    }, 0);
  }

  useEffect(() => {
    if (!window || !refMapContainer.current || refMap.current) return;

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

    refMap.current = new LeafletMapGeoman(
      refMapContainer,
      (gJSON: any) => {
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
      i18n.language as any
    );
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (refMap.current) {
      refMap.current.setTourStops(tourStops);
      refMap.current.loadGeoJson(path);
      
    }

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refMap.current, JSON.stringify(path)]);

  useEffect(() => {
    if (refMap.current) {
      refMap.current.setTourStops(tourStops);
    }

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refMap.current, JSON.stringify(tourStops)]);

  return (
    <Box>
      <Heading as="h2" mb="3" mt="10">
        {t("module.tour.heading.tourPath", "Tour path")}
      </Heading>
      {!hasBaseMap && (
        <Text role="status" fontSize="sm" mb="2">
          {t(
            "map.noWebGl2",
            "This browser cannot show the background map. You can still use the map tools."
          )}
        </Text>
      )}
      <Box position="relative" w="100%" h="0" pb="66.66%">
        <Box
          position="absolute"
          top="0"
          left="0"
          w="100%"
          h="100%"
          bg="#fff"
        >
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
