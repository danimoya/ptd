import type { Express, Request, Response } from "express";
import type { RateLimitRequestHandler } from "express-rate-limit";
import { and, eq } from "drizzle-orm";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { db } from "../db";
import { memberships, type Role } from "../db/schema";
import { verifyApiToken } from "./tokens";
import { actionsFor, allActions, runAction, ActionError, type ActionContext, type ActionDef } from "./actions";
import { isRole } from "./types";
import { baseUrl, corsHeaders } from "./discovery";
import { wwwAuthenticate } from "./oauth/metadata";
import { recordAction } from "./metrics/http";
import { mcpPublicLimiter } from "./rate-limit";
import { annotationsFor, assertAnnotationsComplete } from "./mcp_annotations";

assertAnnotationsComplete(allActions().map((action) => action.name));

const SERVER_INFO = { name: "ptd", title: "PTD — Plan Track Done", version: "0.1.0" } as const;

/**
 * Methods a caller with no credential may use. Everything else — tools/call,
 * resources/*, prompts/*, and any method this list does not name — is rejected
 * with HTTP 401 before a transport is created.
 *
 * The catalog those methods return is the code registry. It does not depend on
 * who asked, which organization they named, or which plan that organization is on.
 */
export const PUBLIC_MCP_METHODS = new Set([
  "initialize",
  "notifications/initialized",
  "ping",
  "tools/list",
]);

export const PUBLIC_INSTRUCTIONS =
  "Public tool catalog for PTD (Plan-Track-Done). The tool names, descriptions and argument schemas are the same for every caller and describe the product, not an organization. " +
  "Listing tools does not require a token. Calling a tool, reading a resource, or any other method that reads or writes data does: " +
  "send Authorization: Bearer ptd_… (agent or member token) or complete OAuth. " +
  "Which tools actually run after sign-in depends on the caller's role.";

const MAX_BATCH = 32;

function messageMethod(message: unknown): string | undefined {
  if (!message || typeof message !== "object" || Array.isArray(message)) return undefined;
  const method = (message as { method?: unknown }).method;
  if (typeof method !== "string" || method.length === 0 || method.length > 128) return undefined;
  return method;
}

/** Methods in one JSON-RPC message or a batch. Undefined when the body is not a call we can classify. */
export function rpcMethods(body: unknown): string[] | undefined {
  if (Array.isArray(body)) {
    if (body.length === 0 || body.length > MAX_BATCH) return undefined;
    const methods: string[] = [];
    for (const item of body) {
      const method = messageMethod(item);
      if (!method) return undefined;
      methods.push(method);
    }
    return methods;
  }
  const method = messageMethod(body);
  return method ? [method] : undefined;
}

/** True only when every message in the body is a public method. One private method fails the whole body. */
export function isPublicMcpBody(body: unknown): boolean {
  const methods = rpcMethods(body);
  return !!methods && methods.every((method) => PUBLIC_MCP_METHODS.has(method));
}

function toolConfig(def: ActionDef) {
  return {
    title: def.title,
    description: def.description,
    inputSchema: def.input.shape,
    annotations: annotationsFor(def.name),
  };
}

/** One MCP server per request (stateless Streamable HTTP), exposing only the actions the caller's role allows. */
export function buildMcpForContext(ctx: ActionContext): McpServer {
  const mcp = new McpServer(SERVER_INFO, {
    capabilities: { tools: {} },
    instructions:
      `You are ${ctx.displayName} (${ctx.role}) in organization ${ctx.orgId}. ` +
      `Plan with task.*, log work with time_entry.* — when you stop a session, report tokensUsed and apiCostUsd ` +
      `so the organization can see what agent work costs next to human hours. Call next_task to pull the highest-priority open task.`,
  });
  for (const def of actionsFor(ctx.role)) {
    mcp.registerTool(def.name, toolConfig(def), async (args: unknown) => {
      try {
        const result = await runAction(def.name, args, ctx);
        recordAction(def.name, "mcp", "ok");
        return { content: [{ type: "text" as const, text: JSON.stringify(result ?? null) }] };
      } catch (err) {
        // A role gate or a bad argument is the caller's mistake ("refused"); anything
        // else is ours, and the two should not share a line on a dashboard.
        recordAction(def.name, "mcp", err instanceof ActionError ? "refused" : "error");
        const message = err instanceof ActionError ? `${err.code}: ${err.message}` : (err as Error).message;
        return { isError: true, content: [{ type: "text" as const, text: message }] };
      }
    });
  }
  return mcp;
}

function barePublicServer(): McpServer {
  return new McpServer(SERVER_INFO, {
    capabilities: { tools: {} },
    instructions: PUBLIC_INSTRUCTIONS,
  });
}

/**
 * The full registry, sorted so two callers cannot observe a different order.
 * Handlers refuse without touching the database. They are not reachable:
 * tools/call is not a public method, so the request is rejected before this
 * server is connected.
 */
