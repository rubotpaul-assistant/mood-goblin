import { readFile } from "node:fs/promises";

export const DASHBOARD_URI = "ui://mood-goblin/dashboard.html";
export const DASHBOARD_MIME_TYPE = "text/html;profile=mcp-app";
export const DASHBOARD_DESCRIPTION = [
  "Show the Mood dashboard: a wheel of the feelings checked in over the last",
  "seven days, with counts. Call this when the person asks to see, open, check",
  "on or link it, or asks how their week looked. You may also offer it once in",
  "a conversation, in one short sentence, after a check-in is saved. Wait for a",
  "yes, and drop it after a no. Don't bring it up while they're having a hard",
  "moment. The groups only sort words, so draw no conclusions from them. If the",
  "chat can't draw the card, give the one-line summary and the link from the",
  "result. When the card shows, don't repeat it in words.",
].join(" ");

/** Only the page sees this tool, so its result never lands in a chat. */
export const HISTORY_DESCRIPTION = [
  "The last twelve weeks of feelings for the dashboard page, each counted like",
  "the dashboard's own week. It draws no conclusions from them.",
].join(" ");
export const HISTORY_SUMMARY = "History for the dashboard page.";

/**
 * Reads the page that draws the dashboard.
 *
 * It is an exact copy of the one built in workshop-dashboard/ in
 * Geoffe-Ga/geoffe-gallinger. Change it there, then copy it here. The path is
 * the same from src/mcp and dist/mcp, whatever the working directory is.
 */
export function readDashboardPage(): Promise<string> {
  return readFile(
    new URL("../../dashboard/goblin-dashboard.html", import.meta.url),
    "utf8",
  );
}
