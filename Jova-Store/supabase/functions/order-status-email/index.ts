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

function orderStatusEmailHtml(
  orderNumber: string,
  total: number,
  status: "aprobado" | "rechazado",
  items: OrderEmailItem[]
) {
  const statusMessage =
    status === "aprobado"
      ? "Tu pago fue verificado y tu pedido ha sido aprobado."
      : "No pudimos aprobar tu pedido. Si ya realizaste el pago, contáctanos para ayudarte.";
  const whatsappUrl =
    "https://wa.me/593990343496?text=" +
    encodeURIComponent(`Hola Jova Store, necesito ayuda con el pedido ${orderNumber}.`);

  return (
    '<div style="font-family:Arial,sans-serif;color:#222;line-height:1.6">' +
    '<h2 style="color:#6d28d9">Actualización de tu pedido</h2>' +
    `<p>${statusMessage}</p>` +
    `<p><strong>Pedido:</strong> ${orderNumber}</p>` +
    '<p><strong>Productos:</strong></p>' +
    '<table role="presentation" style="width:100%;border-collapse:collapse"><tbody>' +
    renderOrderItemGalleryRows(items) +
    "</tbody></table>" +
    `<p><strong>Total:</strong> $${total.toFixed(2)}</p>` +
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
    return response({ error: "Solo un administrador puede notificar pedidos." }, 403);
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
    .select("user_id,order_sequence,total,status,order_items(product_name,image_url,quantity,subtotal)")
    .eq("id", body.order_id)
    .maybeSingle();

  if (orderError) {
    console.error("No se pudo consultar el pedido para notificar.");
    return response({ error: "No se pudo consultar el pedido." }, 500);
  }
  if (!order) {
    return response({ error: "No se encontró el pedido." }, 404);
  }
  if (order.status !== "aprobado" && order.status !== "rechazado") {
    return response({ error: "El pedido aún no tiene un estado final." }, 409);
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
  try {
    await sendSmtpEmail({
      recipient: customer.email,
      subject: `Actualización de tu pedido ${orderNumber}`,
      html: orderStatusEmailHtml(
        orderNumber,
        Number(order.total),
        order.status,
        order.order_items ?? []
      ),
    });
  } catch (error) {
    console.error(
      "No se pudo enviar el correo de estado del pedido:",
      error instanceof Error ? error.message : "Error desconocido."
    );
    return response({ error: "No se pudo enviar el correo al cliente." }, 502);
  }

  return response({ sent: true });
});
