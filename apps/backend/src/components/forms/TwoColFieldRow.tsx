import React from "react";
import { SimpleGrid, useBreakpointValue } from "@chakra-ui/react";

// kept apart from the call: a literal with the app's own breakpoint names fails the breakpoint typing
const gapByBreakpoint = { base: 2, t: 6 };

export const TwoColFieldRow = ({
  children,
  type,
}: {
  children: React.ReactNode;
  type?: "multilang" | undefined;
}): React.JSX.Element | null => {
  const gap = useBreakpointValue(gapByBreakpoint);

  let props = {
    columns: { base: 1, t: 2 },
    gap: gap,
    mt: 4,
  };

  if (type && type === "multilang") {
    props = {
      columns: { base: 1, t: 2 },
      gap: gap ?? 2,
      mt: 8,
    };
  }

  return (
    <SimpleGrid
      {...props}
      _first={{ mt: 0 }}
      css={{
        "& > div:nth-of-type(2n)": {
          mt: "0",
        },
      }}
      w="100%"
    >
      {children}
    </SimpleGrid>
  );
};

export default TwoColFieldRow;
