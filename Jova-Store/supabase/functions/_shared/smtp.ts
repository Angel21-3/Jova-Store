type SmtpConnection = {
  read(buffer: Uint8Array): Promise<number | null>;
  write(buffer: Uint8Array): Promise<number>;
  close(): void;
};

function base64Utf8(value: string) {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** Encodes by lines, because a photo is too large for a single call. */
function base64Lines(bytes: Uint8Array) {
  const lines: string[] = [];
  // 57 bytes are one line of 76 characters.
  for (let start = 0; start < bytes.length; start += 57) {
    lines.push(btoa(String.fromCharCode(...bytes.subarray(start, start + 57))));
  }
  return lines.join("\r\n");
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

/** Photo shown inside the email with <img src="cid:contentId">. */
export type InlineImage = {
  contentId: string;
  contentType: string;
  fileName: string;
  bytes: Uint8Array;
};

/** Headers and body of the email, followed by one part for each photo. */
function mimeContent(html: string, images: InlineImage[]) {
  const htmlPart = [
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    wrapBase64(base64Utf8(html)),
  ];
  if (images.length === 0) return htmlPart;

  const boundary = `jova-${crypto.randomUUID()}`;
  return [
    `Content-Type: multipart/related; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    ...htmlPart,
    ...images.flatMap((image) => [
      `--${boundary}`,
      `Content-Type: ${image.contentType}; name="${image.fileName}"`,
      "Content-Transfer-Encoding: base64",
      `Content-ID: <${image.contentId}>`,
      `Content-Disposition: inline; filename="${image.fileName}"`,
      "",
      base64Lines(image.bytes),
    ]),
    `--${boundary}--`,
  ];
}

export async function sendSmtpEmail({
  recipient,
  subject,
  html,
  images = [],
}: {
  recipient: string;
  subject: string;
  html: string;
  images?: InlineImage[];
}) {
  const smtpUser = Deno.env.get("WELCOME_SMTP_USER");
  const smtpPassword = Deno.env.get("WELCOME_SMTP_PASSWORD");
  if (!smtpUser || !smtpPassword) {
    throw new Error("Faltan los secretos SMTP del correo.");
  }
  if (!recipient || /[\r\n<>]/.test(recipient)) {
    throw new Error("El destinatario del correo no es válido.");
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

    const message = [
      `From: Jova Store <${smtpUser}>`,
      `To: ${recipient}`,
      `Subject: =?UTF-8?B?${base64Utf8(subject)}?=`,
      "MIME-Version: 1.0",
      ...mimeContent(html, images),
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
