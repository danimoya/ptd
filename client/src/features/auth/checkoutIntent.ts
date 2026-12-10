/**
 * The plan a visitor picked on the pricing page, carried through sign-in.
 *
 * The query string is enough for a password sign-in. An OIDC round trip leaves
 * the browser and comes back to `/auth?oidc=…`, which does not keep `plan` and
 * `interval`, so the same choice is also written to sessionStorage before the
 * provider redirect and read when the session lands.
 */

export const CHECKOUT_INTENT_KEY = "ptd.checkout.buy";

const PLANS = new Set(["team", "business"]);
const INTERVALS = new Set(["month", "year"]);

export function checkoutBuy(plan: string | null | undefined, interval: string | null | undefined): string | null {
  if (!plan || !interval || !PLANS.has(plan) || !INTERVALS.has(interval)) return null;
  return `${plan}:${interval}`;
}

/** Where Checkout should open, when the visitor chose a paid plan. */
export function checkoutPath(buy: string): string {
  return `/org/billing?tab=billing&buy=${buy}`;
}

export function rememberCheckoutIntent(plan: string | null | undefined, interval: string | null | undefined): void {
  const buy = checkoutBuy(plan, interval);
  if (!buy) return;
  try {
    sessionStorage.setItem(CHECKOUT_INTENT_KEY, buy);
  } catch {
    // Private mode: the query string still carries the choice for a password sign-in,
    // and the OIDC start URL carries it as redirectTo.
  }
}

export function readCheckoutIntent(): string | null {
  try {
    const raw = sessionStorage.getItem(CHECKOUT_INTENT_KEY);
    if (!raw) return null;
    const [plan, interval] = raw.split(":");
    return checkoutBuy(plan, interval);
  } catch {
    return null;
  }
}

export function clearCheckoutIntent(): void {
  try {
    sessionStorage.removeItem(CHECKOUT_INTENT_KEY);
  } catch {
    // Nothing stored, nothing to drop.
  }
}

/** A redirectTo that is our own billing URL, and only that. Anything else is ignored. */
export function buyFromRedirect(redirectTo: string | null | undefined): string | null {
  if (!redirectTo || !redirectTo.startsWith("/org/billing")) return null;
  try {
    const url = new URL(redirectTo, "https://ptd.local");
    if (url.pathname !== "/org/billing") return null;
    const buy = url.searchParams.get("buy");
    if (!buy) return null;
    const [plan, interval] = buy.split(":");
    return checkoutBuy(plan, interval);
  } catch {
    return null;
  }
}

/**
 * Where a finished sign-in lands.
 *
 * An invitation joins someone else's organization, so it wins over a plan the
 * visitor had picked. Otherwise team/business — from the query string, else
 * from the OIDC redirectTo, else from sessionStorage — opens checkout.
 */
export function pathAfterAuth(input: {
  plan?: string | null;
  interval?: string | null;
  redirectTo?: string | null;
  invited?: boolean;
}): string {
  if (input.invited) {
    clearCheckoutIntent();
    return "/";
  }
  const buy = checkoutBuy(input.plan, input.interval) ?? buyFromRedirect(input.redirectTo) ?? readCheckoutIntent();
  clearCheckoutIntent();
  return buy ? checkoutPath(buy) : "/";
}
