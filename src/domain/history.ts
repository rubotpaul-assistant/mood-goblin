import type { Emotion } from "./emotion.js";
import {
  countPrimaries,
  dashboardRange,
  type DashboardCheckIn,
  type PrimaryCount,
} from "./dashboard.js";

const WEEKS = 12;
const WEEK_MS = 7 * 86_400_000;

/** Seven days of check-ins, with an inclusive start and exclusive end. */
export interface MoodWeek {
  readonly start: string;
  readonly end: string;
  readonly checkins: number;
  readonly wheel: readonly PrimaryCount[];
}
/** What the page draws for earlier weeks. A type, so it fits structuredContent. */
export type MoodHistory = {
  readonly version: 1;
  readonly goblin: "mood";
  readonly kind: "weeks";
  readonly weeks: readonly MoodWeek[];
};

/**
 * Counts each of the last 12 weeks the way the dashboard counts this one, newest first.
 *
 * Weeks are seven days back to back, ending now, so the first is the dashboard's own. A week
 * without check-ins stays in, empty. Nothing here compares weeks or interprets the counts.
 */
export function moodHistory(
  now: Date,
  checkInsIn: (range: {
    start: string;
    end: string;
  }) => readonly DashboardCheckIn[],
  emotions: readonly Pick<Emotion, "id" | "name" | "aliases">[],
): MoodHistory {
  const weeks = Array.from({ length: WEEKS }, (_, back) => {
    const range = dashboardRange(new Date(now.valueOf() - back * WEEK_MS));
    const checkIns = checkInsIn(range);
    return {
      ...range,
      checkins: checkIns.length,
      wheel: countPrimaries(checkIns, emotions),
    };
  });
  return { version: 1, goblin: "mood", kind: "weeks", weeks };
}
