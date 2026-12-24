import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { test } from "node:test";
import { fileURLToPath, URL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const entry = fileURLToPath(
  new URL("../dist/mcp/workshop.js", import.meta.url),
);

test("Workshop entry point requires a gateway-selected data directory", () => {
  for (const directory of ["", "relative"]) {
    const child = spawnSync(process.execPath, [entry], {
      env: { WORKSHOP_DATA_DIR: directory },
      encoding: "utf8",
    });
    assert.equal(child.status, 1);
    assert.match(child.stderr, /absolute WORKSHOP_DATA_DIR/);
  }
});

test("two testers can reconnect to independent stores over stdio", async () => {
  const root = mkdtempSync(join(tmpdir(), "mood-workshop-"));
  const a = join(root, "first");
  const b = join(root, "second");
  mkdirSync(a);
  mkdirSync(b);
  async function call(directory, name, args) {
    const client = new Client({ name: "workshop-check", version: "1" });
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [entry],
      env: { WORKSHOP_DATA_DIR: directory },
      stderr: "ignore",
    });
    try {
      await client.connect(transport);
      const result = await client.callTool({ name, arguments: args });
      return result.structuredContent;
    } finally {
      await client.close();
    }
  }
  try {
    const created = await call(a, "mood_create_emotion", {
      name: "Sentinel",
      idempotency_key: "test",
    });
    const emotionId = created.data.id;
    assert.deepEqual((await call(b, "mood_list_emotions", {})).data.items, []);
    const input = {
      occurredAt: "2026-12-03T23:30:00-08:00",
      source: "spontaneous",
      selections: [{ emotionId, intensity: 0 }],
      idempotency_key: "check-in",
    };
    const first = await call(a, "mood_create_check_in", input);
    assert.equal(
      (await call(a, "mood_create_check_in", input)).data.id,
      first.data.id,
    );
    assert.equal(
      (await call(a, "mood_create_check_in", { ...input, note: "different" }))
        .error.code,
      "CONFLICT",
    );
    assert.equal(
      (await call(b, "mood_get_check_in", { id: first.data.id })).error.code,
      "NOT_FOUND",
    );
    await call(a, "mood_archive_emotion", { id: emotionId });
    assert.equal(
      (await call(a, "mood_get_check_in", { id: first.data.id })).data
        .selections[0].emotionName,
      "Sentinel",
    );
    const range = {
      start: "2026-12-03T00:00:00-08:00",
      end: "2026-12-05T00:00:00-08:00",
      timezone: "America/Los_Angeles",
    };
    const summary = (await call(a, "mood_summarize_range", range)).data;
    assert.equal(summary.meanIntensity, 0);
    assert.deepEqual(summary.missingLocalDates, ["2026-12-04"]);
    assert.equal(
      (await call(b, "mood_summarize_range", range)).data.checkInCount,
      0,
    );
    const schedule = {
      name: "Evening",
      daysOfWeek: [1, 2, 3, 4, 5],
      localTime: "18:00",
      timezone: "UTC",
      idempotency_key: "reminder",
    };
    const reminder = (await call(a, "mood_create_reminder", schedule)).data;
    assert.equal(
      (await call(a, "mood_create_reminder", schedule)).data.id,
      reminder.id,
    );
    assert.equal(
      (await call(a, "mood_update_reminder", { id: reminder.id, paused: true }))
        .data.paused,
      true,
    );
    await call(a, "mood_delete_reminder", { id: reminder.id });
    assert.deepEqual((await call(a, "mood_list_reminders", {})).data.items, []);
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});

test("the built server finds its dashboard page from any directory", async () => {
  const root = mkdtempSync(join(tmpdir(), "mood-workshop-"));
  const client = new Client({ name: "workshop-check", version: "1" });
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [entry],
        cwd: root,
        env: { WORKSHOP_DATA_DIR: root },
        stderr: "ignore",
      }),
    );
    const { resources } = await client.listResources();
    const { contents } = await client.readResource({ uri: resources[0].uri });
    assert.match(contents[0].text, /^<!doctype html>/i);
    const shown = await client.callTool({
      name: "mood_show_dashboard",
      arguments: {},
    });
    assert.equal(shown.structuredContent.empty, true);
  } finally {
    await client.close();
    rmSync(root, { force: true, recursive: true });
  }
});
