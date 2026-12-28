// Emails the store owner about a new order. The database trigger in
// 20261227000000_notify_new_orders.sql calls it, so it has no user session.
// It is safe without one: it only accepts an order id, always writes to the
// store's own inbox, and sends at most one email per recent order.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { type InlineImage, sendSmtpEmail } from "../_shared/smtp.ts";

const ADMIN_URL = "https://www.jovastoreec.com/admin#pedidos";
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Order = {
  order_sequence: number;
  total: number;
  shipping_cost: number | null;
  customer_name: string | null;
  customer_phone: string | null;
  receipt_path: string | null;
};

const RECEIPT_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

type OrderItem = { product_name: string; quantity: number; subtotal: number };

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function money(value: number | null) {
  return `$${Number(value ?? 0).toFixed(2)}`;
}

/** Photo of the payment receipt. Without it, the email is still sent. */
async function loadReceipt(
  supabase: SupabaseClient,
  receiptPath: string | null,
  orderNumber: string
): Promise<InlineImage | undefined> {
  if (!receiptPath) return undefined;

  const { data, error } = await supabase.storage
    .from("order-receipts")
    .download(receiptPath);
  const extension = data && RECEIPT_EXTENSIONS[data.type];
  if (error || !extension) {
    console.error("No se pudo leer el comprobante:", error?.message ?? data?.type);
    return undefined;
  }

  return {
    contentId: "comprobante",
    contentType: data.type,
    fileName: `comprobante-${orderNumber}.${extension}`,
    bytes: new Uint8Array(await data.arrayBuffer()),
  };
}

function newOrderEmailHtml(
  orderNumber: string,
  order: Order,
  items: OrderItem[],
  hasPhoto: boolean
) {
  const receipt = hasPhoto
    ? "<p><strong>Comprobante de pago:</strong></p>" +
      '<img src="cid:comprobante" alt="Foto del comprobante de pago" style="display:block;width:100%;max-width:420px;height:auto;border:1px solid #e5ddec;border-radius:9px">' +
      "<p>Revisa en tu banco que el dinero haya llegado antes de aprobar el pedido.</p>"
    : `<p><strong>Comprobante de pago:</strong> ${
        order.receipt_path ? "ábrelo desde el panel" : "no lo envió"
      }</p>`;
  const rows = items
    .map(
      (item) =>
        '<tr><td style="padding:8px 0;border-bottom:1px solid #e5ddec">' +
        `${escapeHtml(item.product_name)} × ${item.quantity}</td>` +
        '<td style="padding:8px 0;border-bottom:1px solid #e5ddec;text-align:right">' +
        `${money(item.subtotal)}</td></tr>`
    )
    .join("");

  return (
    '<div style="font-family:Arial,sans-serif;color:#17131d;line-height:1.6;max-width:560px">' +
    `<h2 style="color:#4b2377">Nuevo pedido ${orderNumber}</h2>` +
    `<p><strong>Cliente:</strong> ${escapeHtml(order.customer_name ?? "Sin nombre")}<br>` +
    `<strong>Teléfono:</strong> ${escapeHtml(order.customer_phone ?? "Sin teléfono")}</p>` +
    `<table role="presentation" style="width:100%;border-collapse:collapse"><tbody>${rows}</tbody></table>` +
    `<p>Envío: ${money(order.shipping_cost)}<br>` +
    `<strong style="font-size:18px">Total: ${money(order.total)}</strong></p>` +
    receipt +
    `<p><a href="${ADMIN_URL}" style="display:inline-block;padding:12px 18px;border-radius:9px;background:#4b2377;color:#ffffff;text-decoration:none">Ver en el panel</a></p></div>`
  );
}

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return Response.json({ error: "Método no permitido." }, { status: 405 });
  }

  const body = await request.json().catch(() => null);
  const orderId = body?.order_id;
  if (typeof orderId !== "string" || !UUID_PATTERN.test(orderId)) {
    return Response.json({ error: "El pedido no es válido." }, { status: 400 });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const recipient =
    Deno.env.get("ORDER_NOTIFICATION_EMAIL") ?? Deno.env.get("WELCOME_SMTP_USER");
  if (!supabaseUrl || !serviceRoleKey || !recipient) {
    console.error("Falta configuración para avisar de pedidos nuevos.");
    return Response.json({ error: "Falta configuración." }, { status: 500 });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Claiming the order in one update prevents duplicate emails.
  const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { data: order, error: orderError } = await supabase
    .from("orders")
    .update({ admin_notified_at: new Date().toISOString() })
    .eq("id", orderId)
    .is("admin_notified_at", null)
    .gte("created_at", oneDayAgo)
    .select(
      "order_sequence,total,shipping_cost,customer_name,customer_phone,receipt_path"
    )
    .maybeSingle();
  if (orderError) {
    console.error("No se pudo leer el pedido:", orderError.message);
    return Response.json({ error: "No se pudo leer el pedido." }, { status: 500 });
  }
  if (!order) return Response.json({ sent: false });

  try {
    const { data: items, error: itemsError } = await supabase
      .from("order_items")
      .select("product_name,quantity,subtotal")
      .eq("order_id", orderId);
    if (itemsError) throw new Error(itemsError.message);

    const orderNumber = `JV${String(order.order_sequence).padStart(4, "0")}`;
    const image = await loadReceipt(supabase, order.receipt_path, orderNumber);
    await sendSmtpEmail({
      recipient,
      subject: `Nuevo pedido ${orderNumber}: ${money(order.total)}`,
      html: newOrderEmailHtml(orderNumber, order, items ?? [], Boolean(image)),
      image,
    });
  } catch (error) {
    console.error(
      "No se pudo avisar del pedido nuevo:",
      error instanceof Error ? error.message : "Error desconocido."
    );
    // Release the order so the notification can be sent again.
    await supabase
      .from("orders")
      .update({ admin_notified_at: null })
      .eq("id", orderId);
    return Response.json({ error: "No se pudo enviar el aviso." }, { status: 502 });
  }

  return Response.json({ sent: true });
});
