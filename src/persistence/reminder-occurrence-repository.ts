import { DatabaseSync } from "node:sqlite";

export type ReminderOccurrence = {
  readonly id: string;
  readonly scheduleId: string;
  readonly localDate: string;
  readonly localTime: string;
  readonly deliveredAt: string;
};

export type RecordOccurrenceResult = {
  readonly occurrence: ReminderOccurrence;
  readonly replayed: boolean;
};

type Row = {
  id: string;
  schedule_id: string;
  local_date: string;
  local_time: string;
  delivered_at: string;
};

const datePattern = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/;
const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

const validDate = (value: string): boolean => {
  if (!datePattern.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year!, month! - 1, day));
  return date.toISOString().slice(0, 10) === value;
};

const fromRow = (row: Row): ReminderOccurrence => ({
  id: row.id,
  scheduleId: row.schedule_id,
  localDate: row.local_date,
  localTime: row.local_time,
  deliveredAt: row.delivered_at,
});

/** Atomically records one invitation for a schedule's local wall-clock occurrence. */
export class ReminderOccurrenceRepository {
  readonly #db: DatabaseSync;

  constructor(
    path: string,
    private readonly clock = () => new Date(),
  ) {
    this.#db = new DatabaseSync(path);
    this.#db.exec(
      "PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS reminder_occurrences (id TEXT PRIMARY KEY, schedule_id TEXT NOT NULL REFERENCES reminder_schedules(id) ON DELETE CASCADE, local_date TEXT NOT NULL, local_time TEXT NOT NULL, delivered_at TEXT NOT NULL, UNIQUE(schedule_id, local_date, local_time)) STRICT;",
    );
  }

  close(): void {
    this.#db.close();
  }

  record(
    scheduleId: string,
    localDate: string,
    localTime: string,
  ): RecordOccurrenceResult {
    if (!scheduleId || scheduleId.includes("\0"))
      throw new TypeError(
        "scheduleId must be nonempty and cannot contain NUL.",
      );
    if (!validDate(localDate))
      throw new TypeError(
        "localDate must be a valid YYYY-MM-DD calendar date.",
      );
    if (!timePattern.test(localTime))
      throw new TypeError("localTime must be a 24-hour HH:MM time.");

    const id = `${scheduleId}:${localDate}:${localTime}`;
    const deliveredAt = this.clock().toISOString();
    const result = this.#db
      .prepare(
        "INSERT OR IGNORE INTO reminder_occurrences (id, schedule_id, local_date, local_time, delivered_at) VALUES (?, ?, ?, ?, ?)",
      )
      .run(id, scheduleId, localDate, localTime, deliveredAt);
    const row = this.#db
      .prepare("SELECT * FROM reminder_occurrences WHERE id = ?")
      .get(id) as Row | undefined;
    if (!row)
      throw new Error(
        "Reminder schedule does not exist or occurrence could not be recorded.",
      );
    return { occurrence: fromRow(row), replayed: result.changes === 0 };
  }

  get(id: string): ReminderOccurrence | null {
    const row = this.#db
      .prepare("SELECT * FROM reminder_occurrences WHERE id = ?")
      .get(id) as Row | undefined;
    return row ? fromRow(row) : null;
  }
}
