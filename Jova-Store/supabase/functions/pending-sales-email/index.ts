// Emails the store owner the sales that are still to be ordered. The daily
// schedule in 20261229060000_daily_pending_sales_email.sql calls it, so it has
// no user session. It is safe without one: it takes no data, only writes to
// the store's own addresses, and sends each one a single email per day.
import { createClient } from "npm:@supabase/supabase-js@2";
import { escapeHtml, money, STORE_URL } from "../_shared/order-email.ts";
import { sendSmtpEmail } from "../_shared/smtp.ts";

type PendingSale = {
  sale_date: string;
  customer_name: string;
  product: string;
  detail: string;
  store: string;
  quantity: number;
  price: number;
  note: string;
  quotes: { quote_number: number } | null;
};

const TIME_ZONE = "America/Guayaquil";
const NO_STORE = "Sin tienda anotada";

/** Today in Ecuador, as 2026-12-29. */
function getToday() {
  return new Date().toLocaleDateString("en-CA", { timeZone: TIME_ZONE });
}

function describeAge(date: string, today: string) {
  const days = Math.round(
    (Date.parse(today) - Date.parse(date)) / (24 * 60 * 60 * 1000)
  );
  if (days <= 0) return "anotado hoy";
  return days === 1 ? "anotado ayer" : `anotado hace ${days} días`;
}

function countProducts(sales: PendingSale[]) {
  const count = sales.reduce((sum, sale) => sum + sale.quantity, 0);
  return `${count} ${count === 1 ? "producto" : "productos"}`;
}

const getTotal = (sales: PendingSale[]) =>
  sales.reduce((sum, sale) => sum + sale.price * sale.quantity, 0);

/** The products go together by store, because they are bought together. */
function groupByStore(sales: PendingSale[]) {
  const groups = new Map<string, { name: string; sales: PendingSale[] }>();
  for (const sale of sales) {
    const name = sale.store.trim() || NO_STORE;
    const key = name.toLowerCase();
    const group = groups.get(key);
    if (group) group.sales.push(sale);
    else groups.set(key, { name, sales: [sale] });
  }
  return [...groups.values()].sort(
    (a, b) =>
      Number(a.name === NO_STORE) - Number(b.name === NO_STORE) ||
      a.name.localeCompare(b.name, "es")
  );
}

function pendingSalesHtml(sales: PendingSale[], today: string) {
  const cell = "padding:10px 12px;border-bottom:1px solid #f0dfa0;vertical-align:top";
  const groups = groupByStore(sales)
    .map(({ name, sales: storeSales }) => {
      const rows = storeSales
        .map((sale) => {
          const details = [
            sale.customer_name,
            sale.quotes &&
              `Proforma PF${String(sale.quotes.quote_number).padStart(4, "0")}`,
            describeAge(sale.sale_date, today),
          ].filter(Boolean);
          return (
            `<tr><td style="${cell}"><strong>${sale.quantity} × ${escapeHtml(sale.product)}</strong>` +
            (sale.detail ? ` · ${escapeHtml(sale.detail)}` : "") +
            `<br><span style="color:#5d5566;font-size:14px">${escapeHtml(details.join(" · "))}</span>` +
            (sale.note
              ? `<br><span style="color:#5d5566;font-size:14px">Nota: ${escapeHtml(sale.note)}</span>`
              : "") +
            `</td><td style="${cell};text-align:right;white-space:nowrap">${money(sale.price * sale.quantity)}</td></tr>`
          );
        })
        .join("");
      return (
        `<h3 style="margin:22px 0 8px;color:#35154f">${escapeHtml(name)} · ${countProducts(storeSales)}</h3>` +
        `<table role="presentation" style="width:100%;border-collapse:collapse;border-left:5px solid #e0a800;background:#fff9e3"><tbody>${rows}</tbody></table>`
      );
    })
    .join("");

  return (
    '<div style="font-family:Arial,sans-serif;color:#17131d;line-height:1.5;max-width:560px">' +
    `<h2 style="color:#4b2377">Te falta por pedir: ${countProducts(sales)}</h2>` +
    "<p>Esto es lo que vendiste bajo pedido y todavía no has marcado como pedido.</p>" +
    groups +
    `<p style="margin-top:20px;font-size:18px"><strong>Total vendido: ${money(getTotal(sales))}</strong></p>` +
    "<p>Cuando pidas algo, toca <strong>Ya lo pedí</strong> en el panel y dejará de salir en este correo.</p>" +
    `<p><a href="${STORE_URL}/admin#ventas" style="display:inline-block;padding:12px 18px;border-radius:9px;background:#4b2377;color:#ffffff;text-decoration:none">Abrir Ventas</a></p></div>`
  );
}

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return Response.json({ error: "Método no permitido." }, { status: 405 });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  // The other addresses are a secret, because this code is public.
  const recipients = [
    ...new Set(
      [
        Deno.env.get("ORDER_NOTIFICATION_EMAIL") ??
          Deno.env.get("WELCOME_SMTP_USER") ??
          "",
        ...(Deno.env.get("PENDING_SALES_EXTRA_EMAILS") ?? "").split(","),
      ]
        .map((email) => email.trim().toLowerCase())
        .filter(Boolean)
    ),
  ];
  if (!supabaseUrl || !serviceRoleKey || recipients.length === 0) {
    console.error("Falta configuración para avisar de lo que falta por pedir.");
    return Response.json({ error: "Falta configuración." }, { status: 500 });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await supabase
    .from("request_sales")
    .select(
      "sale_date,customer_name,product,detail,store,quantity,price,note,quotes(quote_number)"
    )
    .eq("status", "por_pedir")
    .order("sale_date")
    .order("created_at");
  if (error) {
    console.error("No se pudieron leer las ventas:", error.message);
    return Response.json({ error: "No se pudieron leer las ventas." }, { status: 500 });
  }
  const sales = (data ?? []) as unknown as PendingSale[];
  if (sales.length === 0) return Response.json({ sent: 0 });

  const today = getToday();
  let sent = 0;
  let failed = 0;
  for (const recipient of recipients) {
    const day = { sent_on: today, recipient };
    // Saving the day first prevents duplicate emails.
    const { error: claimError } = await supabase
      .from("pending_sales_emails")
      .insert(day);
    if (claimError?.code === "23505") continue;

    try {
      if (claimError) throw new Error(claimError.message);
      await sendSmtpEmail({
        recipient,
        subject: `Te falta por pedir: ${countProducts(sales)}`,
        html: pendingSalesHtml(sales, today),
      });
      sent += 1;
    } catch (error) {
      failed += 1;
      console.error(
        "No se pudo enviar lo que falta por pedir:",
        error instanceof Error ? error.message : "Error desconocido."
      );
      // The next call of the day tries again.
      await supabase.from("pending_sales_emails").delete().match(day);
    }
  }

  return Response.json({ sent, failed }, { status: failed > 0 ? 502 : 200 });
});
