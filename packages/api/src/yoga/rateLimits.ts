import { GraphQLError } from "graphql";
import {
  useRateLimiter as rateLimiterPlugin,
  Store,
} from "@envelop/rate-limiter";
import type { Identity } from "@envelop/rate-limiter";

import type { ApiGraphqlRateLimit } from "../config/index.js";
import type { ResolverContext } from "../schema/context.js";

/** More keys than this and the store drops the ones whose window has passed. */
const SWEEP_ABOVE_KEYS = 10_000;

/**
 * The call times per key, kept in memory. A key with no call left in its window
 * is removed, so the memory does not grow with every address ever tried.
 */
export class WindowStore extends Store {
  private readonly calls = new Map<string, readonly number[]>();

  private nextSweepAt = 0;

  /** How often the store scanned for expired keys (a scan costs the whole map, so it runs at most once per window). */
  sweeps = 0;

  constructor(private readonly maxKeys = SWEEP_ABOVE_KEYS) {
    super();
  }

  private static keyOf(identity: Identity): string {
    return `${identity.contextIdentity}\u0000${identity.fieldIdentity}`;
  }

  getForIdentity(identity: Identity): readonly number[] {
    return this.calls.get(WindowStore.keyOf(identity)) ?? [];
  }

  setForIdentity(
    identity: Identity,
    timestamps: readonly number[],
    windowMs = 0
  ): void {
    const key = WindowStore.keyOf(identity);
    if (timestamps.length > 0) this.calls.set(key, timestamps);
    else this.calls.delete(key);

    if (this.calls.size <= this.maxKeys) return;

    const now = Date.now();
    if (now >= this.nextSweepAt) {
      this.nextSweepAt = now + windowMs;
      this.sweep(now, windowMs);
    }

    // still too many live keys: the oldest ones go (insertion order)
    const keys = this.calls.keys();
    while (this.calls.size > this.maxKeys) {
      const oldest = keys.next();
      if (oldest.done) break;
      this.calls.delete(oldest.value);
    }
  }

  /** Number of keys held. */
  get size(): number {
    return this.calls.size;
  }

  private sweep(now: number, windowMs: number): void {
    this.sweeps += 1;
    this.calls.forEach((timestamps, key) => {
      const newest = timestamps[timestamps.length - 1];
      if (newest === undefined || newest + windowMs <= now)
        this.calls.delete(key);
    });
  }
}

const MESSAGE = "Too many requests, please try again later";

const requireLimit = (name: string, value: number) => {
  if (!Number.isInteger(value) || value < 1)
    throw new Error(
      `graphqlRateLimit.${name} must be a whole number of at least 1 (got ${String(
        value
      )})`
    );
};

/** What identifies the e-mail address of a login or a password request, upper and lower case alike. */
const byEmail = (_ctx: unknown, args: Record<string, unknown>) =>
  String(args.email ?? "")
    .trim()
    .toLowerCase();

/** What identifies the caller of an operation that has no account to count on: the client address. */
const byClientIp = (ctx: ResolverContext) =>
  ctx.req.ip ?? ctx.req.socket?.remoteAddress ?? "unknown";

/**
 * The limits of the operations an anonymous caller could abuse (the config's
 * `graphqlRateLimit`). Every call counts, refused ones included; the first
 * field over the limit refuses the whole operation, before any resolver runs.
 * The limits are fixed when the plugin is created.
 */
export const fieldRateLimitsPlugin = (
  limits: ApiGraphqlRateLimit,
  store: Store = new WindowStore()
): ReturnType<typeof rateLimiterPlugin> => {
  const { windowSeconds, ...perField } = limits;
  const known = [
    "authLogin",
    "authPasswordRequest",
    "authRequestEmailVerificationEmail",
    "userSignup",
    "authShareLogin",
  ];
  Object.keys(perField).forEach((name) => {
    if (!known.includes(name))
      throw new Error(
        `graphqlRateLimit.${name} is not a known limit (known: windowSeconds, ${known.join(
          ", "
        )})`
      );
  });
  requireLimit("windowSeconds", windowSeconds);
  Object.entries(perField).forEach(([name, value]) => {
    requireLimit(name, value);
  });
  const window = `${windowSeconds}s`;

  const field = (
    name: keyof typeof perField,
    identifyFn: (ctx: ResolverContext, args: Record<string, unknown>) => string
  ) => ({
    type: "Mutation",
    field: name,
    max: perField[name],
    window,
    message: MESSAGE,
    // the plugin hands the context over as `unknown`; it is the resolver context
    identifyFn: (ctx: unknown, args: Record<string, unknown>) =>
      identifyFn(ctx as ResolverContext, args),
  });

  return rateLimiterPlugin({
    identifyFn: () => "graphql",
    store,
    transformError: (message) =>
      new GraphQLError(message, {
        extensions: {
          code: "TOO_MANY_REQUESTS",
          http: {
            status: 429,
            headers: { "Retry-After": String(windowSeconds) },
          },
        },
      }),
    configByField: [
      field("authLogin", byEmail),
      field("authPasswordRequest", byEmail),
      field("authRequestEmailVerificationEmail", (_ctx, args) =>
        String(args.userId)
      ),
      field("userSignup", byClientIp),
      field("authShareLogin", byClientIp),
    ],
  });
};
