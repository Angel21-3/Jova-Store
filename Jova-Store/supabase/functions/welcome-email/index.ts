import { createClient } from "npm:@supabase/supabase-js@2";
import { sendSmtpEmail } from "../_shared/smtp.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function response(body: Record<string, unknown>, status = 200) {
  return Response.json(body, { status, headers: corsHeaders });
}

function welcomeEmailHtml() {
  return (
    '<div style="font-family:Arial,sans-serif;color:#222;line-height:1.6">' +
    '<h2 style="color:#6d28d9">¡Hola! 👋</h2>' +
    "<p>¡Te damos la bienvenida a <strong>Jova Store</strong>!</p>" +
    "<p>Tu cuenta ha sido creada correctamente. Ahora puedes disfrutar de una experiencia más cómoda en nuestra tienda.</p>" +
    "<p>Desde tu cuenta podrás:</p>" +
    "<ul><li>Explorar nuestros productos.</li>" +
    "<li>Consultar tus pedidos.</li>" +
    "<li>Revisar el estado de tus compras.</li>" +
    "<li>Mantenerte al tanto de tus pedidos.</li></ul>" +
    "<p>Gracias por confiar en nosotros y formar parte de Jova Store. ❤️</p>" +
    "<p><strong>¡Tu próxima figura favorita te espera!</strong></p>" +
    "<p>Jova Store<br>🚚 Envíos a todo el Ecuador 🇪🇨</p></div>"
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

  if (
    !user.email_confirmed_at ||
    user.user_metadata?.welcome_email_pending !== true
  ) {
    return response({ sent: false });
  }
  if (!user.email || /[\r\n<>]/.test(user.email)) {
    return response({ error: "La cuenta no tiene un correo válido." }, 400);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const {
    data: { user: adminUser },
    error: adminError,
  } = await adminClient.auth.admin.getUserById(user.id);
  if (adminError || !adminUser) {
    console.error("No se pudo verificar el estado del correo de bienvenida.");
    return response({ error: "No se pudo verificar el envío." }, 500);
  }

  if (adminUser.app_metadata?.welcome_email_sent_at) {
    return response({ sent: false });
  }

  try {
    await sendSmtpEmail({
      recipient: user.email,
      subject: "¡Bienvenido a Jova Store!",
      html: welcomeEmailHtml(),
    });
  } catch (error) {
    console.error(
      "No se pudo enviar el correo de bienvenida:",
      error instanceof Error ? error.message : "Error desconocido."
    );
    return response({ error: "No se pudo enviar el correo de bienvenida." }, 502);
  }

  const { error: updateError } = await adminClient.auth.admin.updateUserById(
    user.id,
    {
      app_metadata: {
        ...adminUser.app_metadata,
        welcome_email_sent_at: new Date().toISOString(),
      },
      user_metadata: {
        ...adminUser.user_metadata,
        welcome_email_pending: false,
      },
    }
  );
  if (updateError) {
    console.error("No se pudo registrar el envío del correo de bienvenida.");
    return response({ error: "No se pudo registrar el envío." }, 500);
  }

  return response({ sent: true });
});
