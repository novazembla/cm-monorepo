// The app's own breakpoints (see theme/system.ts) as responsive style keys. Chakra only types its
// default breakpoints, the generated condition list is merged with the app's names here.
declare module "@chakra-ui/react/conditions" {
  interface Conditions {
    m: string;
    mw: string;
    t: string;
    tw: string;
    d: string;
    s: string;
  }
}

export {};
