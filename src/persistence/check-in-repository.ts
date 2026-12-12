import { createWithReceipt, receiptSchema } from "./create-receipt.js";
import { ValidationError } from "../domain/emotion.js";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
  CheckIn,
  CheckInSelection,
  normalizeIsoDateTime,
  parseCheckIn,
} from "../domain/check-in.js";
import { NotFoundError } from "./emotion-repository.js";

type CheckInRow = {
  id: string;
  occurred_at: string;
  source: "spontaneous" | "reminder";
  reminder_occurrence_id: string | null;
  note: string | null;
  context_tags_json: string;
  created_at: string;
  updated_at: string;
};
type SelectionRow = {
  emotion_id: string;
  emotion_name: string;
  intensity: number | null;
};
export type CheckInListFilter = {
  start?: string;
  end?: string;
  emotionIds?: string[];
  source?: "spontaneous" | "reminder";
  contextTags?: string[];
};

/** Persists check-ins and their emotion snapshots atomically in SQLite. */
export class CheckInRepository {
  readonly #db: DatabaseSync;
  constructor(
    path: string,
    private readonly clock = () => new Date(),
    private readonly ids = () => randomUUID(),
  ) {
    this.#db = new DatabaseSync(path);
    this.#db.exec("PRAGMA busy_timeout=5000;" + receiptSchema);
    this.#db.exec(
      "PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS check_ins (id TEXT PRIMARY KEY, occurred_at TEXT NOT NULL, source TEXT NOT NULL CHECK(source IN ('spontaneous','reminder')), reminder_occurrence_id TEXT, note TEXT, context_tags_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL) STRICT; CREATE TABLE IF NOT EXISTS check_in_selections (check_in_id TEXT NOT NULL REFERENCES check_ins(id) ON DELETE CASCADE, emotion_id TEXT NOT NULL REFERENCES emotions(id), emotion_name TEXT NOT NULL, intensity INTEGER CHECK(intensity BETWEEN 0 AND 4), PRIMARY KEY(check_in_id, emotion_id)) STRICT;",
    );
  }
  /** Closes the underlying SQLite connection. */
  close(): void {
    this.#db.close();
  }
  /**
   * Validates and atomically persists a check-in and immutable emotion-name
   * snapshots. The emotion schema must already exist in the same database.
   * Throws `ValidationError`, `NotFoundError`, or an archived-emotion error.
   */
  create(value: unknown, key?: string): CheckIn {
    const input = parseCheckIn(value);
    return createWithReceipt(
      this.#db,
      "check_in.create",
      key,
      input,
      () => {
        const id = this.ids();
        const now = this.clock().toISOString();
        const selections = input.selections.map((selection) => {
          const emotion = this.#db
            .prepare("SELECT name, active FROM emotions WHERE id=?")
            .get(selection.emotionId) as
            { name: string; active: number } | undefined;
          if (!emotion) throw new NotFoundError("Emotion not found.");
          if (emotion.active !== 1)
            throw new ValidationError(
              "Archived emotions cannot be selected.",
              "selections",
            );
          return { ...selection, emotionName: emotion.name };
        });
        this.#db
          .prepare("INSERT INTO check_ins VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
          .run(
            id,
            input.occurredAt,
            input.source,
            input.reminderOccurrenceId,
            input.note,
            JSON.stringify(input.contextTags),
            now,
            now,
          );
        const statement = this.#db.prepare(
          "INSERT INTO check_in_selections VALUES (?, ?, ?, ?)",
        );
        selections.forEach((selection) =>
          statement.run(
            id,
            selection.emotionId,
            selection.emotionName,
            selection.intensity,
          ),
        );
        return this.get(id);
      },
      (id) => this.get(id),
    ).record;
  }
  /** Atomically replaces the editable fields and selections of a check-in. */
  update(id: string, value: unknown): CheckIn {
    const input = parseCheckIn(value);
    const now = this.clock().toISOString();
    this.#db.exec("BEGIN IMMEDIATE");
    try {
      const existing = this.get(id);
      const selections = input.selections.map((selection) => {
        const emotion = this.#db
          .prepare("SELECT name, active FROM emotions WHERE id=?")
          .get(selection.emotionId) as
          { name: string; active: number } | undefined;
        if (!emotion) throw new NotFoundError("Emotion not found.");
        const previous = existing.selections.find(
          (item) => item.emotionId === selection.emotionId,
        );
        if (emotion.active !== 1 && previous === undefined)
          throw new ValidationError(
            "Archived emotions cannot be newly selected.",
            "selections",
          );
        return {
          ...selection,
          emotionName: previous?.emotionName ?? emotion.name,
        };
      });
      this.#db
        .prepare(
          "UPDATE check_ins SET occurred_at=?, source=?, reminder_occurrence_id=?, note=?, context_tags_json=?, updated_at=? WHERE id=?",
        )
        .run(
          input.occurredAt,
          input.source,
          input.reminderOccurrenceId,
          input.note,
          JSON.stringify(input.contextTags),
          now,
          id,
        );
      this.#db
        .prepare("DELETE FROM check_in_selections WHERE check_in_id=?")
        .run(id);
      const statement = this.#db.prepare(
        "INSERT INTO check_in_selections VALUES (?, ?, ?, ?)",
      );
      selections.forEach((selection) =>
        statement.run(
          id,
          selection.emotionId,
          selection.emotionName,
          selection.intensity,
        ),
      );
      this.#db.exec("COMMIT");
    } catch (error) {
      this.#db.exec("ROLLBACK");
      throw error;
    }
    return this.get(id);
  }
  /** Returns a persisted check-in or throws `NotFoundError`. */
  get(id: string): CheckIn {
    const row = this.#db
      .prepare("SELECT * FROM check_ins WHERE id=?")
      .get(id) as CheckInRow | undefined;
    if (!row) throw new NotFoundError("Check-in not found.");
    const selections = this.#db
      .prepare(
        "SELECT emotion_id, emotion_name, intensity FROM check_in_selections WHERE check_in_id=? ORDER BY rowid",
      )
      .all(id) as unknown as SelectionRow[];
    return {
      id: row.id,
      occurredAt: row.occurred_at,
      source: row.source,
      reminderOccurrenceId: row.reminder_occurrence_id,
      note: row.note,
      contextTags: JSON.parse(row.context_tags_json) as string[],
      selections: selections.map((x): CheckInSelection => ({
        emotionId: x.emotion_id,
        emotionName: x.emotion_name,
        intensity: x.intensity,
      })),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }
  /** Lists check-ins newest-first, using inclusive start and exclusive end. */
  list(filter: CheckInListFilter = {}): CheckIn[] {
    const start = filter.start
      ? normalizeIsoDateTime(filter.start, "start")
      : undefined;
    const end = filter.end
      ? normalizeIsoDateTime(filter.end, "end")
      : undefined;
    if (start !== undefined && end !== undefined && start >= end)
      throw new ValidationError(
        "start and end must define a nonempty range.",
        "start",
      );
    const rows = this.#db
      .prepare(
        "SELECT id FROM check_ins WHERE (? IS NULL OR occurred_at >= ?) AND (? IS NULL OR occurred_at < ?) ORDER BY occurred_at DESC, id ASC",
      )
      .all(
        start ?? null,
        start ?? null,
        end ?? null,
        end ?? null,
      ) as unknown as { id: string }[];
    const emotionIds = new Set(filter.emotionIds ?? []);
    const contextTags = new Set(filter.contextTags ?? []);
    return rows
      .map(({ id }) => this.get(id))
      .filter((item) => {
        if (filter.source !== undefined && item.source !== filter.source)
          return false;
        if (
          emotionIds.size > 0 &&
          !item.selections.some(({ emotionId }) => emotionIds.has(emotionId))
        )
          return false;
        return (
          contextTags.size === 0 ||
          item.contextTags.some((tag) => contextTags.has(tag))
        );
      });
  }
  /** Deletes a check-in and its selections or throws `NotFoundError`. */
  delete(id: string): void {
    if (
      this.#db.prepare("DELETE FROM check_ins WHERE id=?").run(id).changes === 0
    )
      throw new NotFoundError("Check-in not found.");
  }
}
