import {
  dashboardRange,
  dashboardSummary,
  moodDashboard,
} from "../domain/dashboard.js";
import { moodHistory } from "../domain/history.js";
import { summarizeRange } from "../domain/summary.js";
import { normalizeIsoDateTime } from "../domain/check-in.js";
import { ValidationError } from "../domain/emotion.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  ConflictError,
  EmotionRepository,
  NotFoundError,
} from "../persistence/emotion-repository.js";
import { CheckInRepository } from "../persistence/check-in-repository.js";
import { ReminderRepository } from "../persistence/reminder-repository.js";
import {
  DASHBOARD_DESCRIPTION,
  DASHBOARD_MIME_TYPE,
  DASHBOARD_URI,
  HISTORY_DESCRIPTION,
  HISTORY_SUMMARY,
  readDashboardPage,
} from "./dashboard.js";
import { identity, instructions } from "./identity.js";

const success = (data: unknown) => ({
  content: [
    { type: "text" as const, text: JSON.stringify({ ok: true, data }) },
  ],
  structuredContent: { ok: true, data },
});

const failure = (error: unknown) => {
  const code =
    error instanceof ConflictError
      ? "CONFLICT"
      : error instanceof NotFoundError
        ? "NOT_FOUND"
        : error instanceof ValidationError || error instanceof TypeError
          ? "VALIDATION_ERROR"
          : "INTEGRATION_UNAVAILABLE";
  const field = error instanceof ValidationError ? error.field : null;
  const message =
    code !== "INTEGRATION_UNAVAILABLE" && error instanceof Error
      ? error.message
      : "The data store could not complete this request.";
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify({
          ok: false,
          error: { code, message, field },
        }),
      },
    ],
    structuredContent: { ok: false, error: { code, message, field } },
    isError: true,
  };
};

