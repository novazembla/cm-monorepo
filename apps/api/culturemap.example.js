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
  // Rate limit of the upload routes per client address (each route has its own
  // count): `public` for the anonymous /suggestionImage, `session` for each of
  // the logged-in routes. Behind a reverse proxy without "trust proxy" all
  // visitors share the proxy's address, so they share one public bucket.
  uploadRateLimit: { windowSeconds: 60, public: 10, session: 60 },
  // How long the signed download link of an export file works, in hours. Export
  // files are removed 24 hours after their last update by the housekeeping job.
  // Links are signed with JWT_SECRET.
  exportDownloadHours: 25,
};

export default settings;
