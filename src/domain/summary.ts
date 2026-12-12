import { CheckIn, normalizeIsoDateTime } from "./check-in.js";
import { ValidationError } from "./emotion.js";

export interface MoodRangeSummary {
  readonly start: string;
  readonly end: string;
  readonly timezone: string;
  readonly checkInCount: number;
  readonly emotionCounts: Readonly<Record<string, number>>;
  readonly recordedIntensityCount: number;
  readonly meanIntensity: number | null;
  readonly coOccurrenceCounts: Readonly<Record<string, number>>;
  readonly observedLocalDates: readonly string[];
  readonly missingLocalDates: readonly string[];
}

const localDate = (date: Date, timezone: string): string => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const value = Object.fromEntries(
    parts.map((part) => [part.type, part.value]),
  );
  return `${value.year}-${value.month}-${value.day}`;
};

/** Produces a deterministic, non-interpretive summary for a half-open range. */
export function summarizeRange(
  checkIns: readonly CheckIn[],
  start: string,
  end: string,
  timezone: string,
): MoodRangeSummary {
  try {
    if (/^[+-]/.test(timezone)) throw new RangeError("Fixed offset");
    new Intl.DateTimeFormat("en", { timeZone: timezone });
  } catch {
    throw new ValidationError(
      "timezone must be a valid IANA timezone.",
      "timezone",
    );
  }
  const normalizedStart = normalizeIsoDateTime(start, "start");
  const normalizedEnd = normalizeIsoDateTime(end, "end");
  const startDate = new Date(normalizedStart);
  const endDate = new Date(normalizedEnd);
  if (startDate >= endDate)
    throw new ValidationError(
      "start and end must define a nonempty range.",
      "start",
    );
  const emotionCounts: Record<string, number> = {};
  const coOccurrenceCounts: Record<string, number> = {};
  const observed = new Set<string>();
  let intensityTotal = 0;
  let recordedIntensityCount = 0;
  const rangedCheckIns = checkIns.filter((checkIn) => {
    const occurredAt = new Date(checkIn.occurredAt);
    return occurredAt >= startDate && occurredAt < endDate;
  });
  for (const checkIn of rangedCheckIns) {
    observed.add(localDate(new Date(checkIn.occurredAt), timezone));
    const ids = [...checkIn.selections.map((item) => item.emotionId)].sort();
    for (const selection of checkIn.selections) {
      emotionCounts[selection.emotionId] =
        (emotionCounts[selection.emotionId] ?? 0) + 1;
      if (selection.intensity !== null) {
        intensityTotal += selection.intensity;
        recordedIntensityCount += 1;
      }
    }
    for (let left = 0; left < ids.length; left += 1)
      for (let right = left + 1; right < ids.length; right += 1) {
        const key = `${ids[left]}|${ids[right]}`;
        coOccurrenceCounts[key] = (coOccurrenceCounts[key] ?? 0) + 1;
      }
  }
  const dates: string[] = [];
  const lastLocalDay = new Date(
    `${localDate(new Date(endDate.valueOf() - 1), timezone)}T00:00:00Z`,
  );
  for (
    const cursor = new Date(`${localDate(startDate, timezone)}T00:00:00Z`);
    cursor <= lastLocalDay;
    cursor.setUTCDate(cursor.getUTCDate() + 1)
  )
    dates.push(cursor.toISOString().slice(0, 10));
  const observedLocalDates = [...observed].sort();
  return {
    start,
    end,
    timezone,
    checkInCount: rangedCheckIns.length,
    emotionCounts,
    recordedIntensityCount,
    meanIntensity:
      recordedIntensityCount === 0
        ? null
        : intensityTotal / recordedIntensityCount,
    coOccurrenceCounts,
    observedLocalDates,
    missingLocalDates: dates.filter((date) => !observed.has(date)),
  };
}