/** Creates the Mood Goblin MCP server backed by the supplied repository. */
export function createMoodMcpServer(
  emotions: EmotionRepository,
  checkIns?: CheckInRepository,
  reminders?: ReminderRepository,
  clock = () => new Date(),
): McpServer {
  const server = new McpServer(
    { name: "mood-goblin", version: "0.1.0", ...identity },
    { instructions },
  );
  server.registerTool(
    "mood_list_emotions",
    {
      title: "List emotions",
      description: "List emotion vocabulary in canonical name order.",
      inputSchema: z
        .object({
          include_archived: z.boolean().default(false),
          limit: z.number().int().min(1).max(100).default(50),
          cursor: z.string().optional(),
        })
        .strict(),
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    async ({ include_archived, limit, cursor }) => {
      try {
        const all = emotions.list(include_archived);
        const start = cursor
          ? all.findIndex((item) => item.id === cursor) + 1
          : 0;
        if (cursor && start === 0)
          throw new ValidationError("Cursor is not valid.", "cursor");
        const items = all.slice(start, start + limit);
        const nextCursor =
          start + limit < all.length ? items[items.length - 1]?.id : null;
        return success({ items, next_cursor: nextCursor });
      } catch (error) {
        return failure(error);
      }
    },
  );
  server.registerTool(
    "mood_create_emotion",
    {
      title: "Add an emotion",
      description: "Add a word to your emotion vocabulary.",
      inputSchema: z
        .object({
          name: z.string(),
          description: z.string().nullable().optional(),
          color: z.string().nullable().optional(),
          icon: z.string().nullable().optional(),
          aliases: z.array(z.string()).optional(),
          idempotency_key: z.string().min(1).max(200),
        })
        .strict(),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ idempotency_key, ...input }) => {
      try {
        const { record, replayed } = emotions.createIdempotent(
          input,
          idempotency_key,
        );
        return success({ ...record, replayed });
      } catch (error) {
        return failure(error);
      }
    },
  );
  const patchSchema = z
    .object({
      id: z.string().min(1),
      name: z.string().optional(),
      description: z.string().nullable().optional(),
      color: z.string().nullable().optional(),
      icon: z.string().nullable().optional(),
      aliases: z.array(z.string()).optional(),
      active: z.boolean().optional(),
    })
    .strict();
  server.registerTool(
    "mood_update_emotion",
    {
      title: "Edit an emotion",
      description: "Update or reactivate an emotion.",
      inputSchema: patchSchema,
      annotations: { readOnlyHint: false, idempotentHint: true },
    },
    async ({ id, ...patch }) => {
      try {
        return success(emotions.update(id, patch));
      } catch (error) {
        return failure(error);
      }
    },
  );
  server.registerTool(
    "mood_archive_emotion",
    {
      title: "Archive an emotion",
      description: "Archive an emotion while preserving historical selections.",
      inputSchema: z.object({ id: z.string().min(1) }).strict(),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
      },
    },
    async ({ id }) => {
      try {
        return success(emotions.archive(id));
      } catch (error) {
        return failure(error);
      }
    },
  );
  if (checkIns) {
    const selection = z
      .object({
        emotionId: z.string().min(1),
        intensity: z.number().int().min(0).max(4).nullable().optional(),
      })
      .strict();
    server.registerTool(
      "mood_create_check_in",
      {
        title: "Record a check-in",
        description:
          "Record a mood check-in with selected emotion IDs from mood_list_emotions. Reuse idempotency_key to retry safely.",
        inputSchema: z
          .object({
            idempotency_key: z.string().min(1).max(200).optional(),
            occurredAt: z.string(),
            source: z.enum(["spontaneous", "reminder"]),
            reminderOccurrenceId: z.string().nullable().optional(),
            note: z.string().nullable().optional(),
            contextTags: z.array(z.string()).optional(),
            selections: z.array(selection).min(1),
          })
          .strict(),
        annotations: {
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: false,
        },
      },
      async ({ idempotency_key, ...input }) => {
        try {
          return success(checkIns.create(input, idempotency_key));
        } catch (error) {
          return failure(error);
        }
      },
    );
    server.registerTool(
      "mood_get_check_in",
      {
        title: "Open a check-in",
        description: "Retrieve one mood check-in by stable ID.",
        inputSchema: z.object({ id: z.string().min(1) }).strict(),
        annotations: { readOnlyHint: true, idempotentHint: true },
      },
      async ({ id }) => {
        try {
          return success(checkIns.get(id));
        } catch (error) {
          return failure(error);
        }
      },
    );
    server.registerTool(
      "mood_list_check_ins",
      {
        title: "Browse check-ins",
        description:
          "List check-ins newest-first, filtered by an inclusive start, exclusive end, emotion, source, or context tag.",
        inputSchema: z
          .object({
            start: z.string().optional(),
            end: z.string().optional(),
            emotion_ids: z.array(z.string().min(1)).optional(),
            source: z.enum(["spontaneous", "reminder"]).optional(),
            context_tags: z.array(z.string().min(1)).optional(),
            limit: z.number().int().min(1).max(100).default(50),
            cursor: z.string().optional(),
          })
          .strict(),
        annotations: { readOnlyHint: true, idempotentHint: true },
      },
      async ({ emotion_ids, context_tags, limit, cursor, ...filter }) => {
        try {
          const all = checkIns.list({
            start: filter.start,
            end: filter.end,
            source: filter.source,
            emotionIds: emotion_ids,
            contextTags: context_tags,
          });
          const start = cursor
            ? all.findIndex((item) => item.id === cursor) + 1
            : 0;
          if (cursor && start === 0)
            throw new ValidationError("Cursor is not valid.", "cursor");
          const items = all.slice(start, start + limit);
          return success({
            items,
            next_cursor:
              start + limit < all.length
                ? (items[items.length - 1]?.id ?? null)
                : null,
          });
        } catch (error) {
          return failure(error);
        }
      },
    );
    server.registerTool(
      "mood_summarize_range",
      {
        title: "Summarize a date range",
        description:
          "Count check-ins and emotion selections, co-occurrences, mean recorded intensity, and observed and missing local dates. Supply timestamps with offsets. The start is inclusive and end exclusive. Request up to 366 days at a time.",
        inputSchema: z
          .object({ start: z.string(), end: z.string(), timezone: z.string() })
          .strict(),
        annotations: { readOnlyHint: true, idempotentHint: true },
      },
      async ({ start, end, timezone }) => {
        try {
          const startUtc = normalizeIsoDateTime(start, "start");
          const endUtc = normalizeIsoDateTime(end, "end");
          if (Date.parse(endUtc) - Date.parse(startUtc) > 366 * 86400000)
            throw new ValidationError(
              "Request at most 366 days per summary.",
              "end",
            );
          return success(
            summarizeRange(
              checkIns.list({ start: startUtc, end: endUtc }),
              startUtc,
              endUtc,
              timezone,
            ),
          );
        } catch (error) {
          return failure(error);
        }
      },
    );
    server.registerTool(
      "mood_show_dashboard",
      {
        title: "Show the dashboard",
        description: DASHBOARD_DESCRIPTION,
        inputSchema: z.object({}).strict(),
        annotations: { readOnlyHint: true, idempotentHint: true },
        _meta: { ui: { resourceUri: DASHBOARD_URI } },
      },
      async () => {
        try {
          const dashboard = moodDashboard(
            checkIns.list(dashboardRange(clock())),
            emotions.list(true),
          );
          return {
            content: [
              { type: "text" as const, text: dashboardSummary(dashboard) },
            ],
            structuredContent: dashboard,
          };
        } catch (error) {
          return failure(error);
        }
      },
    );
    server.registerTool(
      "mood_show_history",
      {
        title: "Show the history",
        description: HISTORY_DESCRIPTION,
        inputSchema: z.object({}).strict(),
        annotations: { readOnlyHint: true, idempotentHint: true },
        _meta: { ui: { visibility: ["app"] } },
      },
      async () => {
        try {
          return {
            content: [{ type: "text" as const, text: HISTORY_SUMMARY }],
            structuredContent: moodHistory(
              clock(),
              (range) => checkIns.list(range),
              emotions.list(true),
            ),
          };
        } catch (error) {
          return failure(error);
        }
      },
    );
    server.registerResource(
      "mood-dashboard",
      DASHBOARD_URI,
      { title: "Mood dashboard", mimeType: DASHBOARD_MIME_TYPE },
      async () => ({
        contents: [
          {
            uri: DASHBOARD_URI,
            mimeType: DASHBOARD_MIME_TYPE,
            text: await readDashboardPage(),
            _meta: { ui: { prefersBorder: false } },
          },
        ],
      }),
    );
    server.registerTool(
      "mood_update_check_in",
      {
        title: "Edit a check-in",
        description:
          "Replace the editable fields and selections of a mood check-in atomically.",
        inputSchema: z
          .object({
            id: z.string().min(1),
            occurredAt: z.string(),
            source: z.enum(["spontaneous", "reminder"]),
            reminderOccurrenceId: z.string().nullable().optional(),
            note: z.string().nullable().optional(),
            contextTags: z.array(z.string()).optional(),
            selections: z.array(selection).min(1),
          })
          .strict(),
        annotations: { readOnlyHint: false, idempotentHint: true },
      },
      async ({ id, ...input }) => {
        try {
          return success(checkIns.update(id, input));
        } catch (error) {
          return failure(error);
        }
      },
    );
    server.registerTool(
      "mood_delete_check_in",
      {
        title: "Delete a check-in",
        description: "Permanently delete a mood check-in and its selections.",
        inputSchema: z.object({ id: z.string().min(1) }).strict(),
        annotations: {
          readOnlyHint: false,
          destructiveHint: true,
          idempotentHint: false,
        },
      },
      async ({ id }) => {
        try {
          checkIns.delete(id);
          return success({ id, deleted: true });
        } catch (error) {
          return failure(error);
        }
      },
    );
  }
  if (reminders) {
    const quietHours = z
      .object({ start: z.string(), end: z.string() })
      .strict()
      .nullable();
    const reminderFields = {
      name: z.string(),
      daysOfWeek: z.array(z.number().int()),
      localTime: z.string(),
      timezone: z.string(),
      enabled: z.boolean().optional(),
      paused: z.boolean().optional(),
      quietHours: quietHours.optional(),
    };
    server.registerTool(
      "mood_create_reminder",
      {
        title: "Save a reminder schedule",
        description:
          "Save a reminder schedule (Sunday=0, Saturday=6; localTime is HH:MM). Schedules start disabled. The Workshop stores schedules only; it does not send notifications. Reuse idempotency_key when retrying.",
        inputSchema: z
          .object({
            ...reminderFields,
            idempotency_key: z.string().min(1).max(200).optional(),
          })
          .strict(),
        annotations: {
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: false,
        },
      },
      async ({ idempotency_key, ...input }) => {
        try {
          return success(reminders.create(input, idempotency_key));
        } catch (error) {
          return failure(error);
        }
      },
    );
    server.registerTool(
      "mood_update_reminder",
      {
        title: "Change a reminder schedule",
        description: "Patch a reminder schedule, including pause state.",
        inputSchema: z
          .object({
            id: z.string().min(1),
            name: z.string().optional(),
            daysOfWeek: z.array(z.number().int()).optional(),
            localTime: z.string().optional(),
            timezone: z.string().optional(),
            enabled: z.boolean().optional(),
            paused: z.boolean().optional(),
            quietHours: quietHours.optional(),
          })
          .strict(),
        annotations: { readOnlyHint: false, idempotentHint: true },
      },
      async ({ id, ...patch }) => {
        try {
          return success(reminders.update(id, patch));
        } catch (error) {
          return failure(error);
        }
      },
    );
    server.registerTool(
      "mood_list_reminders",
      {
        title: "List reminder schedules",
        description: "List reminder schedules in stable creation order.",
        inputSchema: z.object({}).strict(),
        annotations: { readOnlyHint: true, idempotentHint: true },
      },
      async () => {
        try {
          return success({ items: reminders.list(), next_cursor: null });
        } catch (error) {
          return failure(error);
        }
      },
    );
    server.registerTool(
      "mood_delete_reminder",
      {
        title: "Delete a reminder schedule",
        description: "Permanently delete a reminder schedule.",
        inputSchema: z.object({ id: z.string().min(1) }).strict(),
        annotations: {
          readOnlyHint: false,
          destructiveHint: true,
          idempotentHint: false,
        },
      },
      async ({ id }) => {
        try {
          reminders.delete(id);
          return success({ id, deleted: true });
        } catch (error) {
          return failure(error);
        }
      },
    );
  }
  return server;
}
