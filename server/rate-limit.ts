import rateLimit from "express-rate-limit";

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many attempts. Try again later." },
});

export const heavyLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests. Please slow down." },
});

export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests. Please slow down." },
});

/**
 * Unauthenticated `/mcp` traffic, per client IP. Authenticated calls do not
 * count: a signed-in agent must not be starved by an anonymous catalog scan.
 * 60/minute is enough for a client to connect and list tools, and small enough
 * that the public catalog cannot be used as an open relay.
 */
export const MCP_PUBLIC_LIMIT_PER_MINUTE = 60;

export function mcpPublicLimiter(max = MCP_PUBLIC_LIMIT_PER_MINUTE) {
  return rateLimit({
    windowMs: 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      jsonrpc: "2.0",
      error: { code: -32029, message: "Too many unauthenticated MCP requests. Try again later." },
      id: null,
    },
  });
}
