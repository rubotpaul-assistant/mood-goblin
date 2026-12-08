import { afterEach, describe, expect, it } from "vitest";

import { createHttpServer, listenOnLoopback } from "../src/http/server.js";
import { EmotionRepository } from "../src/persistence/emotion-repository.js";

const servers: ReturnType<typeof createHttpServer>[] = [];
const repositories: EmotionRepository[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map(async (server) => server.close()));
  repositories.splice(0).forEach((repository) => repository.close());
});

function makeServer() {
  const server = createHttpServer({
    allowedOrigins: ["http://127.0.0.1:4173"],
  });
  servers.push(server);
  return server;
}

function makeServerWithEmotions() {
  const emotions = new EmotionRepository(":memory:");
  repositories.push(emotions);
  const server = createHttpServer({
    allowedOrigins: ["http://127.0.0.1:4173"],
    emotions,
  });
  servers.push(server);
  return server;
}

describe("Mood Goblin HTTP security foundation", () => {
  it("returns structured readiness from the loopback API", async () => {
    const response = await makeServer().inject({
      method: "GET",
      url: "/health",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ok: true, data: { status: "ready" } });
  });

  it("rejects requests from an untrusted browser origin", async () => {
    const response = await makeServer().inject({
      method: "GET",
      url: "/health",
      headers: { origin: "https://attacker.example" },
    });

    expect(response.statusCode).toBe(403);
    expect(response.json().error.code).toBe("UNAUTHORIZED");
  });

  it("returns CORS headers for an allowed browser origin", async () => {
    const response = await makeServer().inject({
      method: "GET",
      url: "/health",
      headers: { origin: "http://127.0.0.1:4173" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers["access-control-allow-origin"]).toBe(
      "http://127.0.0.1:4173",
    );
    expect(response.headers.vary).toBe("Origin");
  });

  it("handles preflight requests only for allowed browser origins", async () => {
    const response = await makeServer().inject({
      method: "OPTIONS",
      url: "/health",
      headers: {
        origin: "http://127.0.0.1:4173",
        "access-control-request-method": "POST",
        "access-control-request-headers": "content-type",
      },
    });

    expect(response.statusCode).toBe(204);
    expect(response.headers["access-control-allow-origin"]).toBe(
      "http://127.0.0.1:4173",
    );
    expect(response.headers["access-control-allow-methods"]).toContain("POST");
    expect(response.headers["access-control-allow-headers"]).toContain(
      "Content-Type",
    );
    expect(response.headers["access-control-allow-headers"]).toContain(
      "Idempotency-Key",
    );
  });

  it("rejects originless mutations without the explicit local-client header", async () => {
    const server = makeServer();
    server.post("/probe", async () => ({ ok: true }));

    const rejected = await server.inject({ method: "POST", url: "/probe" });
    const accepted = await server.inject({
      method: "POST",
      url: "/probe",
      headers: { "x-mood-goblin-client": "local" },
    });

    expect(rejected.statusCode).toBe(403);
    expect(accepted.statusCode).toBe(200);
  });

  it("binds only to IPv4 loopback", async () => {
    const address = await listenOnLoopback(makeServer(), 0);

    expect(new URL(address).hostname).toBe("127.0.0.1");
  });

  it("rejects invalid configured origin protocols", () => {
    expect(() =>
      createHttpServer({ allowedOrigins: ["file:///tmp/mood"] }),
    ).toThrow("Unsupported HTTP origin protocol");
  });

  it("creates, lists, updates, and archives emotions through shared validation", async () => {
    const server = makeServerWithEmotions();
    const headers = { "x-mood-goblin-client": "local" };

    const createdResponse = await server.inject({
      method: "POST",
      url: "/api/emotions",
      headers,
      payload: { name: "  Spacious  ", aliases: ["open"] },
    });
    expect(createdResponse.statusCode).toBe(201);
    const created = createdResponse.json().data;
    expect(created.name).toBe("Spacious");

    const updatedResponse = await server.inject({
      method: "PATCH",
      url: `/api/emotions/${created.id}`,
      headers,
      payload: { description: "Room to notice." },
    });
    expect(updatedResponse.statusCode).toBe(200);
    expect(updatedResponse.json().data.description).toBe("Room to notice.");

    const archivedResponse = await server.inject({
      method: "POST",
      url: `/api/emotions/${created.id}/archive`,
      headers,
    });
    expect(archivedResponse.statusCode).toBe(200);
    expect(archivedResponse.json().data.active).toBe(false);

    const activeResponse = await server.inject({
      method: "GET",
      url: "/api/emotions",
    });
    expect(activeResponse.json().data).toEqual({
      items: [],
      next_cursor: null,
    });

    const allResponse = await server.inject({
      method: "GET",
      url: "/api/emotions?include_archived=true",
    });
    expect(allResponse.json().data.items).toHaveLength(1);
  });

  it("returns structured errors without partially writing invalid emotions", async () => {
    const server = makeServerWithEmotions();
    const headers = { "x-mood-goblin-client": "local" };

    const invalid = await server.inject({
      method: "POST",
      url: "/api/emotions",
      headers,
      payload: { name: "Joyful", interpretation: "positive" },
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json().error.code).toBe("VALIDATION_ERROR");

    const list = await server.inject({ method: "GET", url: "/api/emotions" });
    expect(list.json().data.items).toEqual([]);
  });

  it("replays emotion creation through the HTTP idempotency contract", async () => {
    const server = makeServerWithEmotions();
    const request = {
      method: "POST" as const,
      url: "/api/emotions",
      headers: {
        "x-mood-goblin-client": "local",
        "idempotency-key": "create-grounded-1",
      },
      payload: { name: "Grounded" },
    };

    const first = await server.inject(request);
    const replay = await server.inject(request);

    expect(first.statusCode).toBe(201);
    expect(first.json().data.replayed).toBe(false);
    expect(replay.json().data).toEqual({
      ...first.json().data,
      replayed: true,
    });
    const list = await server.inject({ method: "GET", url: "/api/emotions" });
    expect(list.json().data.items).toHaveLength(1);
  });

  it("rejects an explicitly empty idempotency key before creating", async () => {
    const server = makeServerWithEmotions();
    const response = await server.inject({
      method: "POST",
      url: "/api/emotions",
      headers: {
        "x-mood-goblin-client": "local",
        "idempotency-key": "",
      },
      payload: { name: "Grounded" },
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error).toMatchObject({
      code: "CONFLICT",
      field: null,
    });
    const list = await server.inject({ method: "GET", url: "/api/emotions" });
    expect(list.json().data.items).toEqual([]);
  });

  it("maps duplicate emotion names and missing emotion IDs to domain errors", async () => {
    const server = makeServerWithEmotions();
    const headers = { "x-mood-goblin-client": "local" };
    await server.inject({
      method: "POST",
      url: "/api/emotions",
      headers,
      payload: { name: "Connected" },
    });

    const duplicate = await server.inject({
      method: "POST",
      url: "/api/emotions",
      headers,
      payload: { name: " connected " },
    });
    expect(duplicate.statusCode).toBe(409);
    expect(duplicate.json().error.code).toBe("CONFLICT");

    const missing = await server.inject({
      method: "PATCH",
      url: "/api/emotions/missing",
      headers,
      payload: { active: true },
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json().error.code).toBe("NOT_FOUND");
  });

  it("validates emotion list filters and cursors", async () => {
    const server = makeServerWithEmotions();
    for (const query of [
      "include_archived=yes",
      "limit=0",
      "limit=1.5",
      "limit=101",
      "unexpected=true",
      "cursor=missing",
    ]) {
      const response = await server.inject({
        method: "GET",
        url: `/api/emotions?${query}`,
      });
      expect(response.statusCode, query).toBe(400);
      expect(response.json().error.code, query).toBe("VALIDATION_ERROR");
    }
  });

  it("paginates emotion lists with a stable next cursor", async () => {
    const server = makeServerWithEmotions();
    const headers = { "x-mood-goblin-client": "local" };
    for (const name of ["Activated", "Connected"]) {
      await server.inject({
        method: "POST",
        url: "/api/emotions",
        headers,
        payload: { name },
      });
    }

    const first = await server.inject({
      method: "GET",
      url: "/api/emotions?limit=1",
    });
    const firstPage = first.json().data;
    expect(firstPage.items.map((item: { name: string }) => item.name)).toEqual([
      "Activated",
    ]);
    expect(firstPage.next_cursor).toBe(firstPage.items[0].id);

    const second = await server.inject({
      method: "GET",
      url: `/api/emotions?limit=1&cursor=${firstPage.next_cursor}`,
    });
    expect(second.json().data).toMatchObject({
      items: [{ name: "Connected" }],
      next_cursor: null,
    });
  });

  it("does not expose unexpected local data-store error details", async () => {
    const emotions = new EmotionRepository(":memory:");
    emotions.close();
    const server = createHttpServer({ emotions });
    servers.push(server);

    const response = await server.inject({
      method: "GET",
      url: "/api/emotions",
    });

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      ok: false,
      error: {
        code: "INTEGRATION_UNAVAILABLE",
        message:
          "The local data store could not complete the request. Retry it.",
        field: null,
      },
    });
    expect(response.body).not.toContain("database connection is not open");
  });
});
