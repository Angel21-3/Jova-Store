/**
 * Addresses of the store owner, each one once. The extra ones are a secret,
 * separated by commas, because this code is public.
 */
export function getOwnerEmails() {
  const main =
    Deno.env.get("ORDER_NOTIFICATION_EMAIL") ??
    Deno.env.get("WELCOME_SMTP_USER") ??
    "";
  const extra = Deno.env.get("PENDING_SALES_EXTRA_EMAILS") ?? "";
  const emails = [main, ...extra.split(",")]
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  return [...new Set(emails)];
}
