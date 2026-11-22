// convert TokenTypes to int ... TODO:
export enum TokenTypes {
  ACCESS = "access",
  REFRESH = "refresh",
  RESET_PASSWORD = "resetPassword",
  VERIFY_EMAIL = "verifyEmail",
  PREVIEW = "preview",
  // an access token that was ended before it expired (logout)
  REVOKED_ACCESS = "revokedAccess",
}

export default TokenTypes;
