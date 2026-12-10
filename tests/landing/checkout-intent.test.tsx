import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { checkoutBuy, pathAfterAuth, CHECKOUT_INTENT_KEY, rememberCheckoutIntent } from "../../client/src/features/auth/checkoutIntent";
import Auth from "../../client/src/pages/Auth";

describe("pathAfterAuth", () => {
  beforeEach(() => sessionStorage.clear());

  it("opens checkout for a paid plan and interval, and ignores anything else", () => {
    expect(checkoutBuy("team", "month")).toBe("team:month");
    expect(checkoutBuy("business", "year")).toBe("business:year");
    expect(checkoutBuy("free", "month")).toBeNull();
    expect(checkoutBuy("team", "week")).toBeNull();
    expect(pathAfterAuth({ plan: "team", interval: "year" })).toBe("/org/billing?tab=billing&buy=team:year");
    expect(pathAfterAuth({ plan: "nope", interval: "month" })).toBe("/");
  });

  it("lets an invitation win over a plan the visitor had picked", () => {
    rememberCheckoutIntent("business", "month");
    expect(pathAfterAuth({ plan: "business", interval: "month", invited: true })).toBe("/");
    expect(sessionStorage.getItem(CHECKOUT_INTENT_KEY)).toBeNull();
  });

  it("reads the choice stored before an OIDC round trip, then forgets it", () => {
    rememberCheckoutIntent("business", "year");
    expect(pathAfterAuth({})).toBe("/org/billing?tab=billing&buy=business:year");
    expect(sessionStorage.getItem(CHECKOUT_INTENT_KEY)).toBeNull();
    expect(pathAfterAuth({})).toBe("/");
  });

  it("accepts the same choice when OIDC echoes it back as redirectTo", () => {
    expect(pathAfterAuth({ redirectTo: "/org/billing?tab=billing&buy=team:month" })).toBe(
      "/org/billing?tab=billing&buy=team:month",
    );
    expect(pathAfterAuth({ redirectTo: "https://evil.example/org/billing?buy=team:month" })).toBe("/");
    expect(pathAfterAuth({ redirectTo: "/welcome" })).toBe("/");
  });
});

describe("Auth carries the plan into the provider link", () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/api/auth/providers")) {
          return {
            ok: true,
            json: async () => ({ providers: [{ provider: "github", label: "GitHub", startUrl: "/api/auth/oidc/github/start" }] }),
          } as Response;
        }
        return { ok: false, status: 404, json: async () => ({}) } as Response;
      }),
    );
  });

  it("puts the chosen plan on the OIDC start URL and in sessionStorage", async () => {
    render(
      <MemoryRouter initialEntries={["/auth?mode=register&plan=business&interval=year"]}>
        <Auth />
      </MemoryRouter>,
    );
    const link = await screen.findByTestId("oidc-github");
    const href = link.getAttribute("href") ?? "";
    expect(href).toContain("/api/auth/oidc/github/start?");
    expect(decodeURIComponent(href)).toContain("redirectTo=/org/billing?tab=billing&buy=business:year");
    expect(sessionStorage.getItem(CHECKOUT_INTENT_KEY)).toBe("business:year");
  });

  it("does not carry a plan when the visitor is accepting an invitation", async () => {
    rememberCheckoutIntent("team", "month");
    render(
      <MemoryRouter initialEntries={["/auth?mode=register&plan=team&interval=month&invite=abc"]}>
        <Auth />
      </MemoryRouter>,
    );
    const link = await screen.findByTestId("oidc-github");
    expect(link.getAttribute("href") ?? "").not.toContain("redirectTo");
    expect(link.getAttribute("href") ?? "").toContain("inviteToken=abc");
    expect(sessionStorage.getItem(CHECKOUT_INTENT_KEY)).toBeNull();
  });
});
