/**
 * Upload stub for browser tests: replaces `axios.request` of the default axios instance, which the
 * uploaders (components/forms/FieldImageUploader.tsx, FieldFileUpload.tsx) call with `cancelToken`
 * (hooks/useAxiosCancelToken.ts) and `onUploadProgress`. No network, no production seam.
 *
 *   const up = stubUploads();                                  // restored after each test
 *   await userEvent.upload(page.getByLabelText(/^Image\s*\*?$/).first(), imageFile());
 *   await expect.poll(() => up.requests.length).toBe(1);
 *   up.last()?.route / .url / .method / .fields.ownerId / .connectWith / .file  // what was sent
 *
 *   up.respondWith("import", { data: importUploadResponse("event") });         // answer per route
 *   up.respondWith("image", { status: 500 });                                    // error (rejects)
 *
 *   const h = up.hold();                       // the NEXT request stays pending (interleaving)
 *   await h.reached;                           // it has arrived (h.request)
 *   h.request!.progress(50, 100);              // calls config.onUploadProgress({ loaded, total })
 *   h.release();                               // answer it now (route answer, or release({ data }) / release({ status: 500 }))
 *   // a cancel by the app (Cancel button, unmount) rejects the request the way axios does:
 *   // `axios.isCancel(error)` is true and `request.state` becomes "cancelled"
 *
 *   imageFile({ size, type, name }), csvFile(text), makeFile({ name, type, size })   // File builders
 *   imageUploadResponse(id), importUploadResponse(type, { mapping, errors, … })      // REST answer bodies
 *
 * Default answers: `image`, `profileImage`, `suggestionImage` → `imageUploadResponse(<9001, 9002, …>)`, `file` →
 * a file row. Any other route (e.g. `import`) without `respondWith` is rejected with HTTP 500 "No upload answer
 * for <route>" (and a console warning), like an unhandled GraphQL operation.
 */
