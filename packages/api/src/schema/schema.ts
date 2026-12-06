import { builder } from "./builder.js";

// every module that defines Pothos types or root fields, imported for its definitions
import "./shared.js";
import "./taxonomy.js";
import "./term.js";
import "./event.js";
import "./location.js";
import "./tour.js";
import "./tourStop.js";
import "./page.js";
import "./homepage.js";
import "./setting.js";
import "./module.js";
import "./search.js";
import "./map.js";
import "./file.js";
import "./image.js";
import "./dataImport.js";
import "./dataExport.js";
import "./auth.js";
import "./shareLink.js";
import "./user.js";

/** The schema the API serves. */
// keep the order of definition (Pothos sorts by default): arguments and input
// objects reach the resolvers with their keys in that order, as before, and
// introspection lists fields as before; `graphql/schema.graphql` is printed sorted
export const schema = builder.toSchema({ sortSchema: false });

export default schema;
