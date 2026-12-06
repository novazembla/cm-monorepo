import {
  Box,
  DatePicker,
  Portal,
  parseDate,
  useDatePickerContext,
} from "@chakra-ui/react";
import type { ComponentProps, RefObject } from "react";
import { useTranslation } from "react-i18next";

const pad = (n: number) => String(n).padStart(2, "0");

const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

// the form keeps a Date at local midnight, the picker works with calendar days
type CalendarDay = NonNullable<
  ReturnType<NonNullable<ComponentProps<typeof DatePicker.Root>["parse"]>>
>;

const calendarDay = (year: number, month: number, day: number) =>
  parseDate(`${year}-${pad(month)}-${pad(day)}`) as CalendarDay;

const toCalendarDate = (d: Date) =>
  calendarDay(d.getFullYear(), d.getMonth() + 1, d.getDate());

const fromCalendarDate = (c: CalendarDay) => c.toDate(browserTimeZone());

// German writes dd.MM.yy, English dd/MM/yy; the locale also names months, weekdays and day buttons
const localeOf = (language: string) =>
  language === "de"
    ? { locale: "de-DE", separator: "." }
    : { locale: "en-GB", separator: "/" };

const formatDate = (d: CalendarDay, separator: string) =>
  [pad(d.day), pad(d.month), pad(d.year % 100)].join(separator);

// two-digit years are 20yy; "/" and "." are read in both languages
const parseText = (text: string) => {
  const m = /^\s*(\d{1,2})[/.](\d{1,2})[/.](\d{2}|\d{4})\s*$/.exec(text);
  if (!m) return undefined;
  const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  try {
    return calendarDay(year, Number(m[2]), Number(m[1]));
  } catch {
    return undefined;
  }
};

// a calendar sheet with binder rings and a grid of days
const CalendarIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    <rect x="1" y="2.8" width="18" height="16.4" rx="1.6" strokeWidth="1.6" />
    <path d="M5 0.8v3.4M10 0.8v3.4M15 0.8v3.4" strokeWidth="1.5" />
    <path
      d="M3.4 9h2.6M8.7 9h2.6M14 9h2.6M3.4 12h2.6M8.7 12h2.6M14 12h2.6M3.4 15h2.6M8.7 15h2.6M14 15h2.6"
      strokeWidth="1.5"
    />
  </svg>
);

const cellBorder = "1px solid {colors.gray.300}";

// month and year, previous and next buttons
const MonthHeader = ({ locale }: { locale: string }) => {
  const picker = useDatePickerContext();
  const start = picker.visibleRange.start;
  const month = new Date(start.year, start.month - 1, 1).toLocaleString(
    locale,
    { month: "long", year: "numeric" }
  );
  return (
    <DatePicker.ViewControl
      display="grid"
      gridTemplateColumns="1fr 1fr"
      gridTemplateAreas={'"prev next" "month month"'}
      gridTemplateRows="22px auto"
      mb="7px"
    >
      <DatePicker.PrevTrigger
        gridArea="prev"
        justifySelf="start"
        color="#000"
        boxSize="22px"
        minW="0"
        css={{ "& svg": { width: "22px", height: "22px" } }}
      />
      <DatePicker.NextTrigger
        gridArea="next"
        justifySelf="end"
        color="#000"
        boxSize="22px"
        minW="0"
        css={{ "& svg": { width: "22px", height: "22px" } }}
      />
      <Box
        gridArea="month"
        textAlign="center"
        fontSize="md"
        fontWeight="bold"
        lineHeight="16px"
        mt="-10px"
      >
        {month}
      </Box>
    </DatePicker.ViewControl>
  );
};

