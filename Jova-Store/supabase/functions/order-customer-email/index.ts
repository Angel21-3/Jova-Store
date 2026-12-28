// Tells a customer that their order was received, confirmed or cancelled. The
// database triggers in 20261228050000_email_customers_about_orders.sql call it,
// so it has no user session. It is safe without one: it only accepts an order
// id, writes to the address of the account that placed it, and sends one email
// per status.
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  type EmailPhotos,
  escapeHtml,
  formatOrderNumber,
  loadEmailPhotos,
  LOGO_URL,
  money,
  ORDER_ITEM_COLUMNS,
  type OrderItem,
  orderItemsHtml,
  photoSource,
  STORE_URL,
  UUID_PATTERN,
} from "../_shared/order-email.ts";
import { sendSmtpEmail } from "../_shared/smtp.ts";

const ORDERS_URL = `${STORE_URL}/cuenta?seccion=ordenes`;
const WHATSAPP = "593990343496";

type Order = {
  order_sequence: number;
  total: number;
  shipping_cost: number | null;
  first_name: string | null;
  user_id: string | null;
  rejection_reason: string | null;
};

type Message = {
  subject: (orderNumber: string) => string;
  intro: string;
  note: string;
  button: string;
  url: (orderNumber: string) => string;
};

function whatsappUrl(text: string) {
  return `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(text)}`;
}

/** Other statuses do not send an email. */
const MESSAGES: Record<string, Message> = {
  pendiente: {
    subject: (orderNumber) => `Recibimos tu pedido ${orderNumber}`,
    intro: "¡Gracias por tu compra! Ya tenemos tu pedido.",
    note: "<strong>¿Qué sigue?</strong> Vamos a verificar tu pago. Te avisaremos por correo cuando tu pedido esté confirmado.",
    button: "Ver mi pedido",
    url: () => ORDERS_URL,
  },
  // WhatsApp order without details or receipt yet.
  pendiente_whatsapp: {
    subject: (orderNumber) => `Recibimos tu pedido ${orderNumber}`,
    intro: "¡Gracias por tu pedido! Ya separamos tus productos.",
    note: "<strong>¿Qué falta?</strong> Envíanos por WhatsApp tus datos de envío y la foto de tu comprobante. Te avisaremos por correo cuando tu pedido esté confirmado.",
    button: "Completar por WhatsApp",
    url: (orderNumber) =>
      whatsappUrl(`Hola Jova Store, quiero completar mi pedido ${orderNumber}.`),
  },
  aprobado: {
    subject: (orderNumber) => `Tu pedido ${orderNumber} está confirmado`,
    intro: "¡Buenas noticias! Verificamos tu pago y tu pedido está confirmado.",
    note: "<strong>¿Qué sigue?</strong> Preparamos tu envío por Servientrega. Puedes ver cómo va desde tu cuenta.",
    button: "Ver mi pedido",
    url: () => ORDERS_URL,
  },
  rechazado: {
    subject: (orderNumber) => `Tu pedido ${orderNumber} fue cancelado`,
    intro:
      "Revisamos tu pedido y no pudimos aprobarlo, así que quedó cancelado. No lo enviaremos.",
    note: "<strong>¿Ya hiciste la transferencia?</strong> Escríbenos por WhatsApp con tu comprobante y lo revisamos contigo.",
    button: "Escribir por WhatsApp",
    url: (orderNumber) =>
      whatsappUrl(
        `Hola Jova Store, quiero consultar por mi pedido ${orderNumber}, que fue cancelado.`
      ),
  },
};

