import express, { type Application, urlencoded } from "express";
import { join } from "node:path";
import cors from "cors";
import cookieParser from "cookie-parser";

import {
  getApiConfig,
  getCorsAllowedOrigins,
  assertUploadConfig,
  getPreviewKey,
} from "./config/index.js";
import {
  errorConvert404ToApiError,
  errorDisplayInResponse,
  errorProcessErrors,
} from "./middlewares/error.js";

import {
  morganErrorHandler,
  morganSuccessHandler,
} from "./middlewares/morgan.js";
import {
  imageUploadSpec,
  profileImageUploadSpec,
  suggestionImageUploadSpec,
  fileUploadSpec,
  importUploadSpec,
  getGeoJson,
} from "./routes/index.js";
import { createUploadRoute } from "./uploads/createUploadRoute.js";
import {
  getExportDownload,
  guardExportsFromStatic,
} from "./uploads/exportDownload.js";
export const app: Application = express();

export const initializeExpressApp = () => {
  // first, so a refused start registers nothing on the shared app
  getPreviewKey();

  const apiConfig = getApiConfig();

  assertUploadConfig(apiConfig.uploads);

  // The API listens on the loopback address behind a reverse proxy on the same
  // host. Only requests from loopback (the proxy) may name the visitor's address
  // in X-Forwarded-For, so the rate limits count each visitor on their own.
  app.set("trust proxy", "loopback");

  app.use(cookieParser());
  app.use(urlencoded({ extended: false }));

  app.use(cors({ ...apiConfig.corsOptions, origin: getCorsAllowedOrigins() }));
  // before the downloads and the static files, so their errors reach the log too:
  // an error skips every later middleware that is not an error handler
  app.use(morganErrorHandler);
  // exports are downloaded through their signed link only; static never reaches them
  app.get("/exports/:fileName", getExportDownload);
  app.use(guardExportsFromStatic);
  app.use(
    express.static(join(apiConfig.baseDir, apiConfig.publicDir), {
      setHeaders: (res) => {
        // an uploaded file is only ever shown as the type it really is
        res.setHeader("X-Content-Type-Options", "nosniff");
      },
    })
  );
  app.use(morganSuccessHandler);

  app.get("/geojson", getGeoJson);

  // the upload limiters read the window from the config: made here, once per app
  app.post("/profileImage", ...createUploadRoute(profileImageUploadSpec));
  app.post("/image", ...createUploadRoute(imageUploadSpec));
  app.post("/suggestionImage", ...createUploadRoute(suggestionImageUploadSpec));
  app.post("/file", ...createUploadRoute(fileUploadSpec));
  app.post("/import", ...createUploadRoute(importUploadSpec));
};

export const addTerminatingErrorHandlingToApp = () => {
  // any method on a path no route answered becomes a JSON 404
  app.use(errorConvert404ToApiError);
  app.use(errorProcessErrors);
  app.use(errorDisplayInResponse);
};

export default app;
