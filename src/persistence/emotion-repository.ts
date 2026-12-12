import { createHash, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import {
  canonicalEmotionName,
  Emotion,
  parseCreateEmotion,
  parseUpdateEmotion,
} from "../domain/emotion.js";

/** Raised when a write violates a repository uniqueness constraint. */
export class ConflictError extends Error {
  readonly code = "CONFLICT";
}
/** Raised when an emotion identifier does not exist. */
export class NotFoundError extends Error {
  readonly code = "NOT_FOUND";
}
type EmotionRow = {
  id: string;
  name: string;
  description: string | null;
  color: string | null;
  icon: string | null;
  aliases_json: string;
  active: number;
  created_at: string;
  updated_at: string;
};
type IdempotencyRow = { payload_hash: string; record_id: string };
export type IdempotentResult<T> = { record: T; replayed: boolean };
const fromRow = (row: EmotionRow): Emotion => ({
  id: row.id,
  name: row.name,
  description: row.description,
  color: row.color,
  icon: row.icon,
  aliases: JSON.parse(row.aliases_json) as string[],
  active: row.active === 1,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

/**
 * Persists emotions in a SQLite database at `path`.
 *
 * Call {@link close} when the repository is no longer needed. Archived records
 * are excluded from {@link list} unless explicitly requested, but their names
 * remain reserved. Writes may throw {@link ConflictError}; identifier lookups
 * and mutations may throw {@link NotFoundError}.
 */
export class EmotionRepository {
  readonly #db: DatabaseSync;
  constructor(
    path: string,
    private readonly clock = () => new Date(),
    private readonly ids = () => randomUUID(),
  ) {
    this.#db = new DatabaseSync(path);
    this.#db.exec("PRAGMA busy_timeout=5000");
    this.#db.exec(
      "PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS emotions (id TEXT PRIMARY KEY, name TEXT NOT NULL, canonical_name TEXT NOT NULL UNIQUE, description TEXT, color TEXT, icon TEXT, aliases_json TEXT NOT NULL, active INTEGER NOT NULL CHECK(active IN (0,1)), created_at TEXT NOT NULL, updated_at TEXT NOT NULL) STRICT; CREATE TABLE IF NOT EXISTS idempotency_receipts (owner TEXT NOT NULL, operation TEXT NOT NULL, idempotency_key TEXT NOT NULL, payload_hash TEXT NOT NULL, record_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(owner, operation, idempotency_key)) STRICT;",
    );
  }
  /** Closes the underlying SQLite connection. */
  close(): void {
    this.#db.close();
  }
  /** Validates and persists a new active emotion. */
  create(value: unknown): Emotion {
    const input = parseCreateEmotion(value);
    const now = this.clock().toISOString();
    const emotion: Emotion = {
      id: this.ids(),
      ...input,
      active: true,
      createdAt: now,
      updatedAt: now,
    };
    try {
      this.#db
        .prepare("INSERT INTO emotions VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?)")
        .run(
          emotion.id,
          emotion.name,
          canonicalEmotionName(emotion.name),
          emotion.description,
          emotion.color,
          emotion.icon,
          JSON.stringify(emotion.aliases),
          now,
          now,
        );
    } catch (error) {
      this.#translate(error);
    }
    return emotion;
  }
  /** Atomically creates once for a caller-scoped key and replays current state. */
  createIdempotent(
    value: unknown,
    idempotencyKey: string,
    owner = "local",
  ): IdempotentResult<Emotion> {
    if (!idempotencyKey.trim() || idempotencyKey.length > 200) {
      throw new ConflictError(
        "Provide a non-empty idempotency key up to 200 characters.",
      );
    }
    const input = parseCreateEmotion(value);
    const payloadHash = createHash("sha256")
      .update(JSON.stringify(input))
      .digest("hex");
    this.#db.exec("BEGIN IMMEDIATE");
    try {
      const existing = this.#db
        .prepare(
          "SELECT payload_hash, record_id FROM idempotency_receipts WHERE owner=? AND operation='emotion.create' AND idempotency_key=?",
        )
        .get(owner, idempotencyKey) as IdempotencyRow | undefined;
      if (existing) {
        if (existing.payload_hash !== payloadHash) {
          throw new ConflictError(
            "This idempotency key was already used with different input. Use a new key.",
          );
        }
        const record = this.get(existing.record_id);
        this.#db.exec("COMMIT");
        return { record, replayed: true };
      }
      const record = this.create(input);
      this.#db
        .prepare(
          "INSERT INTO idempotency_receipts VALUES (?, 'emotion.create', ?, ?, ?, ?)",
        )
        .run(
          owner,
          idempotencyKey,
          payloadHash,
          record.id,
          this.clock().toISOString(),
        );
      this.#db.exec("COMMIT");
      return { record, replayed: false };
    } catch (error) {
      this.#db.exec("ROLLBACK");
      throw error;
    }
  }
  /** Returns an emotion by identifier, including archived emotions. */
  get(id: string): Emotion {
    const row = this.#db
      .prepare("SELECT * FROM emotions WHERE id=?")
      .get(id) as EmotionRow | undefined;
    if (!row) throw new NotFoundError("Emotion not found.");
    return fromRow(row);
  }
  /** Lists emotions deterministically, excluding archived records by default. */
  list(includeArchived = false): readonly Emotion[] {
    const rows = this.#db
      .prepare(
        `SELECT * FROM emotions ${includeArchived ? "" : "WHERE active=1"} ORDER BY canonical_name, id`,
      )
      .all() as unknown as EmotionRow[];
    return rows.map(fromRow);
  }
  /** Validates and applies a partial update to an existing emotion. */
  update(id: string, value: unknown): Emotion {
    const current = this.get(id);
    const patch = parseUpdateEmotion(value);
    const updated = {
      ...current,
      ...patch,
      updatedAt: this.clock().toISOString(),
    };
    try {
      this.#db
        .prepare(
          "UPDATE emotions SET name=?, canonical_name=?, description=?, color=?, icon=?, aliases_json=?, active=?, updated_at=? WHERE id=?",
        )
        .run(
          updated.name,
          canonicalEmotionName(updated.name),
          updated.description,
          updated.color,
          updated.icon,
          JSON.stringify(updated.aliases),
          updated.active ? 1 : 0,
          updated.updatedAt,
          id,
        );
    } catch (error) {
      this.#translate(error);
    }
    return updated;
  }
  /** Soft-deletes an emotion while retaining its name reservation. */
  archive(id: string): Emotion {
    return this.update(id, { active: false });
  }
  #translate(error: unknown): never {
    if (error instanceof Error && error.message.includes("UNIQUE"))
      throw new ConflictError("An emotion with this name already exists.");
    throw error;
  }
}