function customerEmailHtml(
  message: Message,
  orderNumber: string,
  order: Order,
  items: OrderItem[],
  photos: EmailPhotos
) {
  const name = order.first_name?.trim();
  const reason = order.rejection_reason
    ? `<p style="padding:14px 16px;border-left:4px solid #8b2020;background:#fbeaea"><strong>Motivo:</strong> ${escapeHtml(order.rejection_reason).replaceAll("\n", "<br>")}</p>`
    : "";

  return (
    '<div style="font-family:Arial,sans-serif;color:#17131d;line-height:1.6;max-width:560px;margin:0 auto">' +
    `<p style="text-align:center"><img src="${photoSource(LOGO_URL, photos)}" alt="Jova Store" width="96" height="96" style="border-radius:50%"></p>` +
    `<h2 style="color:#4b2377">${message.subject(orderNumber)}</h2>` +
    `<p>Hola${name ? ` ${escapeHtml(name)}` : ""}. ${message.intro}</p>` +
    reason +
    orderItemsHtml(items, photos) +
    `<p>Envío: ${money(order.shipping_cost)}<br>` +
    `<strong style="font-size:18px">Total: ${money(order.total)}</strong></p>` +
    `<p style="padding:14px 16px;border-radius:10px;background:#e9dff4">${message.note}</p>` +
    `<p><a href="${message.url(orderNumber)}" style="display:inline-block;padding:13px 20px;border-radius:9px;background:#4b2377;color:#ffffff;text-decoration:none;font-weight:bold">${message.button}</a></p>` +
    `<p style="color:#696271;font-size:14px">Jova Store · <a href="${STORE_URL}" style="color:#4b2377">www.jovastoreec.com</a></p></div>`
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
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("Falta configuración para avisar a los clientes.");
    return Response.json({ error: "Falta configuración." }, { status: 500 });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: current, error: statusError } = await supabase
    .from("orders")
    .select("status,source,receipt_path")
    .eq("id", orderId)
    .maybeSingle();
  if (statusError) {
    console.error("No se pudo leer el pedido:", statusError.message);
    return Response.json({ error: "No se pudo leer el pedido." }, { status: 500 });
  }
  const status = current?.status ?? "";
  const messageKey =
    status === "pendiente" &&
    current?.source === "whatsapp" &&
    !current.receipt_path
      ? "pendiente_whatsapp"
      : status;
  const message = Object.hasOwn(MESSAGES, messageKey)
    ? MESSAGES[messageKey]
    : null;
  if (!message) return Response.json({ sent: false });

  // Claiming the status in one update prevents duplicate emails.
  const { data: order, error: orderError } = await supabase
    .from("orders")
    .update({ customer_notified_status: status })
    .eq("id", orderId)
    .eq("status", status)
    .or(
      `customer_notified_status.is.null,customer_notified_status.neq.${status}`
    )
    .select("order_sequence,total,shipping_cost,first_name,user_id,rejection_reason")
    .maybeSingle();
  if (orderError) {
    console.error("No se pudo leer el pedido:", orderError.message);
    return Response.json({ error: "No se pudo leer el pedido." }, { status: 500 });
  }
  if (!order) return Response.json({ sent: false });

  try {
    if (!order.user_id) throw new Error("El pedido no tiene una cuenta.");
    const [account, products] = await Promise.all([
      supabase.auth.admin.getUserById(order.user_id),
      supabase
        .from("order_items")
        .select(ORDER_ITEM_COLUMNS)
        .eq("order_id", orderId),
    ]);
    if (account.error) throw new Error(account.error.message);
    if (products.error) throw new Error(products.error.message);

    const orderNumber = formatOrderNumber(order.order_sequence);
    const items: OrderItem[] = products.data ?? [];
    const photos = await loadEmailPhotos([
      LOGO_URL,
      ...items.map((item) => item.image_url),
    ]);
    await sendSmtpEmail({
      recipient: account.data.user?.email ?? "",
      subject: message.subject(orderNumber),
      html: customerEmailHtml(message, orderNumber, order, items, photos),
      images: [...photos.values()],
    });
  } catch (error) {
    console.error(
      "No se pudo avisar al cliente:",
      error instanceof Error ? error.message : "Error desconocido."
    );
    // Release the status so the notification can be sent again.
    await supabase
      .from("orders")
      .update({ customer_notified_status: null })
      .eq("id", orderId);
    return Response.json({ error: "No se pudo enviar el aviso." }, { status: 502 });
  }

  return Response.json({ sent: true });
});
