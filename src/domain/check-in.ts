import { ValidationError } from "./emotion.js";

export type CheckInSource = "spontaneous" | "reminder";
export interface CheckInSelection {
  readonly emotionId: string;
  readonly emotionName: string;
  readonly intensity: number | null;
}
export interface CheckIn {
  readonly id: string;
  readonly occurredAt: string;
  readonly source: CheckInSource;
  readonly reminderOccurrenceId: string | null;
  readonly note: string | null;
  readonly contextTags: readonly string[];
  readonly selections: readonly CheckInSelection[];
  readonly createdAt: string;
  readonly updatedAt: string;
}
export interface CheckInInput {
  readonly occurredAt: string;
  readonly source: CheckInSource;
  readonly reminderOccurrenceId: string | null;
  readonly note: string | null;
  readonly contextTags: readonly string[];
  readonly selections: readonly {
    emotionId: string;
    intensity: number | null;
  }[];
}

const allowed = new Set([
  "occurredAt",
  "source",
  "reminderOccurrenceId",
  "note",
  "contextTags",
  "selections",
]);
const text = (
  value: unknown,
  field: string,
  nullable = false,
): string | null => {
  if (nullable && value === null) return null;
  if (typeof value !== "string" || value.trim() === "" || value.includes("\0"))
    throw new ValidationError(
      `${field} must be a nonempty string without NUL characters.`,
      field,
    );
  return value.trim();
};
export function parseCheckIn(value: unknown): CheckInInput {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new ValidationError("Expected an object.", null);
  const record = value as Record<string, unknown>;
  const unknown = Object.keys(record).find((field) => !allowed.has(field));
  if (unknown) throw new ValidationError(`Unknown field: ${unknown}.`, unknown);
  const occurredAt = text(record.occurredAt, "occurredAt")!;
  if (!Number.isFinite(Date.parse(occurredAt)))
    throw new ValidationError(
      "occurredAt must be an ISO date-time.",
      "occurredAt",
    );
  if (record.source !== "spontaneous" && record.source !== "reminder")
    throw new ValidationError(
      "source must be spontaneous or reminder.",
      "source",
    );
  const reminderOccurrenceId =
    record.reminderOccurrenceId === undefined
      ? null
      : text(record.reminderOccurrenceId, "reminderOccurrenceId", true);
  if (record.source === "reminder" && reminderOccurrenceId === null)
    throw new ValidationError(
      "Reminder check-ins require an occurrence.",
      "reminderOccurrenceId",
    );
  if (record.source === "spontaneous" && reminderOccurrenceId !== null)
    throw new ValidationError(
      "Spontaneous check-ins cannot reference a reminder.",
      "reminderOccurrenceId",
    );
  const note =
    record.note === undefined ? null : text(record.note, "note", true);
  const tags = record.contextTags === undefined ? [] : record.contextTags;
  if (!Array.isArray(tags))
    throw new ValidationError("contextTags must be an array.", "contextTags");
  const contextTags = tags.map((tag) => text(tag, "contextTags")!);
  if (new Set(contextTags).size !== contextTags.length)
    throw new ValidationError("contextTags must be unique.", "contextTags");
  if (!Array.isArray(record.selections) || record.selections.length === 0)
    throw new ValidationError(
      "At least one emotion selection is required.",
      "selections",
    );
  const selections = record.selections.map((item) => {
    if (typeof item !== "object" || item === null || Array.isArray(item))
      throw new ValidationError(
        "Each selection must be an object.",
        "selections",
      );
    const selection = item as Record<string, unknown>;
    if (
      Object.keys(selection).some(
        (key) => key !== "emotionId" && key !== "intensity",
      )
    )
      throw new ValidationError(
        "Selection contains an unknown field.",
        "selections",
      );
    const intensity =
      selection.intensity === undefined ? null : selection.intensity;
    if (
      intensity !== null &&
      (!Number.isInteger(intensity) ||
        (intensity as number) < 0 ||
        (intensity as number) > 4)
    )
      throw new ValidationError(
        "intensity must be null or an integer from 0 to 4.",
        "selections",
      );
    return {
      emotionId: text(selection.emotionId, "emotionId")!,
      intensity: intensity as number | null,
    };
  });
  if (
    new Set(selections.map((item) => item.emotionId)).size !== selections.length
  )
    throw new ValidationError(
      "Emotion selections must be distinct.",
      "selections",
    );
  return {
    occurredAt: new Date(occurredAt).toISOString(),
    source: record.source,
    reminderOccurrenceId,
    note,
    contextTags,
    selections,
  };
}
