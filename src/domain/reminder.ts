export type ReminderSchedule = {
  readonly id: string;
  readonly name: string;
  readonly daysOfWeek: readonly number[];
  readonly localTime: string;
  readonly timezone: string;
  readonly enabled: boolean;
  readonly paused: boolean;
  readonly quietHours: { readonly start: string; readonly end: string } | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type CreateReminder = Omit<
  ReminderSchedule,
  "id" | "enabled" | "paused" | "createdAt" | "updatedAt"
> & { readonly enabled?: boolean; readonly paused?: boolean };
export type UpdateReminder = Partial<CreateReminder>;

const keys = new Set([
  "name",
  "daysOfWeek",
  "localTime",
  "timezone",
  "enabled",
  "paused",
  "quietHours",
]);
const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

const time = (value: unknown, field: string): string => {
  if (typeof value !== "string" || !timePattern.test(value))
    throw new TypeError(`${field} must be a 24-hour HH:MM time.`);
  return value;
};

export const parseCreateReminder = (value: unknown): CreateReminder => {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new TypeError("Reminder must be an object.");
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record))
    if (!keys.has(key)) throw new TypeError(`Unknown field: ${key}.`);
  if (typeof record.name !== "string" || !record.name.trim())
    throw new TypeError("name must be nonempty.");
  if (record.name.includes("\0"))
    throw new TypeError("name cannot contain NUL.");
  if (!Array.isArray(record.daysOfWeek) || record.daysOfWeek.length === 0)
    throw new TypeError("daysOfWeek must contain at least one day.");
  const days = Array.from(record.daysOfWeek);
  if (
    days.some(
      (day) =>
        typeof day !== "number" || !Number.isInteger(day) || day < 0 || day > 6,
    ) ||
    new Set(days).size !== days.length
  )
    throw new TypeError(
      "daysOfWeek must contain distinct integers from 0 through 6.",
    );
  if (
    typeof record.timezone !== "string" ||
    /^[+-]\d{2}(?::?\d{2})?$/.test(record.timezone)
  )
    throw new TypeError("timezone must be an IANA timezone.");
  try {
    new Intl.DateTimeFormat("en", { timeZone: record.timezone }).format();
  } catch {
    throw new TypeError("timezone must be an IANA timezone.");
  }
  if (record.enabled !== undefined && typeof record.enabled !== "boolean")
    throw new TypeError("enabled must be boolean.");
  if (record.paused !== undefined && typeof record.paused !== "boolean")
    throw new TypeError("paused must be boolean.");
  let quietHours: CreateReminder["quietHours"] = null;
  if (record.quietHours !== null && record.quietHours !== undefined) {
    if (
      typeof record.quietHours !== "object" ||
      Array.isArray(record.quietHours)
    )
      throw new TypeError("quietHours must contain start and end.");
    const quiet = record.quietHours as Record<string, unknown>;
    if (Object.keys(quiet).some((key) => key !== "start" && key !== "end"))
      throw new TypeError("quietHours contains an unknown field.");
    const start = time(quiet.start, "quietHours.start");
    const end = time(quiet.end, "quietHours.end");
    if (start === end)
      throw new TypeError("quiet hours start and end must differ.");
    quietHours = { start, end };
  }
  return {
    name: record.name.trim(),
    daysOfWeek: [...days].sort() as number[],
    localTime: time(record.localTime, "localTime"),
    timezone: record.timezone,
    enabled: record.enabled ?? false,
    paused: record.paused ?? false,
    quietHours,
  };
};

export const parseUpdateReminder = (value: unknown): UpdateReminder => {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new TypeError("Reminder patch must be an object.");
  const record = value as Record<string, unknown>;
  if (Object.keys(record).length === 0)
    throw new TypeError("Reminder patch must change at least one field.");
  for (const key of Object.keys(record))
    if (!keys.has(key)) throw new TypeError(`Unknown field: ${key}.`);
  for (const key of Object.keys(record)) {
    if (
      record[key] === undefined ||
      (key !== "quietHours" && record[key] === null)
    )
      throw new TypeError(`${key} must not be null or undefined.`);
  }
  const base = {
    name: record.name ?? "placeholder",
    daysOfWeek: record.daysOfWeek ?? [0],
    localTime: record.localTime ?? "00:00",
    timezone: record.timezone ?? "UTC",
    ...(record.enabled === undefined ? {} : { enabled: record.enabled }),
    ...(record.paused === undefined ? {} : { paused: record.paused }),
    ...(record.quietHours === undefined
      ? {}
      : { quietHours: record.quietHours }),
  };
  const parsed = parseCreateReminder(base);
  return Object.fromEntries(
    Object.keys(record).map((key) => [
      key,
      parsed[key as keyof CreateReminder],
    ]),
  ) as UpdateReminder;
};
