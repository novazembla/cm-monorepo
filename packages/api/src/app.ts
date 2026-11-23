import express, {
  Application,
  NextFunction,
  Request,
  Response,
  urlencoded,
} from "express";
import { join } from "path";
import cors from "cors";
import cookieParser from "cookie-parser";

import {
  getApiConfig,
  getCorsAllowedOrigins,
  assertUploadConfig,
} from "./config";
import {
  errorConvert404ToApiError,
  errorDisplayInResponse,
  errorProcessErrors,
} from "./middlewares/error";

import { morganErrorHandler, morganSuccessHandler } from "./middlewares/morgan";
import { ApiError } from "./utils";
import {
  imageUploadSpec,
  profileImageUploadSpec,
  suggestionImageUploadSpec,
  fileUploadSpec,
  importUploadSpec,
  getGeoJson,
} from "./routes";
import { createUploadRoute } from "./uploads/createUploadRoute";
import {
  getExportDownload,
  guardExportsFromStatic,
} from "./uploads/exportDownload";
export const app: Application = express();

export const initializeExpressApp = () => {
  const apiConfig = getApiConfig();

  assertUploadConfig(apiConfig.uploads);

  // The API listens on the loopback address behind a reverse proxy on the same
  // host. Only requests from loopback (the proxy) may name the visitor's address
  // in X-Forwarded-For, so the rate limits count each visitor on their own.
  app.set("trust proxy", "loopback");

  app.use(cookieParser());
  app.use(urlencoded({ extended: false }));

  // eslint-disable-next-line import/no-named-as-default-member
  app.use(cors({ ...apiConfig.corsOptions, origin: getCorsAllowedOrigins() }));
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
  app.use(morganErrorHandler);

  app.get("/geojson", getGeoJson);

  // the upload limiters read the window from the config: made here, once per app
  app.post("/profileImage", ...createUploadRoute(profileImageUploadSpec));
  app.post("/image", ...createUploadRoute(imageUploadSpec));
  app.post("/suggestionImage", ...createUploadRoute(suggestionImageUploadSpec));
  app.post("/file", ...createUploadRoute(fileUploadSpec));
  app.post("/import", ...createUploadRoute(importUploadSpec));

  // TODO: openar
  app.use(
    (
      err: Error | ApiError,
      req: Request,
      res: Response,
      next: NextFunction
    ) => {
      if (res.headersSent) {
        return next(err);
      }

      if (err instanceof ApiError) {
        res.status(err?.statusCode ?? 500);
        res.json({
          error: {
            name: err.name,
            message: err.message,
            statusCode: err?.statusCode,
            isOperational:
              typeof err?.isOperational !== "undefined"
                ? !!err?.isOperational
                : true,
          },
        });
      } else {
        res.status(500);
        res.json({
          error: {
            name: err.name,
            message: err.message,
          },
        });
      }
    }
  );
};

export const addTerminatingErrorHandlingToApp = () => {
  // any method on a path no route answered becomes a JSON 404
  app.use(errorConvert404ToApiError);
  app.use(errorProcessErrors);
  app.use(errorDisplayInResponse);
};

export default app;
