// Chakra 2 colour scales, kept so the screens look as they did. "wine" is the app brand scale
// (https://smart-swatch.netlify.app/#b248bb).

type Scale = Record<
  "50" | "100" | "200" | "300" | "400" | "500" | "600" | "700" | "800" | "900",
  { value: string }
>;

const gray: Scale = {
  50: { value: "#F7FAFC" },
  100: { value: "#EDF2F7" },
  200: { value: "#E2E8F0" },
  300: { value: "#CBD5E0" },
  400: { value: "#A0AEC0" },
  500: { value: "#718096" },
  600: { value: "#4A5568" },
  700: { value: "#2D3748" },
  800: { value: "#1A202C" },
  900: { value: "#171923" },
};

const red: Scale = {
  50: { value: "#FFF5F5" },
  100: { value: "#FED7D7" },
  200: { value: "#FEB2B2" },
  300: { value: "#FC8181" },
  400: { value: "#F56565" },
  500: { value: "#E53E3E" },
  600: { value: "#C53030" },
  700: { value: "#9B2C2C" },
  800: { value: "#822727" },
  900: { value: "#63171B" },
};

const green: Scale = {
  50: { value: "#F0FFF4" },
  100: { value: "#C6F6D5" },
  200: { value: "#9AE6B4" },
  300: { value: "#68D391" },
  400: { value: "#48BB78" },
  500: { value: "#38A169" },
  600: { value: "#2F855A" },
  700: { value: "#276749" },
  800: { value: "#22543D" },
  900: { value: "#1C4532" },
};

const blue: Scale = {
  50: { value: "#ebf8ff" },
  100: { value: "#bee3f8" },
  200: { value: "#90cdf4" },
  300: { value: "#63b3ed" },
  400: { value: "#4299e1" },
  500: { value: "#3182ce" },
  600: { value: "#2b6cb0" },
  700: { value: "#2c5282" },
  800: { value: "#2a4365" },
  900: { value: "#1A365D" },
};

const orange: Scale = {
  50: { value: "#FFFAF0" },
  100: { value: "#FEEBC8" },
  200: { value: "#FBD38D" },
  300: { value: "#F6AD55" },
  400: { value: "#ED8936" },
  500: { value: "#DD6B20" },
  600: { value: "#C05621" },
  700: { value: "#9C4221" },
  800: { value: "#7B341E" },
  900: { value: "#652B19" },
};

const yellow: Scale = {
  50: { value: "#FFFFF0" },
  100: { value: "#FEFCBF" },
  200: { value: "#FAF089" },
  300: { value: "#F6E05E" },
  400: { value: "#ECC94B" },
  500: { value: "#D69E2E" },
  600: { value: "#B7791F" },
  700: { value: "#975A16" },
  800: { value: "#744210" },
  900: { value: "#5F370E" },
};

const teal: Scale = {
  50: { value: "#E6FFFA" },
  100: { value: "#B2F5EA" },
  200: { value: "#81E6D9" },
  300: { value: "#4FD1C5" },
  400: { value: "#38B2AC" },
  500: { value: "#319795" },
  600: { value: "#2C7A7B" },
  700: { value: "#285E61" },
  800: { value: "#234E52" },
  900: { value: "#1D4044" },
};

const cyan: Scale = {
  50: { value: "#EDFDFD" },
  100: { value: "#C4F1F9" },
  200: { value: "#9DECF9" },
  300: { value: "#76E4F7" },
  400: { value: "#0BC5EA" },
  500: { value: "#00B5D8" },
  600: { value: "#00A3C4" },
  700: { value: "#0987A0" },
  800: { value: "#086F83" },
  900: { value: "#065666" },
};

const purple: Scale = {
  50: { value: "#FAF5FF" },
  100: { value: "#E9D8FD" },
  200: { value: "#D6BCFA" },
  300: { value: "#B794F4" },
  400: { value: "#9F7AEA" },
  500: { value: "#805AD5" },
  600: { value: "#6B46C1" },
  700: { value: "#553C9A" },
  800: { value: "#44337A" },
  900: { value: "#322659" },
};

const pink: Scale = {
  50: { value: "#FFF5F7" },
  100: { value: "#FED7E2" },
  200: { value: "#FBB6CE" },
  300: { value: "#F687B3" },
  400: { value: "#ED64A6" },
  500: { value: "#D53F8C" },
  600: { value: "#B83280" },
  700: { value: "#97266D" },
  800: { value: "#702459" },
  900: { value: "#521B41" },
};

const wine: Scale = {
  50: { value: "#fde9ff" },
  100: { value: "#ebc6ed" },
  200: { value: "#d9a1de" },
  300: { value: "#c97dd0" },
  400: { value: "#b958c1" },
  500: { value: "#9f3ea7" },
  600: { value: "#7d2f83" },
  700: { value: "#59225e" },
  800: { value: "#37133a" },
  900: { value: "#170418" },
};

export const v2Palettes = {
  gray,
  red,
  green,
  blue,
  orange,
  yellow,
  teal,
  cyan,
  purple,
  pink,
};

export { wine };
