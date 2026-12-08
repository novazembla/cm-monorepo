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

/** Minutes after midnight of the wall-clock time of `d`. */
const minutesOfDay = (d: Date) => d.getHours() * 60 + d.getMinutes();

/**
 * The night ends at 06:00: an End time before the Begin time and before this is the next night's, an End time
 * before the Begin time and at or after this is before the begin.
 */
const NIGHT_ENDS_AT_MINUTES = 6 * 60;

/** The End time (HH:MM) is earlier than the Begin time and too late in the day to be the next night's. */
export const endIsBeforeBegin = (begin: Date, end: Date) => {
  const endMinutes = minutesOfDay(end);
  return (
    endMinutes < minutesOfDay(begin) && endMinutes >= NIGHT_ENDS_AT_MINUTES
  );
};

/** The End time (HH:MM) is earlier than the Begin time and still in the night: the end is on the next day. */
export const endIsInNextNight = (begin: Date, end: Date) => {
  const endMinutes = minutesOfDay(end);
  return endMinutes < minutesOfDay(begin) && endMinutes < NIGHT_ENDS_AT_MINUTES;
};

/**
 * The end of a row on the day its time belongs to: the row's day, or the next day when the End time is earlier
 * than the Begin time and still in the night. Only the wall-clock time of `end` is used, never its day.
 */
export const endOnItsDay = (day: Date, begin: Date, end: Date) => {
  const base = startOfDay(day);
  return new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate() + (endIsInNextNight(begin, end) ? 1 : 0),
    end.getHours(),
    end.getMinutes(),
    0
  );
};

/** `row` with its end on the day its End time belongs to; a row without usable begin or end stays as it is. */
export const withEndOnItsDay = <
  T extends { date?: unknown; begin?: unknown; end?: unknown },
>(
  row: T
): T => {
  if (!isValidDate(row.begin) || !isValidDate(row.end)) return row;
  return {
    ...row,
    end: endOnItsDay(
      isValidDate(row.date) ? row.date : row.begin,
      row.begin,
      row.end
    ),
  };
};

/** The rows of the form as they are sent: every end on the day its End time belongs to. */
export const withEndsOnTheirDays = (rows: unknown) =>
  Array.isArray(rows) ? rows.map(withEndOnItsDay) : rows;

/** The date as dd.MM.yyyy (German) or dd/MM/yyyy, the order of the row's date field with a four-digit year. */
export const formatDayForNote = (d: Date, language: string) => {
  const pad = (n: number) => String(n).padStart(2, "0");
  return [
    pad(d.getDate()),
    pad(d.getMonth() + 1),
    String(d.getFullYear()),
  ].join(language.startsWith("de") ? "." : "/");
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
