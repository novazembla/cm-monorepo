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
    autocomplete: "here",
    import: "here",
  },
  // https://en.wikipedia.org/wiki/ISO_3166-1_alpha-3 country codes
  geoCodingRegions: ["DEU", "GBR"],
};

export default settings;
