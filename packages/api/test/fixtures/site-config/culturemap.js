// Site config for the tests and the e2e stack (the counterpart of the
// git-ignored apps/api/culturemap.js of a real installation). Tests rely on
// these values: the private test keys, the geocoders (Nominatim for the admin
// address search, HERE for imports and suggestions), the regions.
const settings = {
  enablePublicRegistration: false,
  defaultPageSize: 50,
  privateJSONDataKeys: {
    all: ["password", "test1"],
    location: ["test2"],
    event: ["test3"],
    tour: ["test4"],
    user: ["password", "test5"],
  },
  geoCodingProvider: {
    autocomplete: "nominatim",
    import: "here",
  },
  // https://en.wikipedia.org/wiki/ISO_3166-1_alpha-3 country codes
  geoCodingRegions: ["DEU", "GBR"],
};

export default settings;
