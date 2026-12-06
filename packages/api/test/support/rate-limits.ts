/**
 * The GraphQL rate limits of the test API, the child API and the e2e stack: so high that the many logins and
 * mutations of a test file never meet them. The tests of the limits use the site config's values instead
 * (`startTestApi({ rateLimits: "production" })`). Kept free of imports so every entry can load it.
 */
export const TEST_GRAPHQL_RATE_LIMIT = {
  windowSeconds: 60,
  authLogin: 1000,
  authPasswordRequest: 1000,
  authRequestEmailVerificationEmail: 1000,
  userSignup: 1000,
  authShareLogin: 1000,
};