// the stock day table writes the weekday as one letter, the admin shows the short name
const DayTable = ({ locale }: { locale: string }) => {
  const picker = useDatePickerContext();
  const visibleMonth = picker.visibleRange.start.month;
  return (
    <DatePicker.Table borderCollapse="collapse" w="auto" mx="auto">
      <DatePicker.TableHead>
        <DatePicker.TableRow>
          {picker.weekDays.map((weekDay, index) => (
            <DatePicker.TableHeader
              // biome-ignore lint/suspicious/noArrayIndexKey: the seven weekday columns are fixed and never reordered
              key={index}
              w="40px"
              h="39px"
              p="0"
              pt="6px"
              verticalAlign="top"
              fontSize="sm"
              fontWeight="normal"
              textTransform="none"
              letterSpacing="normal"
              color="#000"
              textAlign="center"
            >
              {weekDay.value
                .toDate(browserTimeZone())
                .toLocaleString(locale, { weekday: "short" })}
            </DatePicker.TableHeader>
          ))}
        </DatePicker.TableRow>
      </DatePicker.TableHead>
      <DatePicker.TableBody>
        {picker.weeks.map((week, weekIndex) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the rows and cells are grid positions that keep their elements (and the focus) when the month changes
          <DatePicker.TableRow key={weekIndex}>
            {week.map((day, dayIndex) => (
              <DatePicker.TableCell
                // biome-ignore lint/suspicious/noArrayIndexKey: grid position, see the row
                key={dayIndex}
                value={day}
                p="0"
                w="40px"
                h="39px"
                border={day.month === visibleMonth ? cellBorder : "none"}
              >
                <DatePicker.TableCellTrigger
                  w="100%"
                  h="100%"
                  minW="0"
                  p="0"
                  borderRadius="0"
                  fontSize="sm"
                  fontWeight="normal"
                  color="#000"
                  bg="transparent"
                  _hover={{ bg: "gray.300" }}
                  _selected={{ bg: "wine.400", color: "#fff" }}
                  css={{
                    "&[data-outside-range]": { visibility: "hidden" },
                    // the calendar does not mark today
                    "&[data-today]": {
                      textDecoration: "none",
                      fontWeight: "normal",
                    },
                    "&[data-today]:not([data-selected])": { color: "#000" },
                  }}
                >
                  {pad(day.day)}
                </DatePicker.TableCellTrigger>
              </DatePicker.TableCell>
            ))}
          </DatePicker.TableRow>
        ))}
      </DatePicker.TableBody>
    </DatePicker.Table>
  );
};

const isInsideCalendar = (target: EventTarget | null) =>
  target instanceof Element &&
  !!target.closest('[data-scope="date-picker"][data-part="content"]');

// the day the keyboard starts on: the selected day of the open calendar
const focusCalendarDay = () => {
  const calendar = document.querySelector(
    '[data-scope="date-picker"][data-part="content"][data-state="open"]'
  );
  const day =
    calendar?.querySelector<HTMLElement>(
      '[data-part="table-cell-trigger"][data-selected]'
    ) ??
    calendar?.querySelector<HTMLElement>(
      '[data-part="table-cell-trigger"][data-today]'
    ) ??
    calendar?.querySelector<HTMLElement>(
      '[data-part="table-cell-trigger"][data-selectable]:not([data-outside-range])'
    );
  day?.focus();
};

// The text field. The calendar opens when it gets the focus (Tab or click), ArrowDown moves
// into the day grid, where the calendar's own keys work, and Escape closes it.
const DateInput = ({
  label,
  placeholder,
  current,
  commit,
  separator,
  inRange,
}: {
  label: string;
  placeholder?: string;
  current: CalendarDay | undefined;
  commit: (date: CalendarDay) => void;
  separator: string;
  inRange: (date: CalendarDay) => boolean;
}) => {
  const picker = useDatePickerContext();
  // a date outside the allowed days is handled like text that is not a date
  const readable = (text: string) => {
    const typed = parseText(text);
    return typed && inRange(typed) ? typed : undefined;
  };
  const showCurrent = (input: HTMLInputElement) => {
    input.value = current ? formatDate(current, separator) : "";
  };

  return (
    <DatePicker.Input
      aria-label={label}
      placeholder={placeholder ?? label}
      // text that is not a date is never turned into one on blur
      fixOnBlur={false}
      h="40px"
      minH="40px"
      borderRadius="0"
      borderColor="gray.400"
      pl="40px"
      pr="5px"
      fontSize="md"
      _focusVisible={{
        outline: "none",
        boxShadow: "none",
        borderColor: "gray.400",
      }}
      onFocus={(event) => {
        // focus that returns from the calendar after a pick or Escape does not open it again.
        // A click on the field opens the calendar and leaves the focus in the field; opening it
        // any other way moves the focus into the day grid.
        if (!isInsideCalendar(event.relatedTarget)) event.currentTarget.click();
      }}
      onKeyDownCapture={(event) => {
        const input = event.currentTarget;
        if (event.key === "Enter" && !readable(input.value)) {
          // Enter on text that is not a date keeps the previous date
          event.preventDefault();
          showCurrent(input);
        } else if (event.key === "Escape") {
          picker.setOpen(false);
        } else if (event.key === "ArrowDown") {
          event.preventDefault();
          // the focus goes to the selected day, where the calendar's own keys work
          picker.setOpen(true);
          requestAnimationFrame(() => requestAnimationFrame(focusCalendarDay));
        }
      }}
      onBlur={(event) => {
        const input = event.currentTarget;
        const typed = readable(input.value);
        if (!typed) {
          showCurrent(input);
          return;
        }
        if (!current || typed.compare(current) !== 0) commit(typed);
        input.value = formatDate(typed, separator);
      }}
    />
  );
};

