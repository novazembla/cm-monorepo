import "i18next";

// The resources stay untyped, so `t(key, "default", values)` returns a string that is assignable to React nodes.
// The default namespace matches the runtime default ("translation").
declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "translation";
  }
}