import axios, {
  AxiosError,
  type AxiosProgressEvent,
  type AxiosRequestConfig,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from "axios";
import { afterEach, vi } from "vitest";
import { FileStatus, ImageStatus } from "@culturemap/core";
import { importMapping, type ImportExportType } from "./data";

/** The uploaders' minimum image size (`FieldSingleImage`/`FieldImages`: 1024 * 1024 * 0.0977 bytes). */
export const IMAGE_MIN_BYTES = Math.ceil(1024 * 1024 * 0.0977);

/** A `File` of exactly `size` bytes (zeros unless `content` is given) with the given MIME type. */
export function makeFile(o: {
  name: string;
  type: string;
  size?: number;
  content?: string;
}): File {
  const body =
    o.content !== undefined ? [o.content] : [new Uint8Array(o.size ?? 0)];
  return new File(body, o.name, { type: o.type });
}

/** An image the uploaders accept: `photo.jpg`, `image/jpeg`, 120 KB (above IMAGE_MIN_BYTES). */
export const imageFile = (
  o: { name?: string; type?: string; size?: number } = {}
) =>
  makeFile({
    name: o.name ?? "photo.jpg",
    type: o.type ?? "image/jpeg",
    size: o.size ?? 120 * 1024,
  });

export const DEFAULT_CSV =
  "Titel;ID;Beschreibung;Art;Termine\nJazzabend;e-1;Ein Abend;Konzert;2030-05-01T10:00\n";

/** A CSV file (`text/csv`) with the given text. */
export const csvFile = (content: string = DEFAULT_CSV, name = "import.csv") =>
  makeFile({ name, type: "text/csv", content });

/** The body `POST /image` answers with: the new Image row (status UPLOADED, so the uploader shows "processing"). */
export const imageUploadResponse = (
  id = 9001,
  overrides: Record<string, unknown> = {}
) => ({
  id,
  nanoid: `img${id}`,
  status: ImageStatus.UPLOADED,
  ownerId: 2,
  meta: {
    uploadFolder: "/img/2030/1",
    originalFileName: "photo.jpg",
    mimeType: "image/jpeg",
    imageType: "normal",
    size: 120 * 1024,
  },
  ...overrides,
});

/**
 * The body `POST /import` answers with: `{ file, initialParseResult }`. Default: the file was stored and the
 * first rows parsed into the complete `importMapping(type)` (the screen shows the mapping table). With parse
 * errors the API stores no file: pass `{ errors: [...] }` and the file is `null`.
 */
export const importUploadResponse = (
  type: ImportExportType,
  o: {
    mapping?: unknown[];
    errors?: string[];
    warnings?: string[];
    log?: string[];
    fileId?: number;
  } = {}
) => {
  const errors = o.errors ?? [];
  return {
    file:
      errors.length > 0
        ? null
        : {
            id: o.fileId ?? 32,
            status: FileStatus.UPLOADED,
            meta: {
              originalFileName: "import.csv",
              originalFileUrl: "http://127.0.0.1:9/csv/2030/1/import.csv",
              mimeType: "text/csv",
            },
          },
    initialParseResult: {
      mapping: o.mapping ?? importMapping(type),
      errors,
      warnings: o.warnings ?? [],
      log: o.log ?? [],
    },
  };
};

/** Success `{ data }` (HTTP `status`, default 200), or an error: `{ status: >= 400, data? }` or `{ error }` (rejects with it). */
export type UploadAnswer =
  | { data?: unknown; status?: number }
  | { error: unknown };
export type UploadAnswerFn =
  | UploadAnswer
  | ((req: UploadRequest) => UploadAnswer);

export interface UploadRequest {
  /** 1-based position among this stub's requests. */
  n: number;
  url: string;
  /** Last path segment of the URL: "image", "import", "file", "profileImage", … */
  route: string;
  method: string;
  /** The FormData fields; a File field is listed as `{ name, size, type }`. */
  fields: Record<string, string | { name: string; size: number; type: string }>;
  /** The uploaded File (first File field), if any. */
  file?: File;
  /** `fields.connectWith`, JSON-parsed. */
  connectWith: unknown;
  config: AxiosRequestConfig;
  state: "pending" | "succeeded" | "failed" | "cancelled";
  /** Report upload progress to the uploader (`config.onUploadProgress({ loaded, total })`). Only while pending. */
  progress(loaded: number, total: number): void;
}

export interface UploadHold {
  /** Resolves with the held request once it has arrived. */
  reached: Promise<UploadRequest>;
  request: UploadRequest | undefined;
  /** Answer the held request: with `answer`, or the route's current answer. A no-op once it is settled. */
  release(answer?: UploadAnswerFn): void;
  /** True once the request has been answered, rejected or cancelled. */
  readonly settled: boolean;
}

export interface UploadStub {
  requests: UploadRequest[];
  last(): UploadRequest | undefined;
  /** Set the answer for a route (last URL segment), for every later request. */
  respondWith(route: string, answer: UploadAnswerFn): void;
  /** Hold the next request (several calls hold the next requests in order). */
  hold(): UploadHold;
  restore(): void;
}

const DEFAULT_ROUTE_ANSWERS = (
  next: () => number
): Record<string, UploadAnswerFn> => ({
  image: () => ({ data: imageUploadResponse(next()) }),
  profileImage: () => ({
    data: imageUploadResponse(next(), { imageType: "profile" }),
  }),
  suggestionImage: () => ({ data: imageUploadResponse(next()) }),
  file: () => ({
    data: {
      id: next(),
      status: FileStatus.UPLOADED,
      meta: { originalFileName: "file.pdf" },
    },
  }),
});

let active: UploadStub | undefined;

afterEach(() => {
  active?.restore();
});

/** Install the stub on `axios.request` (replaces an active one). Restored after each test. */
export function stubUploads(
  answers: Record<string, UploadAnswerFn> = {}
): UploadStub {
  active?.restore();

  let nextId = 9000;
  const routeAnswers: Record<string, UploadAnswerFn> = {
    ...DEFAULT_ROUTE_ANSWERS(() => ++nextId),
    ...answers,
  };
  const requests: UploadRequest[] = [];
  const holds: {
    hold: UploadHold;
    arrive(req: UploadRequest, answer: (a?: UploadAnswerFn) => void): void;
  }[] = [];

  const resolveAnswer = (
    req: UploadRequest,
    a?: UploadAnswerFn
  ): UploadAnswer => {
    const fn = a ?? routeAnswers[req.route];
    if (!fn) {
      console.warn(`[test uploads] no answer for upload route "${req.route}"`);
      return {
        status: 500,
        data: { message: `No upload answer for ${req.route}` },
      };
    }
    return typeof fn === "function" ? fn(req) : fn;
  };

  const spy = vi.spyOn(axios, "request").mockImplementation(((
    config: AxiosRequestConfig
  ) => {
    const url = config.url ?? "";
    const fields: UploadRequest["fields"] = {};
    let file: File | undefined;
    if (config.data instanceof FormData) {
      config.data.forEach((value, key) => {
        if (value instanceof File) {
          fields[key] = {
            name: value.name,
            size: value.size,
            type: value.type,
          };
          file = file ?? value;
        } else fields[key] = value;
      });
    }
    let connectWith: unknown;
    if (typeof fields.connectWith === "string") {
      try {
        connectWith = JSON.parse(fields.connectWith);
      } catch {
        connectWith = fields.connectWith;
      }
    }

    return new Promise<AxiosResponse>((resolve, reject) => {
      const req: UploadRequest = {
        n: requests.length + 1,
        url,
        route:
          url
            .replace(/[?#].*$/, "")
            .split("/")
            .filter(Boolean)
            .pop() ?? "",
        method: (config.method ?? "get").toLowerCase(),
        fields,
        file,
        connectWith,
        config,
        state: "pending",
        progress(loaded, total) {
          if (req.state !== "pending") return;
          config.onUploadProgress?.({
            loaded,
            total,
            progress: total ? loaded / total : undefined,
            bytes: loaded,
            lengthComputable: true,
          } as AxiosProgressEvent);
        },
      };
      requests.push(req);

      const answer = (a?: UploadAnswerFn) => {
        if (req.state !== "pending") return;
        const result = resolveAnswer(req, a);
        if ("error" in result) {
          req.state = "failed";
          reject(result.error);
          return;
        }
        const status = result.status ?? 200;
        const response = {
          data: result.data,
          status,
          statusText: status < 400 ? "OK" : "Error",
          headers: {},
          config,
        } as AxiosResponse;
        if (status >= 400) {
          req.state = "failed";
          reject(
            new AxiosError(
              `Request failed with status code ${status}`,
              AxiosError.ERR_BAD_RESPONSE,
              config as InternalAxiosRequestConfig,
              null,
              response
            )
          );
        } else {
          req.state = "succeeded";
          resolve(response);
        }
      };

      // a cancel by the app rejects with the token's reason, as axios does (axios.isCancel(reason) === true)
      const token = config.cancelToken;
      if (token) {
        void token.promise.then((reason) => {
          if (req.state !== "pending") return;
          req.state = "cancelled";
          reject(reason);
        });
      }

      const h = holds.shift();
      if (h) h.arrive(req, answer);
      else void Promise.resolve().then(() => answer());
    });
  }) as unknown as typeof axios.request);

  const stub: UploadStub = {
    requests,
    last: () => requests[requests.length - 1],
    respondWith(route, answer) {
      routeAnswers[route] = answer;
    },
    hold() {
      let arrived: (req: UploadRequest) => void = () => undefined;
      let answerFn: ((a?: UploadAnswerFn) => void) | undefined;
      let pendingRelease: { a?: UploadAnswerFn } | undefined;
      const hold: UploadHold = {
        reached: new Promise<UploadRequest>((ok) => (arrived = ok)),
        request: undefined,
        release(a) {
          if (answerFn) answerFn(a);
          else pendingRelease = { a };
        },
        get settled() {
          return !!hold.request && hold.request.state !== "pending";
        },
      };
      holds.push({
        hold,
        arrive(req, answer) {
          hold.request = req;
          answerFn = answer;
          arrived(req);
          if (pendingRelease) answer(pendingRelease.a);
        },
      });
      return hold;
    },
    restore() {
      // a request still pending is rejected by the uploader's own cancel when the test unmounts it
      spy.mockRestore();
      holds.length = 0;
      if (active === stub) active = undefined;
    },
  };
  active = stub;
  return stub;
}
