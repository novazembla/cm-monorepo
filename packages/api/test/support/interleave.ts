/**
 * Deterministic interleaving for race tests (plan round two §5 WP0 item 5).
 *
 *   import { holdCall, failCall, apiModule, apiPrisma } from "../../support/interleave";
 *
 *   // hold the 1st call of a DAO/service export until the test releases it
 *   const tokenDao = await apiModule<typeof import("../../../src/dao/token")>("dao/token");
 *   const hold = holdCall(tokenDao, "daoTokenDeleteMany");      // { call: 2 } holds the 2nd call instead
 *   const session = await api.loginAs("editor");                 // login runs on; the delete waits
 *   const args = await hold.reached;                             // resolves with the call's arguments
 *   hold.release();                                              // the original now runs
 *   await hold.settled;                                          // … and has finished (resolved or rejected)
 *
 *   // hold a direct Prisma call (code that uses `prisma.x.y(...)` without a DAO)
 *   const prisma = await apiPrisma();                            // the client instance the API and crons use
 *   const h = holdCall(prisma.dataImport, "findFirst");
 *
 *   // hold a call AFTER it has run (e.g. a transaction that has counted and not yet committed)
 *   const after = holdAfter(await apiModule("dao/galleryLimit"), "daoGalleryAssertWithinLimit");
 *
 *   // make the n-th call reject (the other calls run normally)
 *   const f = failCall(await apiModule("dao/event"), "daoEventChangeOwner", { call: 1, error: new Error("boom") });
 *   f.calls                                                      // how many calls were seen
 *
 * How it works: `vi.spyOn(target, method)` with an implementation that calls the
 * original. Rules (measured, see support README):
 * - Vitest transforms `packages/api/src`, so a spy on a module namespace catches calls
 *   from OTHER modules (`import { x } from "../dao/token"` reads the namespace at call
 *   time). Calls inside the SAME module (a function calling its sibling directly) are
 *   not caught – spy the next call outward, or the Prisma delegate.
 * - Spy the module the caller imports from: serviceAuth imports `../dao/token`, most
 *   services import the `../dao` barrel. A spy on `dao/token` also catches calls made
 *   through the barrel (`export *` forwards to the same namespace binding) – confirmed in
 *   the smoke for both forms.
 * - `apiModule()` returns the instance the in-process API uses. After `runScript()`
 *   (which calls `vi.resetModules()`), `import()` yields FRESH instances: spy before the
 *   first `runScript` of a test, or spy the instance you hand to the code under test.
 * - Prisma delegates are stable objects in 3.15 (`prisma.token === prisma.token`), so a
 *   spy on `apiPrisma().token.deleteMany` sticks; scripts create their OWN PrismaClient
 *   and are not reached this way.
 * - Every hold is released and every spy restored after each test (afterEach below), so a
 *   forgotten hold cannot block un-awaited calls of the next test.
 */
import { afterEach, vi } from "vitest";

/** Any function, for matching a method's parameter list. */
type AnyFn = (...args: never[]) => unknown;
/** A method as it is called by the spy: any arguments, any result. */
type Callable = (this: unknown, ...args: unknown[]) => unknown;
type MethodArgs<T, K extends keyof T> = T[K] extends AnyFn
  ? Parameters<T[K]>
  : unknown[];

export interface Hold<A extends unknown[] = unknown[]> {
  /** Resolves with the arguments once the held call has been reached. */
  reached: Promise<A>;
  /** Lets the held call continue into the original implementation. */
  release(): void;
  /** Resolves when the held call's original implementation has finished (never rejects). */
  settled: Promise<void>;
  /** Number of calls seen so far (held one included). */
  readonly calls: number;
  restore(): void;
}

export interface Fail {
  readonly calls: number;
  restore(): void;
}

const active: { release?: () => void; restore: () => void }[] = [];

afterEach(() => {
  for (let a = active.pop(); a; a = active.pop()) {
    a.release?.();
    a.restore();
  }
});

