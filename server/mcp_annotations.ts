/**
 * MCP ToolAnnotations for every action in the registry.
 *
 * These are hints for clients. They are not a security boundary: calling a tool
 * still requires a credential, and the registry still enforces the role.
 *
 *   readOnlyHint     — the handler does not change PTD or anything outside it.
 *   destructiveHint  — it deletes a record, voids a document, revokes a credential,
 *                      or clears data. Only set when readOnlyHint is false.
 *   idempotentHint   — repeating the same arguments does not create a second card,
 *                      timer, invoice, email or charge. A retry of a lost response
 *                      is safe. Reads are idempotent.
 *   openWorldHint    — the handler talks to something outside this deployment
 *                      (Stripe, GitHub, Slack, Teams, Telegram, an AI provider,
 *                      a customer webhook, SMTP). Storing a third-party key is
 *                      not itself an outbound call; the tool that uses the key is.
 *
 * A tool that *can* write (task.suggest_priority with apply:true) is not
 * read-only, even though the default call only proposes. billing.status is not
 * read-only: it refreshes the stored subscription from Stripe. ical.url,
 * org.export and audit.export are not read-only: they mint a credential or
 * write an audit row.
 *
 * Every action name appears in exactly one group. `assertAnnotationsComplete`
 * refuses to boot when the registry and this file disagree.
 */
export interface McpToolAnnotations {
  readOnlyHint: boolean;
  destructiveHint: boolean;
  idempotentHint: boolean;
  openWorldHint: boolean;
}

const READ: McpToolAnnotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const SET: McpToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const CREATE: McpToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
const DESTROY: McpToolAnnotations = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false };

/** Closed-world reads. No writes, no third party. */
const READ_CLOSED = [
  "whoami", "org.members", "identity.list", "account.security", "org.security",
  "task.list", "task.get", "task.history", "task.comment_list", "task.attachment_list",
  "task.recur_list", "task.custom_values", "task.totals",
  "stream.list", "stream.totals", "stream.systemic",
  "critical_path", "blocked_tasks", "tasks_by_assignee", "upcoming_due",
  "field.list", "template.list", "customer.list", "customer.goals",
  "app.list", "app.get", "app.stats", "next_task", "tasks.query", "stats",
  "webhook.list", "import.preview", "import.history",
  "time_entry.current", "time_entry.list", "time_entry.pending", "today_summary",
  "oauth.clients", "oauth.my_grants",
  "slack.status", "github.status", "github.list_mappings", "telegram.status", "teams.status",
  "report.range", "report.compare", "report.search", "insights.patterns", "insights.summary",
  "invoice.preview", "invoice.list", "invoice.contractor_preview", "invoice.contractor_list", "invoice.recipients",
  "member.billing", "billing.contractors",
  "hybrid.summary", "digest.preview",
  "ai.status", "ai.usage",
  "usage.price", "usage.summary", "usage.providers", "usage.reconciliations", "budget.check",
  "audit.list", "telemetry.status",
] as const;

/**
 * Sets state. The same arguments a second time do not add a record.
 * Includes find-or-create, and connect/set tools that only store a secret locally.
 */
const SET_STATE = [
  "task.complete", "task.find_or_create", "task.update", "task.schedule",
  "task.set_dependencies", "task.set_assignee", "task.set_priority", "task.recur_set", "task.set_custom",
  "stream.rename", "stream.update", "stream.move_tasks", "stream.attach_app", "stream.set_budget",
  "field.update", "app.update", "customer.update",
  "time_entry.stop", "time_entry.update", "time_entry.submit", "time_entry.approve", "time_entry.reject", "time_entry.attest",
  "member.set_billing", "org.set_security", "slack.set_channel", "github.map_stream",
  "teams.connect", "ai.connect", "usage.connect_provider", "telemetry.set",
] as const;

/** Creates something new on every call: a card, a timer, a code, an email-less export token. */
const CREATES = [
  "task.create", "task.comment_add", "stream.create", "field.create",
  "time_entry.start", "time_entry.log_past", "time_entry.switch_break",
  "template.create", "customer.create", "app.create", "webhook.create",
  "import.commit", "invoice.generate", "invoice.contractor_generate",
  "slack.link_code", "telegram.link_code", "teams.link_code",
  "ical.url", "org.export", "audit.export",
] as const;

/**
 * Deletes, voids, revokes, archives, unschedules, detaches or disconnects.
 * Disconnect and unmap drop PTD's copy of an integration; they do not call the
 * third party, so they stay closed-world. Repeating them does not delete more.
 */
const DESTROYS = [
  "task.unschedule", "task.delete", "task.comment_delete", "task.attachment_delete",
  "stream.detach_app", "field.archive",
  "time_entry.delete", "template.delete", "customer.delete", "webhook.delete",
  "oauth.revoke_client", "oauth.revoke_grant",
  "slack.unlink", "slack.disconnect",
  "github.unmap_stream", "github.disconnect",
  "telegram.unlink", "telegram.disconnect",
  "teams.unlink", "teams.disconnect",
  "invoice.void", "invoice.unshare",
  "ai.disconnect", "usage.disconnect_provider", "identity.unlink", "org.delete",
] as const;

/**
 * Talks to a system outside this deployment. Flags differ per tool, so each
 * one is written out rather than inherited from a prefix.
 */
const OPEN_WORLD: Record<string, McpToolAnnotations> = {
  // Refreshes the stored subscription from Stripe.
  "billing.status": { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  "billing.checkout": { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  "billing.change_plan": { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  "billing.portal": { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  "billing.sync": { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  // Posts to a URL or a chat the organization configured.
  "webhook.test": { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  "slack.test": { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  "slack.check_budgets": { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  // Pulls issues and upserts cards. A second run with the same mapping changes nothing.
  "github.sync_now": { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  "telegram.register_webhook": { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  "telegram.webhook_info": { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  // Sends a letter.
  "invitation.resend": { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  "invoice.share": { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  // Calls a model. apply:true can write a score, so the tool is not read-only.
  "task.suggest_priority": { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  "task.suggest_priority_batch": { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  "usage.reconcile": { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  "telemetry.ping": { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
};

const ANNOTATIONS = new Map<string, McpToolAnnotations>();

function add(names: readonly string[], ann: McpToolAnnotations): void {
  for (const name of names) {
    if (ANNOTATIONS.has(name) || name in OPEN_WORLD) throw new Error(`Duplicate MCP annotation: ${name}`);
    ANNOTATIONS.set(name, ann);
  }
}

add(READ_CLOSED, READ);
add(SET_STATE, SET);
add(CREATES, CREATE);
add(DESTROYS, DESTROY);
for (const [name, ann] of Object.entries(OPEN_WORLD)) {
  if (ANNOTATIONS.has(name)) throw new Error(`Duplicate MCP annotation: ${name}`);
  ANNOTATIONS.set(name, ann);
}

export function annotationsFor(name: string): McpToolAnnotations {
  const found = ANNOTATIONS.get(name);
  if (!found) throw new Error(`No MCP annotations for ${name}`);
  return { ...found };
}

/** Throws when the registry gains or loses an action this file does not classify. */
export function assertAnnotationsComplete(names: readonly string[]): void {
  const known = new Set(ANNOTATIONS.keys());
  const missing = names.filter((name) => !known.has(name));
  const extra = [...known].filter((name) => !names.includes(name));
  if (missing.length === 0 && extra.length === 0) return;
  throw new Error(
    `MCP tool annotations are out of date.\nmissing: ${missing.join(", ") || "—"}\nextra: ${extra.join(", ") || "—"}`,
  );
}
