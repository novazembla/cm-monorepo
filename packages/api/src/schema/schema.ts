import { builder } from "./builder";

// every module that defines Pothos types or root fields, imported for its definitions
import "./shared";
import "./taxonomy";
import "./term";
import "./event";
import "./location";
import "./tour";
import "./tourStop";
import "./page";
import "./homepage";
import "./setting";
import "./module";
import "./search";
import "./map";
import "./file";
import "./image";
import "./dataImport";
import "./dataExport";
import "./auth";
import "./user";

/** The schema the API serves. */
// keep the order of definition (Pothos sorts by default): arguments and input
// objects reach the resolvers with their keys in that order, as with Nexus, and
// introspection lists fields as before; `graphql/schema.graphql` is printed sorted
export const schema = builder.toSchema({ sortSchema: false });

export default schema;
