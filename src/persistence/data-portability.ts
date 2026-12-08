import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

export type ExportFormat = "json" | "csv";

type TableName =
  | "emotions"
  | "check_ins"
  | "check_in_selections"
  | "reminder_schedules"
  | "reminder_occurrences"
  | "idempotency_receipts";

const tables: readonly TableName[] = [
  "emotions",
  "check_ins",
  "check_in_selections",
  "reminder_schedules",
  "reminder_occurrences",
];

const deletionTables = [
  "idempotency_receipts",
  ...[...tables].reverse(),
] as const;

const csvCell = (value: unknown): string => {
  const text = value === null || value === undefined ? "" : String(value);
  return /[",\r\n]/u.test(text) ? `"${text.replace(/"/gu, '""')}"` : text;
};

/** Exports and removes all user-owned Mood Goblin data from one SQLite file. */
export class DataPortabilityService {
  constructor(
    private readonly databasePath: string,
    private readonly artifactDirectory: string,
    private readonly clock = () => new Date(),
  ) {}

  export(format: ExportFormat): { format: ExportFormat; artifact: string } {
    if (format !== "json" && format !== "csv")
      throw new Error("format must be json or csv.");
    const db = new DatabaseSync(this.databasePath, { readOnly: true });
    try {
      db.exec("BEGIN;");
      let records: Record<string, Record<string, unknown>[]>;
      try {
        records = Object.fromEntries(
          tables.map((table) => [table, this.readTable(db, table)]),
        );
        db.exec("COMMIT;");
      } catch (error) {
        db.exec("ROLLBACK;");
        throw error;
      }
      const stamp = this.clock().toISOString().replace(/:/gu, "-");
      mkdirSync(this.artifactDirectory, { recursive: true });
      const directory = mkdtempSync(
        join(this.artifactDirectory, `mood-export-${stamp}-`),
      );
      if (format === "json") {
        const artifact = join(directory, "mood-data.json");
        writeFileSync(
          artifact,
          `${JSON.stringify({ schemaVersion: 1, ...records }, null, 2)}\n`,
          { encoding: "utf8", mode: 0o600 },
        );
        return { format, artifact };
      }
      for (const table of tables) {
        const rows = records[table] as Record<string, unknown>[];
        const columns = rows[0] ? Object.keys(rows[0]) : [];
        const lines = [
          columns.map(csvCell).join(","),
          ...rows.map((row) =>
            columns.map((key) => csvCell(row[key])).join(","),
          ),
        ];
        writeFileSync(
          join(directory, `${table}.csv`),
          `${lines.join("\n")}\n`,
          {
            encoding: "utf8",
            mode: 0o600,
          },
        );
      }
      return { format, artifact: directory };
    } finally {
      db.close();
    }
  }

  deleteAll(confirmation: string): { deleted: true; deletedAt: string } {
    if (confirmation !== "DELETE_ALL_USER_DATA")
      throw new Error('confirmation must equal "DELETE_ALL_USER_DATA".');
    const db = new DatabaseSync(this.databasePath);
    try {
      db.exec("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE;");
      try {
        for (const table of deletionTables) {
          if (this.tableExists(db, table)) db.exec(`DELETE FROM ${table}`);
        }
        db.exec("COMMIT;");
      } catch (error) {
        db.exec("ROLLBACK;");
        throw error;
      }
    } finally {
      db.close();
    }
    return { deleted: true, deletedAt: this.clock().toISOString() };
  }

  private readTable(
    db: DatabaseSync,
    table: TableName,
  ): Record<string, unknown>[] {
    return this.tableExists(db, table)
      ? (db.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all() as Record<
          string,
          unknown
        >[])
      : [];
  }

  private tableExists(db: DatabaseSync, table: TableName): boolean {
    return Boolean(
      db
        .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?")
        .get(table),
    );
  }
}