// A date field that opens a calendar on click. The form keeps a Date at local midnight.
// With min and max (Dates, only the day counts) days outside are not selectable and a typed
// date outside is refused like text that is not a date.
export const SingleDatePicker = ({
  value,
  onChange,
  label,
  placeholder,
  id,
  min,
  max,
  portalContainer,
}: {
  value: Date | undefined;
  onChange: (date: Date) => void;
  label: string;
  placeholder?: string;
  id?: string;
  min?: Date;
  max?: Date;
  // where the calendar is drawn; inside a dialog it has to be in the dialog, which makes the rest of the page inert
  portalContainer?: RefObject<HTMLElement | null>;
}) => {
  const { t, i18n } = useTranslation();
  const { locale, separator } = localeOf(i18n.language);
  const current = value ? toCalendarDate(value) : undefined;
  const minDay = min ? toCalendarDate(min) : undefined;
  const maxDay = max ? toCalendarDate(max) : undefined;
  const inRange = (date: CalendarDay) =>
    (!minDay || date.compare(minDay) >= 0) &&
    (!maxDay || date.compare(maxDay) <= 0);

  return (
    <DatePicker.Root
      value={current ? [current] : []}
      onValueChange={(details) => {
        const picked = details.value[0];
        if (picked) onChange(fromCalendarDate(picked));
      }}
      locale={locale}
      min={minDay}
      max={maxDay}
      translations={{
        content: t("forms.datepicker.calendar", "calendar"),
        dayCell: (day) =>
          day.selected
            ? t("forms.datepicker.selectedDay", "Selected date. {{date}}", {
                date: day.valueText,
              })
            : t("forms.datepicker.chooseDay", "Choose {{date}}", {
                date: day.valueText,
              }),
        prevTrigger: () =>
          t("forms.datepicker.previousMonth", "Switch to previous month"),
        nextTrigger: () =>
          t("forms.datepicker.nextMonth", "Switch to next month"),
      }}
      startOfWeek={1}
      timeZone={browserTimeZone()}
      format={(date) => formatDate(date, separator)}
      // text that is not a date keeps the previous date, and none when there was none
      parse={(text) => parseText(text) ?? current}
      ids={id ? { input: () => id } : undefined}
      openOnClick
      closeOnSelect
      selectionMode="single"
      width="100%"
      positioning={{
        placement: "bottom-start",
        gutter: 8,
        flip: false,
        offset: { crossAxis: -6 },
      }}
    >
      <DatePicker.Control position="relative">
        <Box
          position="absolute"
          left="9px"
          top="0"
          bottom="0"
          display="flex"
          alignItems="center"
          color="gray.500"
          pointerEvents="none"
          zIndex="1"
        >
          <CalendarIcon />
        </Box>
        <DateInput
          label={label}
          placeholder={placeholder}
          current={current}
          commit={(date) => onChange(fromCalendarDate(date))}
          separator={separator}
          inRange={inRange}
        />
      </DatePicker.Control>
      <Portal container={portalContainer}>
        <DatePicker.Positioner zIndex="1001 !important">
          <DatePicker.Content
            pt="8px"
            pb="12px"
            px="16px"
            bg="#fff"
            borderRadius="lg"
            boxShadow="lg"
            borderWidth="0"
            w="auto"
          >
            <DatePicker.View view="day">
              <MonthHeader locale={locale} />
              <DayTable locale={locale} />
            </DatePicker.View>
          </DatePicker.Content>
        </DatePicker.Positioner>
      </Portal>
    </DatePicker.Root>
  );
};