/** Hold the `call`-th call (default 1st) of `target[method]` until `release()`. */
export function holdCall<T extends object, K extends keyof T & string>(
  target: T,
  method: K,
  opts: { call?: number } = {}
): Hold<MethodArgs<T, K>> {
  const n = opts.call ?? 1;
  const original = (target as unknown as Record<string, Callable>)[method];
  if (typeof original !== "function")
    throw new Error(`holdCall: ${method} is not a function`);
  let calls = 0;
  let reachedResolve!: (a: MethodArgs<T, K>) => void;
  let releaseResolve!: () => void;
  let settledResolve!: () => void;
  const reached = new Promise<MethodArgs<T, K>>((ok) => {
    reachedResolve = ok;
  });
  const gate = new Promise<void>((ok) => (releaseResolve = ok));
  const settled = new Promise<void>((ok) => (settledResolve = ok));
  const spy = vi
    .spyOn(target as unknown as Record<string, Callable>, method)
    .mockImplementation(async function (this: unknown, ...args: unknown[]) {
      calls += 1;
      if (calls !== n) return original.apply(this, args);
      reachedResolve(args as MethodArgs<T, K>);
      await gate;
      try {
        return await original.apply(this, args);
      } finally {
        settledResolve();
      }
    });
  const restore = () => spy.mockRestore();
  active.push({ release: releaseResolve, restore });
  return {
    reached,
    release: () => releaseResolve(),
    settled,
    get calls() {
      return calls;
    },
    restore,
  };
}

/**
 * Hold the `call`-th call (default 1st) of `target[method]` AFTER the original has run, until `release()`.
 * The call's effects are done (a write in an open transaction, say) but its caller has not got the answer:
 * a transaction that waits for it stays open. `reached` resolves with the call's arguments once the
 * original has finished; a call that rejects is not held. `settled` resolves when the hold is released.
 */
export function holdAfter<T extends object, K extends keyof T & string>(
  target: T,
  method: K,
  opts: { call?: number } = {}
): Hold<MethodArgs<T, K>> {
  const n = opts.call ?? 1;
  const original = (target as unknown as Record<string, Callable>)[method];
  if (typeof original !== "function")
    throw new Error(`holdAfter: ${method} is not a function`);
  let calls = 0;
  let reachedResolve!: (a: MethodArgs<T, K>) => void;
  let releaseResolve!: () => void;
  let settledResolve!: () => void;
  const reached = new Promise<MethodArgs<T, K>>((ok) => {
    reachedResolve = ok;
  });
  const gate = new Promise<void>((ok) => (releaseResolve = ok));
  const settled = new Promise<void>((ok) => (settledResolve = ok));
  const spy = vi
    .spyOn(target as unknown as Record<string, Callable>, method)
    .mockImplementation(async function (this: unknown, ...args: unknown[]) {
      calls += 1;
      const result = await original.apply(this, args);
      if (calls !== n) return result;
      reachedResolve(args as MethodArgs<T, K>);
      await gate;
      settledResolve();
      return result;
    });
  const restore = () => spy.mockRestore();
  active.push({ release: releaseResolve, restore });
  return {
    reached,
    release: () => releaseResolve(),
    settled,
    get calls() {
      return calls;
    },
    restore,
  };
}

/** Make the `call`-th call of `target[method]` reject with `error`; the others run normally. */
export function failCall<T extends object, K extends keyof T & string>(
  target: T,
  method: K,
  opts: { call?: number; error?: unknown } = {}
): Fail {
  const n = opts.call ?? 1;
  const original = (target as unknown as Record<string, Callable>)[method];
  if (typeof original !== "function")
    throw new Error(`failCall: ${method} is not a function`);
  let calls = 0;
  const spy = vi
    .spyOn(target as unknown as Record<string, Callable>, method)
    .mockImplementation(async function (this: unknown, ...args: unknown[]) {
      calls += 1;
      if (calls === n)
        throw (
          opts.error ??
          new Error(`failCall: injected failure of ${method} call ${n}`)
        );
      return original.apply(this, args);
    });
  const restore = () => spy.mockRestore();
  active.push({ restore });
  return {
    get calls() {
      return calls;
    },
    restore,
  };
}

const SRC_LOADERS: Record<string, () => Promise<unknown>> = import.meta.glob(
  "../../src/**/*.ts"
);

/**
 * Import a module of `packages/api/src` by its path below src (no extension), e.g.
 * `apiModule("dao/token")`, `apiModule("services/serviceUser")`, `apiModule("config")` (→ config/index.ts).
 * Same instance as the in-process API (until `vi.resetModules()`).
 */
export async function apiModule<M = unknown>(path: string): Promise<M> {
  const base = `../../src/${path.replace(/\.ts$/, "").replace(/\/$/, "")}`;
  const load = SRC_LOADERS[`${base}.ts`] ?? SRC_LOADERS[`${base}/index.ts`];
  if (!load)
    throw new Error(`apiModule: no module packages/api/src/${path}.ts`);
  return load() as Promise<M>;
}

/** The API's Prisma client singleton (db/client getPrismaClient()) – used by DAOs and cron jobs. */
export async function apiPrisma(): Promise<
  import("../../src/db/client").ApiPrismaClient
> {
  const client =
    await apiModule<typeof import("../../src/db/client")>("db/client");
  return client.getPrismaClient();
}
