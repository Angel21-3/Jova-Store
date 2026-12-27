const UNKNOWN_ERROR =
  "Inténtalo de nuevo en unos minutos. Si sigue igual, escríbenos por WhatsApp.";

/** Row-level security hides blocked changes instead of returning an error. */
export const NO_PERMISSION =
  "Tu sesión no tiene permiso para este cambio. Cierra sesión y vuelve a entrar.";

const SESSION_EXPIRED = "Tu sesión se cerró. Inicia sesión otra vez.";

const MESSAGES: Record<string, string> = {
  over_request_rate_limit:
    "Hiciste muchos intentos seguidos. Espera unos minutos y vuelve a probar.",
  invalid_credentials: "El correo o la contraseña no coinciden. Revísalos.",
  email_not_confirmed:
    "Falta confirmar tu cuenta. Abre el enlace que enviamos a tu correo.",
  user_already_exists: "Ya hay una cuenta con ese correo. Inicia sesión.",
  email_exists: "Ya hay una cuenta con ese correo. Inicia sesión.",
  email_address_invalid: "Ese correo no es válido. Revisa que esté bien escrito.",
  email_address_not_authorized:
    "No pudimos enviar el mensaje a ese correo. Escríbenos por WhatsApp.",
  weak_password:
    "Esa contraseña es fácil de adivinar. Usa mínimo 8 caracteres, una mayúscula y un número.",
  same_password: "La contraseña nueva debe ser distinta de la anterior.",
  user_banned: "Esta cuenta está bloqueada. Escríbenos por WhatsApp.",
  otp_expired:
    "El enlace ya venció o ya se usó. Si ya lo abriste antes, inicia sesión.",
  session_expired: SESSION_EXPIRED,
  session_not_found: SESSION_EXPIRED,
  refresh_token_not_found: SESSION_EXPIRED,
  refresh_token_already_used: SESSION_EXPIRED,
  bad_jwt: SESSION_EXPIRED,
  PGRST301: SESSION_EXPIRED,
  PGRST303: SESSION_EXPIRED,
  "42501": NO_PERMISSION,
  "23505": "Ya existe uno igual.",
};

type ErrorDetails = {
  name?: string;
  message?: string;
  code?: string;
  statusCode?: string | number;
};

/** Seconds that Supabase asks to wait before sending another email. */
export function getRetrySeconds(error: unknown) {
  const message = (error as ErrorDetails | null)?.message ?? "";
  const match = /after (\d+) seconds?/i.exec(message);
  return match ? Number(match[1]) : null;
}

/**
 * Explains an error in words a customer understands. The original error goes
 * to the console. `missing` is used when the request returned no error.
 */
export function getErrorMessage(error: unknown, missing = UNKNOWN_ERROR) {
  if (!error) return missing;
  console.error(error);

  const { name, message = "", code, statusCode } = error as ErrorDetails;

  if (/failed to fetch|networkerror|load failed|fetch failed/i.test(message)) {
    return "No hay conexión. Revisa tu internet y vuelve a intentarlo.";
  }

  const seconds = getRetrySeconds(error);
  if (seconds !== null) {
    return `Espera ${seconds} segundos y vuelve a intentarlo.`;
  }
  if (code === "over_email_send_rate_limit") {
    return "Ahora no podemos enviar más correos. Inténtalo en una hora o escríbenos por WhatsApp.";
  }
  if (/error sending .*email/i.test(message)) {
    return "No pudimos enviar el correo. Revisa que esté bien escrito o escríbenos por WhatsApp.";
  }
  if (code && code in MESSAGES) return MESSAGES[code];
  if (String(statusCode) === "413") return "La foto pesa demasiado. Usa una más pequeña.";
  if (String(statusCode) === "403") return NO_PERMISSION;
  if (name === "InvalidStateError") {
    return "No se pudo leer la foto. Usa una imagen JPG, PNG o WebP.";
  }

  // Written in Spanish by the store: database functions raise P0001, and the
  // code of this app throws plain errors.
  const isStoreMessage =
    code === "P0001" || (error instanceof Error && name === "Error" && !code);
  if (isStoreMessage && message) return `${message.replace(/\.$/, "")}.`;

  return UNKNOWN_ERROR;
}
