import { Box } from "@chakra-ui/react";

/** @public */
export const MapCoordinates = ({ lat, lng }: { lat: number; lng: number }) => {
  return (
    <Box w="100%" height={200}>
      <b>{lat}</b>/<b>{lng}</b>
    </Box>
  );
};
