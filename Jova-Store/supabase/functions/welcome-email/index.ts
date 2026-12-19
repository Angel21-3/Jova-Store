import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type SmtpConnection = {
  read(buffer: Uint8Array): Promise<number | null>;
  write(buffer: Uint8Array): Promise<number>;
  close(): void;
};

function response(body: Record<string, unknown>, status = 200) {
  return Response.json(body, { status, headers: corsHeaders });
}

function base64Utf8(value: string) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function wrapBase64(value: string) {
  return value.match(/.{1,76}/g)?.join("\r\n") ?? "";
}

async function writeText(connection: SmtpConnection, value: string) {
  const bytes = new TextEncoder().encode(value);
  let offset = 0;
  while (offset < bytes.length) {
    offset += await connection.write(bytes.subarray(offset));
  }
}

async function readLine(connection: SmtpConnection) {
  const byte = new Uint8Array(1);
  const decoder = new TextDecoder();
  let line = "";

  while (!line.endsWith("\n")) {
    const bytesRead = await connection.read(byte);
    if (bytesRead === null) {
      throw new Error("El servidor SMTP cerró la conexión inesperadamente.");
    }
    line += decoder.decode(byte.subarray(0, bytesRead));
  }

  return line.replace(/\r?\n$/, "");
}

async function readResponse(connection: SmtpConnection) {
  const lines: string[] = [];

  while (true) {
    const line = await readLine(connection);
    lines.push(line);
    if (!/^\d{3}-/.test(line)) break;
  }

  const code = Number(lines[lines.length - 1].slice(0, 3));
  return { code, message: lines.join("\n") };
}

async function sendCommand(
  connection: SmtpConnection,
  command: string,
  expectedCodes: number[]
) {
  await writeText(connection, `${command}\r\n`);
  const result = await readResponse(connection);
  if (!expectedCodes.includes(result.code)) {
    throw new Error(`Respuesta SMTP inesperada: ${result.message}`);
  }
}

async function sendWelcomeMessage(recipient: string) {
  const smtpUser = Deno.env.get("WELCOME_SMTP_USER");
  const smtpPassword = Deno.env.get("WELCOME_SMTP_PASSWORD");
  if (!smtpUser || !smtpPassword) {
    throw new Error("Faltan los secretos SMTP del correo de bienvenida.");
  }

  const connection = await Deno.connectTls({
    hostname: "smtp.gmail.com",
    port: 465,
  });

  try {
    const greeting = await readResponse(connection);
    if (greeting.code !== 220) {
      throw new Error(`Respuesta SMTP inesperada: ${greeting.message}`);
    }

    await sendCommand(connection, "EHLO jovastore", [250]);
    await sendCommand(connection, "AUTH LOGIN", [334]);
    await sendCommand(connection, base64Utf8(smtpUser), [334]);
    await sendCommand(
      connection,
      base64Utf8(smtpPassword.replace(/\s/g, "")),
      [235]
    );
    await sendCommand(connection, `MAIL FROM:<${smtpUser}>`, [250]);
    await sendCommand(connection, `RCPT TO:<${recipient}>`, [250, 251]);
    await sendCommand(connection, "DATA", [354]);

    const subject = base64Utf8("¡Bienvenido a Jova Store!");
    const html =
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
      "<p>Jova Store<br>🚚 Envíos a todo el Ecuador 🇪🇨</p></div>";
    const message = [
      `From: Jova Store <${smtpUser}>`,
      `To: ${recipient}`,
      `Subject: =?UTF-8?B?${subject}?=`,
      "MIME-Version: 1.0",
      "Content-Type: text/html; charset=UTF-8",
      "Content-Transfer-Encoding: base64",
      "",
      wrapBase64(base64Utf8(html)),
      ".",
      "",
    ].join("\r\n");

    await writeText(connection, message);
    const delivery = await readResponse(connection);
    if (delivery.code !== 250) {
      throw new Error(`Respuesta SMTP inesperada: ${delivery.message}`);
    }
    await sendCommand(connection, "QUIT", [221]);
  } finally {
    connection.close();
  }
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
    await sendWelcomeMessage(user.email);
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
