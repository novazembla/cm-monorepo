const settings = {
  enablePublicRegistration: true, // TODO: complete the example
  defaultPageSize: 50,
  privateJSONDataKeys: {
    all: ["password", "test1"],
    location: ["test2"],
    event: ["test3"],
    tour: ["test4"],
    user: ["password", "test5"],
  },
  geoCodingProvider: {
    autocomplete: "komoot",
    import: "komoot",
  },
  // https://en.wikipedia.org/wiki/ISO_3166-1_alpha-3 country codes
  geoCodingRegions: ["DEU"],
  // Upload limits and allowed file types per kind. Sizes are in bytes
  // (1024 * 1024 = 1 MiB). Allowed type names per kind: images: jpeg, png,
  // webp; documents: pdf, doc, docx; import: csv. An unknown type, or a type
  // another kind accepts, stops the start-up with an error.
  uploads: {
    images: { maxFileSize: 10 * 1024 * 1024, types: ["jpeg", "png", "webp"] },
    documents: { maxFileSize: 10 * 1024 * 1024, types: ["pdf", "doc", "docx"] },
    import: { maxFileSize: 50 * 1024 * 1024, types: ["csv"] },
  },
};

export default settings;
