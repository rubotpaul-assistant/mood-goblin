import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterEach, describe, expect, it } from "vitest";
import { createMoodMcpServer } from "../src/mcp/server.js";
import { EmotionRepository } from "../src/persistence/emotion-repository.js";
import { ReminderRepository } from "../src/persistence/reminder-repository.js";

describe("reminder MCP tools", () => {
  const resources: Array<{ close(): void | Promise<void> }> = [];
  const directories: string[] = [];
  afterEach(async () => {
    for (const resource of resources.reverse()) await resource.close();
    for (const directory of directories) rmSync(directory, { recursive: true });
  });

  it("creates, lists, pauses, and deletes a reminder over MCP", async () => {
    const directory = mkdtempSync(join(tmpdir(), "mood-mcp-reminders-"));
    directories.push(directory);
    const path = join(directory, "mood.sqlite");
    const emotions = new EmotionRepository(path);
    const reminders = new ReminderRepository(path, undefined, () => "r1");
    const server = createMoodMcpServer(emotions, undefined, reminders);
    const client = new Client({ name: "test", version: "1" });
    const [clientTransport, serverTransport] =
      InMemoryTransport.createLinkedPair();
    resources.push(client, server, reminders, emotions);
    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);
    const schedule = {
      name: "Evening",
      daysOfWeek: [1, 3],
      localTime: "20:00",
      timezone: "America/Los_Angeles",
      idempotency_key: "evening",
    };
    const create = (args: typeof schedule) =>
      client.callTool({ name: "mood_create_reminder", arguments: args });
    const created = await create(schedule);
    expect((await create(schedule)).structuredContent).toEqual(
      created.structuredContent,
    );
    expect(
      (await create({ ...schedule, name: "Changed" })).structuredContent,
    ).toMatchObject({ ok: false, error: { code: "CONFLICT" } });
    expect(created.structuredContent).toMatchObject({
      ok: true,
      data: { id: "r1", enabled: false },
    });
    expect(
      (await client.callTool({ name: "mood_list_reminders", arguments: {} }))
        .structuredContent,
    ).toMatchObject({
      ok: true,
      data: { items: [{ id: "r1" }], next_cursor: null },
    });
    expect(
      (
        await client.callTool({
          name: "mood_update_reminder",
          arguments: { id: "r1", paused: true },
        })
      ).structuredContent,
    ).toMatchObject({ ok: true, data: { id: "r1", paused: true } });
    expect(
      (
        await client.callTool({
          name: "mood_delete_reminder",
          arguments: { id: "r1" },
        })
      ).structuredContent,
    ).toEqual({ ok: true, data: { id: "r1", deleted: true } });
  });
});
