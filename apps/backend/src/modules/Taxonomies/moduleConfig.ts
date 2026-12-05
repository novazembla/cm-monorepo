import type { AppModule } from "~/types";

export const moduleRootPath = "/taxonomies";
export const multiLangFields = ["name", "slug"];

/** The modules whose records take taxonomies. */
export const modulesWithTaxonomies = (modules: Record<string, AppModule>) =>
  Object.keys(modules).reduce<AppModule[]>((acc, k) => {
    if (modules[k].withTaxonomies) acc.push(modules[k]);
    return acc;
  }, []);
