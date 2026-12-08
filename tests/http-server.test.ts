import { afterEach, describe, expect, it } from "vitest";

import { createHttpServer, listenOnLoopback } from "../src/http/server.js";

const servers: ReturnType<typeof createHttpServer>[] = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map(async (server) => server.close()));
});

function makeServer() {
  const server = createHttpServer({
    allowedOrigins: ["http://127.0.0.1:4173"],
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
});
