import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";

export class ConflictError extends Error {
  readonly code = "CONFLICT";
}

export const receiptSchema =
  "CREATE TABLE IF NOT EXISTS idempotency_receipts (owner TEXT NOT NULL, operation TEXT NOT NULL, idempotency_key TEXT NOT NULL, payload_hash TEXT NOT NULL, record_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(owner, operation, idempotency_key)) STRICT;";

export type IdempotentResult<T> = { record: T; replayed: boolean };

/** Commit the write and optional replay receipt in the same SQLite transaction. */
export function createWithReceipt<T extends { id: string; createdAt: string }>(
  db: DatabaseSync,
  operation: string,
  key: string | undefined,
  input: unknown,
  insert: () => T,
  get: (id: string) => T,
  owner = "local",
): IdempotentResult<T> {
  if (key !== undefined && (!key.trim() || key.length > 200))
    throw new ConflictError(
      "Provide a non-empty idempotency key up to 200 characters.",
    );
  db.exec("BEGIN IMMEDIATE");
  try {
    let result: IdempotentResult<T>;
    if (key === undefined) {
      result = { record: insert(), replayed: false };
    } else {
      const hash = createHash("sha256")
        .update(JSON.stringify(input))
        .digest("hex");
      const receipt = db
        .prepare(
          "SELECT payload_hash, record_id FROM idempotency_receipts WHERE owner=? AND operation=? AND idempotency_key=?",
        )
        .get(owner, operation, key);
      if (receipt) {
        if (receipt.payload_hash !== hash)
          throw new ConflictError(
            "This idempotency key was already used with different input. Use a new key.",
          );
        result = { record: get(String(receipt.record_id)), replayed: true };
      } else {
        const record = insert();
        db.prepare("INSERT INTO idempotency_receipts VALUES (?,?,?,?,?,?)").run(
          owner,
          operation,
          key,
          hash,
          record.id,
          record.createdAt,
        );
        result = { record, replayed: false };
      }
    }
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
