// Emails a new subscriber their discount code. The database function
// subscribe_to_offers calls it, so it has no user session. It is safe without
// one: it only accepts a subscriber id, writes to that subscriber's own
// address, and sends one email per request saved in the database.
import { createClient } from "npm:@supabase/supabase-js@2";
import { sendSmtpEmail } from "../_shared/smtp.ts";

const STORE_URL = "https://www.jovastoreec.com";
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function codeEmailHtml(code: string) {
  return (
    '<div style="font-family:Arial,sans-serif;color:#17131d;line-height:1.6;max-width:520px;margin:0 auto;text-align:center">' +
    `<img src="${STORE_URL}/jova-logo.png" alt="Jova Store" width="130" height="130" style="border-radius:50%">` +
    '<h1 style="margin:16px 0 4px;color:#4b2377;font-size:28px">10% de descuento en tu primera compra</h1>' +
    "<p>Gracias por suscribirte. Este es tu código:</p>" +
    `<p style="margin:18px 0;padding:16px;border-radius:12px;background:#e9dff4;font-size:26px;font-weight:bold;letter-spacing:2px">${code}</p>` +
    "<p>Para usarlo, crea tu cuenta en Jova Store <strong>con este mismo correo</strong> y escribe el código en tu carrito antes de pagar.</p>" +
    `<p><a href="${STORE_URL}/cuenta?crear=1" style="display:inline-block;padding:13px 22px;border-radius:9px;background:#4b2377;color:#ffffff;text-decoration:none;font-weight:bold">Crear mi cuenta</a></p>` +
    `<p>¿Ya tienes cuenta con este correo? <a href="${STORE_URL}/cuenta" style="color:#4b2377;font-weight:bold">Inicia sesión</a>.</p>` +
    '<p style="color:#696271;font-size:14px">Sirve una sola vez, en tu primera compra, y no se suma a otras ofertas.</p>' +
    '<p style="color:#696271;font-size:13px">Recibes este correo porque alguien suscribió esta dirección en jovastoreec.com. Si no fuiste tú o quieres darte de baja, responde a este correo.</p></div>'
  );
}

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return Response.json({ error: "Método no permitido." }, { status: 405 });
  }

  const body = await request.json().catch(() => null);
  const subscriberId = body?.subscriber_id;
  if (typeof subscriberId !== "string" || !UUID_PATTERN.test(subscriberId)) {
    return Response.json({ error: "El suscriptor no es válido." }, { status: 400 });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("Falta configuración para enviar códigos.");
    return Response.json({ error: "Falta configuración." }, { status: 500 });
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Claiming the row in one update prevents duplicate emails.
  const { data: subscriber, error } = await supabase
    .from("newsletter_subscribers")
    .update({ code_sent_at: new Date().toISOString() })
    .eq("id", subscriberId)
    .is("code_sent_at", null)
    .select("email,code")
    .maybeSingle();
  if (error) {
    console.error("No se pudo leer el suscriptor:", error.message);
    return Response.json({ error: "No se pudo leer el suscriptor." }, { status: 500 });
  }
  if (!subscriber) return Response.json({ sent: false });

  try {
    await sendSmtpEmail({
      recipient: subscriber.email,
      subject: "Tu código de 10% en Jova Store",
      html: codeEmailHtml(subscriber.code),
    });
  } catch (sendError) {
    console.error(
      "No se pudo enviar el código:",
      sendError instanceof Error ? sendError.message : "Error desconocido."
    );
    // The admin panel shows the code as not sent.
    await supabase
      .from("newsletter_subscribers")
      .update({ code_sent_at: null })
      .eq("id", subscriberId);
    return Response.json({ error: "No se pudo enviar el código." }, { status: 502 });
  }

  return Response.json({ sent: true });
});
