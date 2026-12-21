import { createClient } from "npm:@supabase/supabase-js@2";
import { sendSmtpEmail } from "../_shared/smtp.ts";
import {
  escapeHtml,
  getEmailHttpsUrl,
  renderOrderItemGalleryRows,
  type OrderEmailItem,
} from "../_shared/order-email.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SHIPPING_STATUSES = [
  "pedido_recibido",
  "recogido",
  "en_transito",
  "entregado",
] as const;

type ShippingStatus = (typeof SHIPPING_STATUSES)[number];

const SHIPPING_STATUS_LABELS: Record<ShippingStatus, string> = {
  pedido_recibido: "Pedido recibido",
  recogido: "Recogido",
  en_transito: "En tránsito",
  entregado: "Entregado",
};

function response(body: Record<string, unknown>, status = 200) {
  return Response.json(body, { status, headers: corsHeaders });
}

function isShippingStatus(value: string): value is ShippingStatus {
  return SHIPPING_STATUSES.includes(value as ShippingStatus);
}

function shippingEmailHtml({
  orderNumber,
  shippingStatus,
  trackingNumber,
  trackingUrl,
  shippingCost,
  total,
  items,
}: {
  orderNumber: string;
  shippingStatus: ShippingStatus;
  trackingNumber: string | null;
  trackingUrl: string | null;
  shippingCost: number;
  total: number;
  items: OrderEmailItem[];
}) {
  const activeStep = SHIPPING_STATUSES.indexOf(shippingStatus);
  const progress = SHIPPING_STATUSES.map((status, index) => {
    const active = index <= activeStep;
    return (
      `<td style="width:25%;padding:8px 2px;text-align:center;vertical-align:top">` +
      `<span style="display:inline-block;width:18px;height:18px;border-radius:50%;background:${active ? "#6d28d9" : "#d9d4df"};color:#fff;font-size:12px;line-height:18px">${active ? "✓" : index + 1}</span>` +
      `<div style="margin-top:5px;color:${active ? "#222" : "#696271"};font-size:10px;line-height:1.3">${SHIPPING_STATUS_LABELS[status]}</div>` +
      "</td>"
    );
  }).join("");

  const trackingDisplay =
    trackingNumber && trackingUrl
      ? `<a href="${escapeHtml(trackingUrl)}" style="color:#6d28d9;font-weight:700">${escapeHtml(trackingNumber)}</a>`
      : trackingNumber
        ? escapeHtml(trackingNumber)
        : "Aún no se ha agregado el número de guía.";

  return (
    '<div style="max-width:620px;margin:0 auto;font-family:Arial,sans-serif;color:#222;line-height:1.5">' +
    `<p style="display:inline-block;padding:4px 10px;border-radius:999px;background:#efe7fa;color:#4b2377;font-size:12px;font-weight:700">${SHIPPING_STATUS_LABELS[shippingStatus]}</p>` +
    `<h2 style="margin:8px 0;color:#17131d">Actualización de tu pedido</h2>` +
    `<p>El envío del pedido <strong>${orderNumber}</strong> está en estado: <strong>${SHIPPING_STATUS_LABELS[shippingStatus]}</strong>.</p>` +
    '<div style="margin:20px 0;padding:16px;border-radius:10px;background:#f7f5fa">' +
    '<p style="margin:0 0 8px;color:#696271;font-size:11px;font-weight:700">ESTADO DE ENVÍO</p>' +
    `<h3 style="margin:0 0 12px;color:#17131d">${SHIPPING_STATUS_LABELS[shippingStatus]}</h3>` +
    `<table role="presentation" style="width:100%;border-collapse:collapse"><tbody><tr>${progress}</tr></tbody></table>` +
    `<p style="margin:14px 0 0"><strong>Número de guía:</strong> ${trackingDisplay}</p>` +
    (trackingUrl
      ? `<p style="margin:8px 0 0"><a href="${escapeHtml(trackingUrl)}" style="color:#6d28d9;font-weight:700">Ver rastreo del envío</a></p>`
      : "") +
    "</div>" +
    '<p style="margin:20px 0 8px;font-size:11px;font-weight:700">PRODUCTOS DE TU PEDIDO</p>' +
    '<table role="presentation" style="width:100%;border-collapse:collapse"><tbody>' +
    renderOrderItemGalleryRows(items) +
    "</tbody></table>" +
    `<p style="margin:16px 0 0"><strong>Envío:</strong> $${shippingCost.toFixed(2)}<br><strong>Total:</strong> $${total.toFixed(2)}</p>` +
    `<p style="margin-top:20px"><a href="https://wa.me/593990343496?text=${encodeURIComponent(`Hola Jova Store, necesito ayuda con el pedido ${orderNumber}.`)}" style="color:#6d28d9">Contactar a Jova Store por WhatsApp</a></p>` +
    "<p>Gracias por comprar en Jova Store.</p></div>"
  );
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return response({ error: "Método no permitido." }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const authorization = request.headers.get("Authorization");
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !authorization) {
    return response({ error: "Falta configuración de autenticación." }, 500);
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: authorization } },
  });
  const {
    data: { user },
    error: userError,
  } = await userClient.auth.getUser();
  if (userError || !user) {
    return response({ error: "Debes iniciar sesión." }, 401);
  }
  if (user.app_metadata?.role !== "admin") {
    return response(
      { error: "Solo un administrador puede notificar el envío." },
      403
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return response({ error: "La solicitud no contiene JSON válido." }, 400);
  }
  if (
    typeof body !== "object" ||
    body === null ||
    !("order_id" in body) ||
    typeof body.order_id !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      body.order_id
    )
  ) {
    return response({ error: "El pedido indicado no es válido." }, 400);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: order, error: orderError } = await adminClient
    .from("orders")
    .select(
      "user_id,order_sequence,total,shipping_cost,status,shipping_status,tracking_number,tracking_url,order_items(product_name,image_url,quantity,subtotal)"
    )
    .eq("id", body.order_id)
    .maybeSingle();

  if (orderError) {
    console.error("No se pudo consultar el pedido para notificar el envío.");
    return response({ error: "No se pudo consultar el pedido." }, 500);
  }
  if (!order) {
    return response({ error: "No se encontró el pedido." }, 404);
  }
  if (order.status !== "aprobado") {
    return response(
      { error: "Solo se puede notificar el envío de pedidos aprobados." },
      409
    );
  }
  if (!isShippingStatus(order.shipping_status)) {
    return response({ error: "El estado de envío no es válido." }, 409);
  }
  if (!order.order_items?.length) {
    return response({ error: "El pedido no contiene productos." }, 409);
  }

  const trackingNumber =
    typeof order.tracking_number === "string" && order.tracking_number.trim()
      ? order.tracking_number.trim()
      : null;
  const trackingUrl = getEmailHttpsUrl(order.tracking_url);
  if (order.tracking_url && !trackingUrl) {
    return response({ error: "El enlace de rastreo no es válido." }, 409);
  }
  if (
    order.shipping_status !== "pedido_recibido" &&
    (!trackingNumber || !trackingUrl)
  ) {
    return response(
      { error: "El pedido necesita número de guía y enlace HTTPS de rastreo." },
      409
    );
  }
  if (!order.user_id) {
    return response({ error: "El pedido no está asociado a una cuenta." }, 422);
  }

  const {
    data: { user: customer },
    error: customerError,
  } = await adminClient.auth.admin.getUserById(order.user_id);
  if (customerError || !customer?.email || /[\r\n<>]/.test(customer.email)) {
    console.error("No se pudo obtener el correo del cliente del pedido.");
    return response({ error: "No se pudo obtener el correo del cliente." }, 422);
  }

  const orderNumber = `JV${String(order.order_sequence).padStart(4, "0")}`;
  const statusLabel = SHIPPING_STATUS_LABELS[order.shipping_status];
  try {
    await sendSmtpEmail({
      recipient: customer.email,
      subject: `Seguimiento de tu pedido ${orderNumber}: ${statusLabel}`,
      html: shippingEmailHtml({
        orderNumber,
        shippingStatus: order.shipping_status,
        trackingNumber,
        trackingUrl,
        shippingCost: Number(order.shipping_cost),
        total: Number(order.total),
        items: order.order_items,
      }),
    });
  } catch (error) {
    console.error(
      "No se pudo enviar el correo de seguimiento:",
      error instanceof Error ? error.message : "Error desconocido."
    );
    return response({ error: "No se pudo enviar el correo al cliente." }, 502);
  }

  return response({ sent: true });
});
