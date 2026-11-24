/**
 * Berlin wall time -> Date, independent of the process TZ (no vitest imports;
 * used by factories, e2e and tests).
 *
 *   berlin("2030-05-01 10:00")   -> 2030-05-01T08:00:00.000Z  (CEST)
 *   berlin("2030-01-15")         -> 2030-01-14T23:00:00.000Z  (midnight, CET)
 *   berlinOffsetMinutes(date)    -> 60 | 120
 *   toBerlinDay(date)            -> "2030-05-01"
 */
const fmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Berlin",
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

const parts = (d: Date) => {
  const o: Record<string, number> = {};
  for (const p of fmt.formatToParts(d))
    if (p.type !== "literal") o[p.type] = parseInt(p.value, 10);
  return o;
};

/** Minutes Berlin is ahead of UTC at instant `d` (60 in winter, 120 in summer). */
export function berlinOffsetMinutes(d: Date): number {
  const p = parts(d);
  const asUtc = Date.UTC(
    p.year,
    p.month - 1,
    p.day,
    p.hour,
    p.minute,
    p.second
  );
  return Math.round((asUtc - Math.floor(d.getTime() / 1000) * 1000) / 60000);
}

/** "YYYY-MM-DD[ HH:MM[:SS]]" as Berlin wall time. */
export function berlin(wall: string): Date {
  const m =
    /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(
      wall.trim()
    );
  if (!m)
    throw new Error(
      `berlin(): cannot parse "${wall}" (expected "YYYY-MM-DD HH:MM")`
    );
  const [, y, mo, d, h = "0", mi = "0", s = "0"] = m;
  const guess = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s);
  let t = guess - berlinOffsetMinutes(new Date(guess)) * 60000;
  t = guess - berlinOffsetMinutes(new Date(t)) * 60000;
  return new Date(t);
}

/** Calendar day of `d` in Berlin, "YYYY-MM-DD". */
export function toBerlinDay(d: Date): string {
  const p = parts(d);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** "YYYY-MM-DD" + n days. */
export function addDays(day: string, n: number): string {
  const t =
    Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) +
    n * 86400000;
  return new Date(t).toISOString().slice(0, 10);
}
