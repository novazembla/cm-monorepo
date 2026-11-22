import React from "react";
import { Flex, Spinner } from "@chakra-ui/react";

export const LoadingIcon = ({
  size = 90,
  type = "full",
}: {
  size?: number;
  type: "full" | "light" | "inline";
}) => {
  const h =
    type === "full"
      ? {
          base: "calc(100vh - 106px)",
          tw: "calc(100vh -  142px)",
        }
      : "100%";

  let inlineProps = {};

  if (type === "inline")
    inlineProps = {
      position: "absolute",
      top: "50%",
      left: 0,
      transform: "translateY(-50%)",
    };
  return (
    <Flex
      w="100%"
      height={h}
      minH={h}
      justify="center"
      alignItems="center"
      {...inlineProps}
    >
      <Spinner
        color="wine.400"
        borderWidth={`${Math.max(2, Math.round(size / 15))}px`}
        css={{ "--spinner-size": `${size}px` }}
      />
    </Flex>
  );
};
