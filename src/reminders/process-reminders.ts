import type { ReminderOccurrence } from "../persistence/reminder-occurrence-repository.js";
import { ReminderOccurrenceRepository } from "../persistence/reminder-occurrence-repository.js";
import { ReminderRepository } from "../persistence/reminder-repository.js";
import { newestEligibleOccurrence } from "./evaluate-schedule.js";

export type ProcessedReminder = {
  readonly occurrence: ReminderOccurrence;
  readonly replayed: boolean;
};

/**
 * Records at most one newest eligible occurrence per schedule in `(start, end]`.
 * The occurrence repository's unique wall-clock key makes retries authoritative
 * and idempotent, including repeated local times during a DST fallback.
 */
export const processReminderOccurrences = (
  reminders: ReminderRepository,
  occurrences: ReminderOccurrenceRepository,
  start: Date,
  end: Date,
): readonly ProcessedReminder[] => {
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()))
    throw new TypeError("start and end must be valid dates.");
  if (end <= start) throw new RangeError("end must be later than start.");

  const processed: ProcessedReminder[] = [];
  for (const schedule of reminders.list()) {
    const eligible = newestEligibleOccurrence(schedule, start, end);
    if (!eligible) continue;
    processed.push(
      occurrences.record(
        eligible.scheduleId,
        eligible.localDate,
        eligible.localTime,
      ),
    );
  }
  return processed;
};
