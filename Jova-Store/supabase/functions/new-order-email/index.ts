// Emails the store owner about a new order. The database trigger in
// 20261227000000_notify_new_orders.sql calls it, so it has no user session.
// It is safe without one: it only accepts an order id, always writes to the
// store's own addresses, and sends at most one email per recent order.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import {
  type EmailPhotos,
  escapeHtml,
  formatOrderNumber,
  loadEmailPhotos,
  money,
  ORDER_ITEM_COLUMNS,
  type OrderItem,
  orderItemsHtml,
  UUID_PATTERN,
} from "../_shared/order-email.ts";
import { getOwnerEmails } from "../_shared/owner-emails.ts";
import { type InlineImage, sendSmtpEmail } from "../_shared/smtp.ts";

const ADMIN_URL = "https://www.jovastoreec.com/admin#pedidos";

type Order = {
  order_sequence: number;
  total: number;
  shipping_cost: number | null;
  customer_name: string | null;
  customer_phone: string | null;
  receipt_path: string | null;
  source: string;
};

const RECEIPT_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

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
  photos: EmailPhotos,
  hasReceipt: boolean
) {
  const fromChat = order.source === "whatsapp" && !order.receipt_path;
  const receipt = hasReceipt
    ? "<p><strong>Comprobante de pago:</strong></p>" +
      '<img src="cid:comprobante" alt="Foto del comprobante de pago" style="display:block;width:100%;max-width:420px;height:auto;border:1px solid #e5ddec;border-radius:9px">' +
      "<p>Revisa en tu banco que el dinero haya llegado antes de aprobar el pedido.</p>"
    : fromChat
      ? `<p style="padding:14px 16px;border-radius:10px;background:#e9dff4"><strong>Pedido por WhatsApp.</strong> El cliente te enviará sus datos y el comprobante en el chat. Busca el pedido ${orderNumber}, completa los datos en el panel y confírmalo.</p>`
      : `<p><strong>Comprobante de pago:</strong> ${
        order.receipt_path ? "ábrelo desde el panel" : "no lo envió"
      }</p>`;
  return (
    '<div style="font-family:Arial,sans-serif;color:#17131d;line-height:1.6;max-width:560px">' +
    `<h2 style="color:#4b2377">Nuevo pedido ${orderNumber}${fromChat ? " por WhatsApp" : ""}</h2>` +
    `<p><strong>Cliente:</strong> ${escapeHtml(order.customer_name ?? "Sin nombre")}<br>` +
    `<strong>Teléfono:</strong> ${escapeHtml(order.customer_phone ?? "Sin teléfono")}</p>` +
    orderItemsHtml(items, photos) +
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
  const recipients = getOwnerEmails();
  if (!supabaseUrl || !serviceRoleKey || recipients.length === 0) {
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
      "order_sequence,total,shipping_cost,customer_name,customer_phone,receipt_path,source"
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
      .select(ORDER_ITEM_COLUMNS)
      .eq("order_id", orderId);
    if (itemsError) throw new Error(itemsError.message);

    const orderNumber = formatOrderNumber(order.order_sequence);
    const [receipt, photos] = await Promise.all([
      loadReceipt(supabase, order.receipt_path, orderNumber),
      loadEmailPhotos((items ?? []).map((item) => item.image_url)),
    ]);
    const email = {
      subject: `Nuevo pedido ${orderNumber}: ${money(order.total)}`,
      html: newOrderEmailHtml(
        orderNumber,
        order,
        items ?? [],
        photos,
        Boolean(receipt)
      ),
      images: [...photos.values(), ...(receipt ? [receipt] : [])],
    };
    let sent = 0;
    let lastError: unknown;
    for (const recipient of recipients) {
      try {
        await sendSmtpEmail({ recipient, ...email });
        sent += 1;
      } catch (error) {
        lastError = error;
        console.error(
          "No se pudo avisar a una de las direcciones:",
          error instanceof Error ? error.message : "Error desconocido."
        );
      }
    }
    // With one delivered, trying again would repeat that email.
    if (sent === 0) throw lastError;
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
