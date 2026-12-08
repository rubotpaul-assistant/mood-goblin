import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { parseCreateReminder, ReminderSchedule } from "../domain/reminder.js";

type Row = {
  id: string;
  name: string;
  days_json: string;
  local_time: string;
  timezone: string;
  enabled: number;
  paused: number;
  quiet_start: string | null;
  quiet_end: string | null;
  created_at: string;
  updated_at: string;
};
const fromRow = (row: Row): ReminderSchedule => ({
  id: row.id,
  name: row.name,
  daysOfWeek: JSON.parse(row.days_json) as number[],
  localTime: row.local_time,
  timezone: row.timezone,
  enabled: row.enabled === 1,
  paused: row.paused === 1,
  quietHours:
    row.quiet_start === null || row.quiet_end === null
      ? null
      : { start: row.quiet_start, end: row.quiet_end },
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

/** Persists reminder schedules. Delivery is intentionally handled by a separate worker. */
export class ReminderRepository {
  readonly #db: DatabaseSync;
  constructor(
    path: string,
    private readonly clock = () => new Date(),
    private readonly ids = () => randomUUID(),
  ) {
    this.#db = new DatabaseSync(path);
    this.#db.exec(
      "CREATE TABLE IF NOT EXISTS reminder_schedules (id TEXT PRIMARY KEY, name TEXT NOT NULL, days_json TEXT NOT NULL, local_time TEXT NOT NULL, timezone TEXT NOT NULL, enabled INTEGER NOT NULL CHECK(enabled IN (0,1)), paused INTEGER NOT NULL CHECK(paused IN (0,1)), quiet_start TEXT, quiet_end TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL) STRICT;",
    );
  }
  close(): void {
    this.#db.close();
  }
  create(value: unknown): ReminderSchedule {
    const input = parseCreateReminder(value);
    const now = this.clock().toISOString();
    const schedule: ReminderSchedule = {
      id: this.ids(),
      ...input,
      enabled: input.enabled ?? false,
      paused: input.paused ?? false,
      createdAt: now,
      updatedAt: now,
    };
    this.#db
      .prepare("INSERT INTO reminder_schedules VALUES (?,?,?,?,?,?,?,?,?,?,?)")
      .run(
        schedule.id,
        schedule.name,
        JSON.stringify(schedule.daysOfWeek),
        schedule.localTime,
        schedule.timezone,
        schedule.enabled ? 1 : 0,
        schedule.paused ? 1 : 0,
        schedule.quietHours?.start ?? null,
        schedule.quietHours?.end ?? null,
        now,
        now,
      );
    return schedule;
  }
  list(): readonly ReminderSchedule[] {
    return (
      this.#db
        .prepare("SELECT * FROM reminder_schedules ORDER BY created_at, id")
        .all() as unknown as Row[]
    ).map(fromRow);
  }
}