function catalogServer(): McpServer {
  const mcp = new McpServer(SERVER_INFO, {
    capabilities: { tools: {} },
    instructions: PUBLIC_INSTRUCTIONS,
  });
  const defs = [...allActions()].sort((a, b) => a.name.localeCompare(b.name));
  for (const def of defs) {
    mcp.registerTool(def.name, toolConfig(def), async () => ({
      isError: true,
      content: [{ type: "text" as const, text: "unauthorized: Missing or invalid Bearer token" }],
    }));
  }
  return mcp;
}

function publicServerFor(body: unknown): McpServer {
  const methods = rpcMethods(body) ?? [];
  return methods.includes("tools/list") ? catalogServer() : barePublicServer();
}

/**
 * Stateless on purpose. `sessionIdGenerator: undefined` makes the SDK skip
 * session ids entirely: the response carries no `mcp-session-id`, a presented
 * id is not looked up, and the transport refuses to be reused. The server
 * object is discarded with the request, so nothing a later call could present
 * was stored.
 */
async function serveStateless(req: Request, res: Response, server: McpServer): Promise<void> {
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  await server.connect(transport);
  try {
    await transport.handleRequest(req, res, req.body);
  } finally {
    transport.close().catch(() => {});
  }
}

function unauthorized(req: Request, res: Response) {
  res.setHeader("WWW-Authenticate", wwwAuthenticate(baseUrl(req)));
  return res.status(401).json({ jsonrpc: "2.0", error: { code: -32001, message: "Missing or invalid Bearer token" }, id: null });
}

/**
 * express-rate-limit answers an over-limit request itself and does not call next.
 * Resolve false once that response has been sent, true when the request may proceed.
 */
function allow(limiter: RateLimitRequestHandler, req: Request, res: Response): Promise<boolean> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const settle = (value: boolean) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    res.once("finish", () => settle(false));
    limiter(req, res, (err?: unknown) => {
      if (err) {
        if (!settled) {
          settled = true;
          reject(err);
        }
        return;
      }
      settle(!res.headersSent);
    });
  });
}

export interface McpOptions {
  /** Unauthenticated requests per IP per minute. Defaults to MCP_PUBLIC_LIMIT_PER_MINUTE. */
  publicMaxPerMinute?: number;
}

export function registerMcp(app: Express, options: McpOptions = {}) {
  const publicLimiter = mcpPublicLimiter(options.publicMaxPerMinute);
  /**
   * Browser-based MCP clients fetch this endpoint straight from a page, so the
   * preflight has to be answered and the response has to name `WWW-Authenticate` as
   * a readable header — that is how a connector discovers it must go and get a token
   * (see server/oauth/routes.ts for the rest of that dance).
   */
  app.options("/mcp", (_req: Request, res: Response) => {
    corsHeaders(res, "POST, GET, DELETE, OPTIONS");
    res.status(204).end();
  });

  // No SSE session and no DELETE-to-close. Both would be a place to keep state.
  const refuseSession = async (req: Request, res: Response) => {
    corsHeaders(res, "POST, GET, DELETE, OPTIONS");
    const auth = await verifyApiToken(req.header("Authorization"));
    if (!auth) {
      if (!(await allow(publicLimiter, req, res))) return;
      return unauthorized(req, res);
    }
    return res.status(405).json({
      jsonrpc: "2.0",
      error: { code: -32601, message: "PTD MCP is stateless. Send JSON-RPC with POST." },
      id: null,
    });
  };
  app.get("/mcp", refuseSession);
  app.delete("/mcp", refuseSession);

  app.post("/mcp", async (req: Request, res: Response) => {
    corsHeaders(res, "POST, GET, DELETE, OPTIONS");
    const auth = await verifyApiToken(req.header("Authorization"));
    if (!auth) {
      if (!(await allow(publicLimiter, req, res))) return;
      // A batch is public only when every message is. One tools/call beside a
      // tools/list is rejected here, before any handler runs.
      if (!isPublicMcpBody(req.body)) return unauthorized(req, res);
      await serveStateless(req, res, publicServerFor(req.body));
      return;
    }
    const [m] = await db.select({ role: memberships.role }).from(memberships)
      .where(and(eq(memberships.userId, auth.user.id), eq(memberships.orgId, auth.orgId))).limit(1);
    if (!m) return res.status(403).json({ jsonrpc: "2.0", error: { code: -32002, message: "Token's organization membership no longer exists" }, id: null });
    const ctx: ActionContext = {
      userId: auth.user.id, email: auth.user.email, displayName: auth.user.displayName,
      orgId: auth.orgId, role: (isRole(m.role) ? m.role : "member") as Role, authType: "agent", via: "mcp",
    };
    await serveStateless(req, res, buildMcpForContext(ctx));
  });
}
