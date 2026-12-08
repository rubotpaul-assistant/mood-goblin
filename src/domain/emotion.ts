export interface Emotion {
  readonly id: string;
  readonly name: string;
  readonly description: string | null;
  readonly color: string | null;
  readonly icon: string | null;
  readonly aliases: readonly string[];
  readonly active: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface CreateEmotionInput {
  readonly name: string;
  readonly description: string | null;
  readonly color: string | null;
  readonly icon: string | null;
  readonly aliases: readonly string[];
}

export type UpdateEmotionInput = Partial<CreateEmotionInput> & {
  readonly active?: boolean;
};

export class ValidationError extends Error {
  readonly code = "VALIDATION_ERROR";

  constructor(
    message: string,
    readonly field: string | null,
  ) {
    super(message);
    this.name = "ValidationError";
  }
}

const CREATE_FIELDS = new Set([
  "name",
  "description",
  "color",
  "icon",
  "aliases",
]);
const UPDATE_FIELDS = new Set([...CREATE_FIELDS, "active"]);

function assertRecord(
  value: unknown,
): asserts value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new ValidationError("Expected an object.", null);
  }
}

function rejectUnknownFields(
  value: Record<string, unknown>,
  allowed: ReadonlySet<string>,
): void {
  const unknown = Object.keys(value).find((field) => !allowed.has(field));
  if (unknown !== undefined) {
    throw new ValidationError(`Unknown field: ${unknown}.`, unknown);
  }
}

function requiredName(value: unknown): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new ValidationError("Name must be a nonempty string.", "name");
  }
  rejectNul(value, "name");
  return value.trim();
}

function rejectNul(value: string, field: string): void {
  if (value.includes("\0")) {
    throw new ValidationError(
      `${field} must not contain a NUL character.`,
      field,
    );
  }
}

function nullableString(value: unknown, field: string): string | null {
  if (value === null) return null;
  if (typeof value !== "string") {
    throw new ValidationError(`${field} must be a string or null.`, field);
  }
  rejectNul(value, field);
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function aliases(value: unknown): readonly string[] {
  if (
    !Array.isArray(value) ||
    value.some((alias) => typeof alias !== "string")
  ) {
    throw new ValidationError(
      "Aliases must be an array of strings.",
      "aliases",
    );
  }
  const normalized = value.map((alias) => alias.trim()).filter(Boolean);
  value.forEach((alias) => rejectNul(alias, "aliases"));
  const keys = normalized.map(canonicalEmotionName);
  if (new Set(keys).size !== keys.length) {
    throw new ValidationError(
      "Aliases must be unique after trimming and case folding.",
      "aliases",
    );
  }
  return normalized;
}

export function canonicalEmotionName(name: string): string {
  return name.trim().toLocaleLowerCase("en-US");
}

export function parseCreateEmotion(value: unknown): CreateEmotionInput {
  assertRecord(value);
  rejectUnknownFields(value, CREATE_FIELDS);
  return {
    name: requiredName(value.name),
    description:
      value.description === undefined
        ? null
        : nullableString(value.description, "description"),
    color:
      value.color === undefined ? null : nullableString(value.color, "color"),
    icon: value.icon === undefined ? null : nullableString(value.icon, "icon"),
    aliases: value.aliases === undefined ? [] : aliases(value.aliases),
  };
}

export function parseUpdateEmotion(value: unknown): UpdateEmotionInput {
  assertRecord(value);
  rejectUnknownFields(value, UPDATE_FIELDS);
  if (Object.keys(value).length === 0) {
    throw new ValidationError("Provide at least one field to update.", null);
  }
  const result: Record<string, unknown> = {};
  if ("name" in value) result.name = requiredName(value.name);
  for (const field of ["description", "color", "icon"] as const) {
    if (field in value) result[field] = nullableString(value[field], field);
  }
  if ("aliases" in value) result.aliases = aliases(value.aliases);
  if ("active" in value) {
    if (typeof value.active !== "boolean") {
      throw new ValidationError("active must be a boolean.", "active");
    }
    result.active = value.active;
  }
  return result as UpdateEmotionInput;
}
