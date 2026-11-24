/**
 * Time helpers for Vitest (unit + integration).
 *
 *   berlin("2030-05-01 10:00")       Berlin wall time -> Date (any process TZ)
 *   FIXED_NOW                        a fixed "now" (2030-04-01 12:00 Berlin)
 *   useTimeZone("UTC")               in a describe: process.env.TZ for the suite, restored afterwards
 *   freezeDate(berlin("2030-04-01 08:00"))   fake only Date (01 §10.1 #12); unfreezeDate() / auto-restored after each test
 *
 * Only `Date` is faked: faking timers would stall Prisma and pg.
 *
 *   const clock = useClock(berlin("2030-04-01 12:00"));   // fakes Date; auto-restored after the test
 *   clock.advance(days(91));                              // moves "now" forward (Date only)
 *   clock.set(berlin("2030-07-01 00:00")); clock.now()
 *   ago(days(8))                                          // a Date 8 days before the faked now
 *
 * What follows the fake clock (measured in support smoke tests, see README "Clock"):
 * - JS `new Date()` / `Date.now()` everywhere in the test process: the in-process API, cron
 *   job bodies (cutoffs like `new Date().getTime() - 7 days`), runScript() scripts, token
 *   `expires` values and JWT `iat`/`exp` (jsonwebtoken reads Date.now()).
 * - Also `@default(now())` and `@updatedAt`: the Prisma client fills them in JavaScript, so they
 *   take the faked time. NOT faked: Postgres `now()` in raw SQL. For purge ages set `updatedAt`
 *   explicitly (factories accept it, or `testDb().x.update({ data: { updatedAt } })` – an
 *   explicit value wins over @updatedAt).
 * - NOT advanced: timers. setTimeout/setInterval stay real (faking them stalls Prisma/pg),
 *   so in-memory windows that reset by timer (express-rate-limit's MemoryStore) do not
 *   reset when the clock is advanced; a rate test sends its N requests inside one real window.
 */
import { afterAll, afterEach, beforeAll, vi } from "vitest";
import { berlin } from "./berlin-time";

export {
  berlin,
  berlinOffsetMinutes,
  toBerlinDay,
  addDays,
} from "./berlin-time";

export const FIXED_NOW = berlin("2030-04-01 12:00");

/** Switch process.env.TZ for the enclosing describe (Node re-reads TZ on assignment). */
export function useTimeZone(tz: string): void {
  let previous: string | undefined;
  beforeAll(() => {
    previous = process.env.TZ;
    process.env.TZ = tz;
  });
  afterAll(() => {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  });
}

let frozen = false;

/** Fake only `Date`, set to `at`. Restored automatically after the current test. */
export function freezeDate(at: Date = FIXED_NOW): void {
  vi.useFakeTimers({ toFake: ["Date"], now: at });
  frozen = true;
}

export function unfreezeDate(): void {
  if (frozen) vi.useRealTimers();
  frozen = false;
}

afterEach(() => unfreezeDate());

export const days = (n: number): number => n * 24 * 60 * 60 * 1000;
export const minutes = (n: number): number => n * 60 * 1000;

export interface Clock {
  now(): Date;
  set(at: Date): void;
  advance(ms: number): void;
}

/** Fake `Date` (only) starting at `start`; restored automatically after the current test. */
export function useClock(start: Date = FIXED_NOW): Clock {
  freezeDate(start);
  return {
    now: () => new Date(),
    set: (at) => vi.setSystemTime(at),
    advance: (ms) => vi.setSystemTime(new Date(Date.now() + ms)),
  };
}

/** A Date `ms` before the (possibly faked) current time. */
export const ago = (ms: number): Date => new Date(Date.now() - ms);
