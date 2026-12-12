import { isAbsolute, join } from "node:path";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CheckInRepository } from "../persistence/check-in-repository.js";
import { EmotionRepository } from "../persistence/emotion-repository.js";
import { ReminderRepository } from "../persistence/reminder-repository.js";
import { createMoodMcpServer } from "./server.js";

const directory = process.env.WORKSHOP_DATA_DIR;
if (!directory || !isAbsolute(directory)) {
  throw new Error("Expected an absolute WORKSHOP_DATA_DIR from the gateway");
}
const database = join(directory, "mood.sqlite");
const emotions = new EmotionRepository(database);
const checkIns = new CheckInRepository(database);
const reminders = new ReminderRepository(database);
const server = createMoodMcpServer(emotions, checkIns, reminders);
server.server.onclose = () => {
  reminders.close();
  checkIns.close();
  emotions.close();
};
await server.connect(new StdioServerTransport());
