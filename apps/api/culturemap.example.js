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
    autocomplete: "nominatim",
    import: "nominatim",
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
  // Rate limit of the GraphQL operations that anonymous callers could abuse:
  // calls per window (`windowSeconds`) for `authLogin` and `authPasswordRequest`
  // (counted per e-mail address, upper and lower case alike),
  // `authRequestEmailVerificationEmail` (per user), `userSignup` and
  // `authShareLogin` (the exchange of an edit link; both per client
  // address; behind a reverse proxy without "trust proxy" all visitors share the
  // proxy's address). Every call counts, refused ones included. A call over the
  // limit is answered with HTTP 429, code TOO_MANY_REQUESTS and a Retry-After
  // header. The values are read when the API starts: change them, then restart.
  graphqlRateLimit: {
    windowSeconds: 60,
    authLogin: 10,
    authPasswordRequest: 10,
    authRequestEmailVerificationEmail: 10,
    userSignup: 10,
    authShareLogin: 10,
  },
  // How long the signed download link of an export file works, in hours. Export
  // files are removed 24 hours after their last update by the housekeeping job.
  // Links are signed with JWT_SECRET.
  exportDownloadHours: 25,
};

export default settings;
