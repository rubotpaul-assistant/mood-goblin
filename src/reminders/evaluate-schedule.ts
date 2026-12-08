import type { ReminderSchedule } from "../domain/reminder.js";
import { isQuietLocalTime } from "./quiet-hours.js";

export type EligibleReminderOccurrence = {
  readonly scheduleId: string;
  readonly localDate: string;
  readonly localTime: string;
};

const weekday = new Map([
  ["Sun", 0],
  ["Mon", 1],
  ["Tue", 2],
  ["Wed", 3],
  ["Thu", 4],
  ["Fri", 5],
  ["Sat", 6],
]);

const localParts = (instant: Date, formatter: Intl.DateTimeFormat) => {
  const parts = formatter.formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value;
  const day = weekday.get(get("weekday") ?? "");
  if (day === undefined) throw new Error("Could not determine local weekday.");
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${get("hour")}:${get("minute")}`,
    day,
  };
};

const localFormatter = (timeZone: string) =>
  new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    weekday: "short",
  });

/**
 * Finds the newest scheduled wall-clock occurrence in `(start, end]`.
 * Iterating real instants backward naturally skips nonexistent DST times. The
 * first match is the newest occurrence, and returning one wall-clock key
 * collapses both instants in a repeated hour.
 */
export const newestEligibleOccurrence = (
  schedule: ReminderSchedule,
  start: Date,
  end: Date,
): EligibleReminderOccurrence | null => {
  if (!schedule.enabled || schedule.paused || end <= start) return null;
  const formatter = localFormatter(schedule.timezone);
  const actual = localParts(end, formatter);
  if (isQuietLocalTime(actual.time, schedule.quietHours)) return null;

  const firstMinute = Math.floor(start.getTime() / 60_000) + 1;
  const lastMinute = Math.floor(end.getTime() / 60_000);
  for (let minute = lastMinute; minute >= firstMinute; minute -= 1) {
    const local = localParts(new Date(minute * 60_000), formatter);
    if (
      local.time === schedule.localTime &&
      schedule.daysOfWeek.includes(local.day) &&
      !isQuietLocalTime(local.time, schedule.quietHours)
    ) {
      return {
        scheduleId: schedule.id,
        localDate: local.date,
        localTime: local.time,
      };
    }
  }
  return null;
};
