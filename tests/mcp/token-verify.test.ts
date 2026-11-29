/**
 * `verifyApiToken` is what `/mcp` trusts. A malformed, revoked or expired token
 * comes back null, and null does not touch lastUsedAt — so a failed probe cannot
 * mark a real token as recently used.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  selects: 0,
  updates: 0,
  row: null as null | { revokedAt: Date | null; expiresAt: Date | null; userId: number },
}));

vi.mock("../../db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: async () => {
            state.selects += 1;
            return state.row ? [state.row] : [];
          },
        }),
      }),
    }),
    update: () => {
      state.updates += 1;
      return { set: () => ({ where: async () => [] }) };
    },
  },
}));

import { verifyApiToken } from "../../server/tokens";

const WELL_FORMED = `Bearer ptd_${"ab".repeat(20)}`;

beforeEach(() => {
  state.selects = 0;
  state.updates = 0;
  state.row = null;
});

describe("verifyApiToken rejects without creating a usable credential", () => {
  it("does not query for a missing or malformed header", async () => {
    expect(await verifyApiToken(undefined)).toBeNull();
    expect(await verifyApiToken("Bearer nope")).toBeNull();
    expect(await verifyApiToken("Bearer ptd_short")).toBeNull();
    expect(await verifyApiToken("Basic ptd_" + "ab".repeat(20))).toBeNull();
    expect(state.selects).toBe(0);
    expect(state.updates).toBe(0);
  });

  it("returns null for an expired token and does not record lastUsedAt", async () => {
    state.row = { revokedAt: null, expiresAt: new Date("2000-01-01T00:00:00.000Z"), userId: 1 };
    expect(await verifyApiToken(WELL_FORMED)).toBeNull();
    expect(state.selects).toBe(1);
    expect(state.updates).toBe(0);
  });

  it("returns null for a revoked token and does not record lastUsedAt", async () => {
    state.row = { revokedAt: new Date(), expiresAt: null, userId: 1 };
    expect(await verifyApiToken(WELL_FORMED)).toBeNull();
    expect(state.selects).toBe(1);
    expect(state.updates).toBe(0);
  });
});
