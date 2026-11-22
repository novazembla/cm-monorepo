import { Checkbox, chakra } from "@chakra-ui/react";

// The tick the checkboxes always showed: 10px wide, drawn with a 2px stroke.
export const CheckboxMark = () => (
  <Checkbox.Indicator>
    <chakra.svg
      viewBox="0 0 12 10"
      boxSize="10px"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <polyline points="1.5 6 4.5 9 10.5 1" />
    </chakra.svg>
  </Checkbox.Indicator>
);
