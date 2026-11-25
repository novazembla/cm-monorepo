/**
 * Pure helpers for the date rows of the event form. All of them work on copies and in wall-clock time of the
 * browser's time zone, so a row keeps its times across a clock change. Nothing here changes its arguments.
 */

export const isValidDate = (d: unknown): d is Date =>
  Object.prototype.toString.call(d) === "[object Date]" &&
  !Number.isNaN((d as Date).getTime());

/** Midnight (local) of the day of `d`. */
export const startOfDay = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate());

/**
 * `value` moved by the number of calendar days between the days of `from` and `to`; the wall-clock time stays.
 * Begin and end of a row move by the same difference, so an overnight row keeps its end on the following day.
 */
export const moveByDayDifference = (value: Date, from: Date, to: Date) => {
  const days = Math.round(
    (Date.UTC(to.getFullYear(), to.getMonth(), to.getDate()) -
      Date.UTC(from.getFullYear(), from.getMonth(), from.getDate())) /
      86_400_000
  );
  return new Date(
    value.getFullYear(),
    value.getMonth(),
    value.getDate() + days,
    value.getHours(),
    value.getMinutes(),
    value.getSeconds()
  );
};

/** `value` on the next calendar day with the same wall-clock time (not +24 hours). */
export const nextDay = (value: Date) =>
  new Date(
    value.getFullYear(),
    value.getMonth(),
    value.getDate() + 1,
    value.getHours(),
    value.getMinutes(),
    value.getSeconds()
  );

/** The day of `day` (today when it is not a valid date) at the time "HH:MM". */
export const atTime = (day: unknown, time: string) => {
  const [hours, minutes] = time.split(":").map((n) => parseInt(n, 10));
  const base = isValidDate(day) ? day : new Date();
  return new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate(),
    hours,
    minutes,
    0
  );
};

/** A new row: today, 10:00 to 18:00. */
export const newDateRow = (now: Date = new Date()) => ({
  date: startOfDay(now),
  begin: atTime(now, "10:00"),
  end: atTime(now, "18:00"),
});

/** The row for the day after `row`: the same wall-clock times; a missing or invalid value gets the new-row default. */
export const cloneDateRowToNextDay = (row: {
  date?: unknown;
  begin?: unknown;
  end?: unknown;
}) => {
  const defaults = newDateRow();
  return {
    date: isValidDate(row.date) ? nextDay(row.date) : defaults.date,
    begin: isValidDate(row.begin) ? nextDay(row.begin) : defaults.begin,
    end: isValidDate(row.end) ? nextDay(row.end) : defaults.end,
  };
};
