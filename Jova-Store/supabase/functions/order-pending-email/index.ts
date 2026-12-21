import { createClient } from "npm:@supabase/supabase-js@2";
import { sendSmtpEmail } from "../_shared/smtp.ts";
import {
  renderOrderItemGalleryRows,
  type OrderEmailItem,
} from "../_shared/order-email.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function response(body: Record<string, unknown>, status = 200) {
  return Response.json(body, { status, headers: corsHeaders });
}

function pendingOrderEmailHtml(
  orderNumber: string,
  total: number,
  shippingCost: number,
  items: OrderEmailItem[]
) {
  const whatsappUrl =
    "https://wa.me/593990343496?text=" +
    encodeURIComponent(`Hola Jova Store, necesito ayuda con el pedido ${orderNumber}.`);

  return (
    '<div style="font-family:Arial,sans-serif;color:#222;line-height:1.6">' +
    '<h2 style="color:#6d28d9">¡Recibimos tu pedido!</h2>' +
    "<p>Tu compra fue registrada correctamente y está <strong>pendiente de verificación</strong>.</p>" +
    `<p><strong>Pedido:</strong> ${orderNumber}</p>` +
    '<p><strong>Productos:</strong></p>' +
    '<table role="presentation" style="width:100%;border-collapse:collapse"><tbody>' +
    renderOrderItemGalleryRows(items) +
    "</tbody></table>" +
    `<p><strong>Envío:</strong> $${shippingCost.toFixed(2)}</p>` +
    `<p><strong>Total:</strong> $${total.toFixed(2)}</p>` +
    "<p>Te enviaremos otro correo cuando revisemos y actualicemos el estado de tu pedido.</p>" +
    `<p><a href="${whatsappUrl}">Contactar a Jova Store por WhatsApp</a></p>` +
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
  const authorization = request.headers.get("Authorization");
  if (!supabaseUrl || !anonKey || !authorization) {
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

  const { data: order, error: orderError } = await userClient
    .from("orders")
    .select("order_sequence,total,shipping_cost,status")
    .eq("id", body.order_id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (orderError) {
    console.error("No se pudo consultar el pedido para enviar su confirmación.");
    return response({ error: "No se pudo consultar el pedido." }, 500);
  }
  if (!order) {
    return response({ error: "No se encontró el pedido." }, 404);
  }
  if (order.status !== "pendiente") {
    return response({ error: "El pedido ya no está pendiente." }, 409);
  }
  if (!user.email || /[\r\n<>]/.test(user.email)) {
    return response({ error: "La cuenta no tiene un correo válido." }, 422);
  }

  const { data: items, error: itemsError } = await userClient
    .from("order_items")
    .select("product_name,image_url,quantity,subtotal")
    .eq("order_id", body.order_id);
  if (itemsError || !items?.length) {
    console.error("No se pudieron consultar los productos del pedido.");
    return response({ error: "No se pudieron consultar los productos." }, 500);
  }

  const orderNumber = `JV${String(order.order_sequence).padStart(4, "0")}`;
  try {
    await sendSmtpEmail({
      recipient: user.email,
      subject: `Recibimos tu pedido ${orderNumber} - pendiente de verificación`,
      html: pendingOrderEmailHtml(
        orderNumber,
        Number(order.total),
        Number(order.shipping_cost),
        items
      ),
    });
  } catch (error) {
    console.error(
      "No se pudo enviar el correo de confirmación del pedido:",
      error instanceof Error ? error.message : "Error desconocido."
    );
    return response({ error: "No se pudo enviar el correo al cliente." }, 502);
  }

  return response({ sent: true });
});
