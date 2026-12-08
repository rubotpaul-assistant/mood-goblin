export type QuietHours = Readonly<{ start: string; end: string }>;

const minutes = (value: string): number => {
  const [hour, minute] = value.split(":").map(Number);
  return hour! * 60 + minute!;
};

/** Returns whether a local wall-clock time is inside a half-open quiet interval. */
export const isQuietLocalTime = (
  localTime: string,
  quietHours: QuietHours | null,
): boolean => {
  if (quietHours === null) return false;
  const current = minutes(localTime);
  const start = minutes(quietHours.start);
  const end = minutes(quietHours.end);
  return start < end
    ? current >= start && current < end
    : current >= start || current < end;
};
