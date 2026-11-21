import "i18next";

// Matches the runtime option in `i18n.ts`: a missing or null resource returns the key, never null,
// so `t()` results stay assignable to React nodes.
declare module "i18next" {
  interface CustomTypeOptions {
    returnNull: false;
  }
}
