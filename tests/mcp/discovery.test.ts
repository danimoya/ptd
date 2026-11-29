/**
 * Unauthenticated MCP discovery, and the gate that keeps every data method behind a credential.
 *
 * The database and token verifier are stubbed. `verifyApiToken` returns null for every
 * header except the one fixture below — the same result it returns for a missing,
 * malformed, revoked or expired token (that contract is tested in token-verify.test.ts).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";

const stubs = vi.hoisted(() => ({
  mode: "anon" as "anon" | "user",
  role: "member" as "member" | "owner",
  selects: 0,
  runAction: vi.fn(async (name: string, _args: unknown, ctx: { orgId: number; email: string }) => ({
    ok: true,
    name,
    orgId: ctx.orgId,
    email: ctx.email,
  })),
}));

vi.mock("../../db", () => ({
  db: {
    select: () => {
      stubs.selects += 1;
      return { from: () => ({ where: () => ({ limit: async () => [{ role: stubs.role }] }) }) };
    },
  },
}));

vi.mock("../../server/tokens", () => ({
  verifyApiToken: vi.fn(async (header: string | undefined) => {
    if (stubs.mode === "user" && header === "Bearer ptd_good") {
      return {
        user: { id: 7, email: "zz-sentinel-9f3c@example.test", displayName: "Sentinel zz-sentinel-9f3c" },
        orgId: 8675309,
      };
    }
    return null;
  }),
}));

vi.mock("../../server/actions", async () => {
  const actual = await vi.importActual<typeof import("../../server/actions")>("../../server/actions");
  return { ...actual, runAction: stubs.runAction };
});

import { registerMcp, PUBLIC_INSTRUCTIONS, isPublicMcpBody } from "../../server/mcp";
import { allActions } from "../../server/actions";

const ACCEPT = "application/json, text/event-stream";
const SENTINEL = "zz-sentinel-9f3c";
const EXPIRED = `Bearer ptd_${"ab".repeat(20)}`;

function makeApp(publicMaxPerMinute?: number) {
  const app = express();
  app.use(express.json());
  registerMcp(app, publicMaxPerMinute === undefined ? {} : { publicMaxPerMinute });
  return app;
}

const app = makeApp(10_000);

function rpc(method: string, params: unknown = {}, id: number = 1) {
  return { jsonrpc: "2.0", id, method, params };
}

function parseRpc(text: string): { result?: Record<string, unknown>; error?: { message?: string } } | null {
  const data = text
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trim())
    .filter(Boolean);
  const raw = data.length > 0 ? data[data.length - 1] : text.trim();
  if (!raw) return null;
  return JSON.parse(raw) as { result?: Record<string, unknown>; error?: { message?: string } };
}

async function post(body: unknown, headers: Record<string, string> = {}) {
  const req = request(app).post("/mcp").set("Accept", ACCEPT).set("Content-Type", "application/json");
  for (const [key, value] of Object.entries(headers)) req.set(key, value);
  return req.send(body);
}

beforeEach(() => {
  stubs.mode = "anon";
  stubs.role = "member";
  stubs.selects = 0;
  stubs.runAction.mockClear();
});

describe("public MCP methods", () => {
  it("initializes without a token, a session id, or any caller identity", async () => {
    const res = await post(rpc("initialize", {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "check", version: "0" },
    }));
    expect(res.status).toBe(200);
    expect(res.headers["mcp-session-id"]).toBeUndefined();
    expect(res.headers["www-authenticate"]).toBeUndefined();
    const body = parseRpc(res.text);
    const result = body?.result as { serverInfo?: { name?: string }; instructions?: string; capabilities?: { tools?: unknown } };
    expect(result?.serverInfo?.name).toBe("ptd");
    expect(result?.instructions).toBe(PUBLIC_INSTRUCTIONS);
    expect(result?.capabilities?.tools).toBeDefined();
    expect(res.text).not.toContain(SENTINEL);
    expect(res.text).not.toContain("8675309");
    expect(stubs.selects).toBe(0);
    expect(stubs.runAction).not.toHaveBeenCalled();
  });

  it("accepts notifications/initialized and answers ping", async () => {
    const notice = await post({ jsonrpc: "2.0", method: "notifications/initialized" });
    expect(notice.status).toBe(202);
    expect(notice.headers["mcp-session-id"]).toBeUndefined();

    const ping = await post(rpc("ping"));
    expect(ping.status).toBe(200);
    expect(parseRpc(ping.text)?.result).toEqual({});
    expect(ping.headers["mcp-session-id"]).toBeUndefined();
    expect(stubs.runAction).not.toHaveBeenCalled();
  });

  it("lists the same static catalog for every unauthenticated caller", async () => {
    const headers = [
      {},
      { Authorization: "Bearer nope" },
      { Authorization: "Bearer ptd_short" },
      { Authorization: EXPIRED },
      { Authorization: "Basic ptd_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" },
      { "X-Org-Id": "8675309", "X-User": SENTINEL },
    ];
    const bodies: string[] = [];
    for (const header of headers) {
      const res = await post(rpc("tools/list"), header);
      expect(res.status).toBe(200);
      expect(res.headers["mcp-session-id"]).toBeUndefined();
      expect(res.text).not.toContain(SENTINEL);
      expect(res.text).not.toContain("8675309");
      const tools = (parseRpc(res.text)?.result as { tools?: unknown[] })?.tools;
      expect(tools?.length).toBe(allActions().length);
      bodies.push(JSON.stringify(tools));
    }
    expect(new Set(bodies).size).toBe(1);
    expect(stubs.selects).toBe(0);
    expect(stubs.runAction).not.toHaveBeenCalled();
  });

  it("describes every argument and annotates every tool", async () => {
    const res = await post(rpc("tools/list"));
    const tools = (parseRpc(res.text)?.result as { tools: Array<{
      name: string;
      description?: string;
      annotations?: Record<string, boolean>;
      inputSchema?: { properties?: Record<string, { description?: string }> };
    }> }).tools;
    const names = tools.map((tool) => tool.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(new Set(names)).toEqual(new Set(allActions().map((action) => action.name)));

    for (const tool of tools) {
      expect(tool.description && tool.description.length > 0, tool.name).toBe(true);
      expect(tool.annotations).toEqual({
        readOnlyHint: expect.any(Boolean),
        destructiveHint: expect.any(Boolean),
        idempotentHint: expect.any(Boolean),
        openWorldHint: expect.any(Boolean),
      });
      if (tool.annotations?.readOnlyHint) {
        expect(tool.annotations.destructiveHint, tool.name).toBe(false);
        expect(tool.annotations.idempotentHint, tool.name).toBe(true);
      }
      for (const [key, schema] of Object.entries(tool.inputSchema?.properties ?? {})) {
        expect(schema.description && schema.description.length > 0, `${tool.name}.${key}`).toBe(true);
      }
    }

    const byName = Object.fromEntries(tools.map((tool) => [tool.name, tool.annotations]));
    expect(byName.whoami).toMatchObject({ readOnlyHint: true, openWorldHint: false });
    expect(byName["task.delete"]).toMatchObject({ readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false });
    expect(byName["task.create"]).toMatchObject({ readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false });
    expect(byName["ical.url"]).toMatchObject({ readOnlyHint: false });
    expect(byName["audit.export"]).toMatchObject({ readOnlyHint: false });
    expect(byName["billing.status"]).toMatchObject({ readOnlyHint: false, openWorldHint: true });
    expect(byName["github.sync_now"]).toMatchObject({ readOnlyHint: false, idempotentHint: true, openWorldHint: true });
    expect(byName["task.suggest_priority"]).toMatchObject({ readOnlyHint: false, openWorldHint: true });
    expect(byName["telegram.webhook_info"]).toMatchObject({ readOnlyHint: true, openWorldHint: true });
  });
});

describe("unauthenticated data methods", () => {
  const calls: Array<[string, unknown]> = [
    ["tools/call", { name: "whoami", arguments: {} }],
    ["tools/call", { name: "task.list", arguments: {} }],
    ["tools/call", { name: "org.export", arguments: {} }],
    ["tools/call", { name: "audit.list", arguments: {} }],
    ["tools/call", { name: "billing.status", arguments: {} }],
    ["resources/list", {}],
    ["resources/read", { uri: "ptd://org" }],
    ["resources/templates/list", {}],
    ["resources/subscribe", { uri: "ptd://org" }],
    ["prompts/list", {}],
    ["prompts/get", { name: "anything" }],
    ["completion/complete", { ref: { type: "ref/prompt", name: "x" }, argument: { name: "q", value: "" } }],
    ["logging/setLevel", { level: "debug" }],
    ["sampling/createMessage", { messages: [] }],
    ["not/a-real-method", {}],
  ];
  const credentials = [undefined, "Bearer nope", "Bearer ptd_short", EXPIRED, "Bearer null", "Token ptd_abc"];

  it.each(credentials)("rejects every data method with 401 for %s", async (authorization) => {
    for (const [method, params] of calls) {
      const headers = authorization ? { Authorization: authorization } : {};
      const res = await post(rpc(method, params), headers);
      expect(res.status, method).toBe(401);
      expect(res.headers["www-authenticate"]).toContain('Bearer realm="ptd"');
      expect(res.headers["www-authenticate"]).toContain("resource_metadata=");
      expect(res.body.error.message).toBe("Missing or invalid Bearer token");
      expect(res.headers["mcp-session-id"]).toBeUndefined();
      expect(JSON.stringify(res.body)).not.toContain(SENTINEL);
    }
    expect(stubs.runAction).not.toHaveBeenCalled();
    expect(stubs.selects).toBe(0);
  });

  it("rejects a batch that mixes a public method with a tool call, and runs nothing", async () => {
    const res = await post([
      rpc("tools/list", {}, 1),
      rpc("tools/call", { name: "whoami", arguments: {} }, 2),
    ]);
    expect(res.status).toBe(401);
    expect(stubs.runAction).not.toHaveBeenCalled();
    expect(isPublicMcpBody([
      { jsonrpc: "2.0", id: 1, method: "tools/list" },
      { jsonrpc: "2.0", id: 2, method: "tools/call" },
    ])).toBe(false);
  });

  it("does not treat a forged session id as a credential or as stored state", async () => {
    const first = await post(rpc("initialize", {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "check", version: "0" },
    }));
    expect(first.headers["mcp-session-id"]).toBeUndefined();

    const listed = await post(rpc("tools/list"), { "mcp-session-id": "forged-session" });
    expect(listed.status).toBe(200);
    expect(listed.headers["mcp-session-id"]).toBeUndefined();

    const called = await post(rpc("tools/call", { name: "whoami", arguments: {} }), { "mcp-session-id": "forged-session" });
    expect(called.status).toBe(401);
    expect(stubs.runAction).not.toHaveBeenCalled();
    expect(stubs.selects).toBe(0);
  });

  it("answers GET and DELETE with 401 and does not open a session", async () => {
    for (const method of ["get", "delete"] as const) {
      const res = await request(app)[method]("/mcp").set("Accept", ACCEPT);
      expect(res.status).toBe(401);
      expect(res.headers["www-authenticate"]).toContain("Bearer");
      expect(res.headers["mcp-session-id"]).toBeUndefined();
    }
    expect(stubs.selects).toBe(0);
  });
});

describe("authenticated MCP still runs the caller's tools", () => {
  it("calls the action with the verified context and does not reuse a public request", async () => {
    const catalog = await post(rpc("tools/list"));
    expect(catalog.status).toBe(200);
    expect(stubs.selects).toBe(0);

    stubs.mode = "user";
    stubs.role = "member";
    const res = await post(rpc("tools/call", { name: "whoami", arguments: {} }), { Authorization: "Bearer ptd_good" });
    expect(res.status).toBe(200);
    const text = parseRpc(res.text)?.result as { content?: Array<{ text?: string }>; isError?: boolean };
    expect(text?.isError).toBeUndefined();
    expect(text?.content?.[0]?.text).toContain(SENTINEL);
    expect(stubs.runAction).toHaveBeenCalledTimes(1);
    expect(stubs.runAction.mock.calls[0][0]).toBe("whoami");
    expect(stubs.runAction.mock.calls[0][2]).toMatchObject({ orgId: 8675309, email: "zz-sentinel-9f3c@example.test", role: "member" });
    expect(stubs.selects).toBe(1);
  });

  it("shows a member fewer tools than the public catalog", async () => {
    const pub = await post(rpc("tools/list"));
    const publicNames = ((parseRpc(pub.text)?.result as { tools: Array<{ name: string }> }).tools).map((tool) => tool.name);

    stubs.mode = "user";
    stubs.role = "member";
    const authed = await post(rpc("tools/list"), { Authorization: "Bearer ptd_good" });
    const authedNames = ((parseRpc(authed.text)?.result as { tools: Array<{ name: string }> }).tools).map((tool) => tool.name);
    expect(authedNames.length).toBeGreaterThan(0);
    expect(authedNames.length).toBeLessThan(publicNames.length);
    expect(publicNames).toContain("org.delete");
    expect(authedNames).not.toContain("org.delete");
    const instructions = (parseRpc((await post(rpc("initialize", {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "check", version: "0" },
    }), { Authorization: "Bearer ptd_good" })).text)?.result as { instructions?: string }).instructions;
    expect(instructions).toContain(SENTINEL);
    expect(instructions).not.toBe(PUBLIC_INSTRUCTIONS);
  });
});

describe("the public rate limit", () => {
  it("limits anonymous requests and still serves a valid token", async () => {
    const limited = makeApp(2);
    const send = (authorization?: string) => {
      const req = request(limited).post("/mcp").set("Accept", ACCEPT).set("Content-Type", "application/json");
      if (authorization) req.set("Authorization", authorization);
      return req.send(rpc("ping"));
    };
    expect((await send()).status).toBe(200);
    expect((await send()).status).toBe(200);
    const blocked = await send();
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.message).toMatch(/Too many unauthenticated/);
    expect(JSON.stringify(blocked.body)).not.toContain(SENTINEL);

    stubs.mode = "user";
    const authed = await send("Bearer ptd_good");
    expect(authed.status).toBe(200);
  });
});
