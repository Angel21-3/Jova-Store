"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { getErrorMessage } from "../utils/error-message";
import { saveSubscribedEmail } from "../utils/subscribed-email";

// The database function discount_code_percent applies the same discount.
const WELCOME_PERCENT = 10;
const POPUP_SEEN_KEY = "jova-newsletter-seen";
const POPUP_DELAY = 4000;

function rememberPopup() {
  try {
    window.localStorage.setItem(POPUP_SEEN_KEY, "1");
  } catch {
    // Without storage, the popup may appear again on the next visit.
  }
}

function wasPopupSeen() {
  try {
    return window.localStorage.getItem(POPUP_SEEN_KEY) !== null;
  } catch {
    return false;
  }
}

type NewsletterProps = {
  supabase: SupabaseClient;
  /** Email of the signed-in customer, or empty for a visitor. */
  userEmail: string;
};

function NewsletterForm({ supabase, userEmail }: NewsletterProps) {
  const [saving, setSaving] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function subscribe(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(
      new FormData(event.currentTarget).get("email") ?? ""
    ).trim();

    setSaving(true);
    setErrorMessage("");
    const { error } = await supabase.rpc("subscribe_to_offers", {
      p_email: email,
    });

    if (error) {
      setSaving(false);
      setErrorMessage(`No pudimos guardar tu correo. ${getErrorMessage(error)}`);
      return;
    }
    rememberPopup();
    if (!userEmail) {
      // The code only works in an account with this email.
      saveSubscribedEmail(email);
      window.location.assign("/cuenta?crear=1");
      return;
    }
    setSaving(false);
    setSubscribed(true);
  }

  if (subscribed) {
    return (
      <p className="newsletter-done" role="status">
        <strong>¡Listo! Revisa tu correo.</strong> Te enviamos tu código de{" "}
        {WELCOME_PERCENT}%: escríbelo en tu carrito. Si no lo ves en unos minutos,
        mira en la carpeta de spam.
      </p>
    );
  }

  return (
    <form className="newsletter-form" onSubmit={subscribe}>
      <div>
        <input
          type="email"
          name="email"
          placeholder="Tu correo"
          aria-label="Tu correo"
          autoComplete="email"
          maxLength={254}
          key={userEmail}
          defaultValue={userEmail}
          readOnly={Boolean(userEmail)}
          required
        />
        <button type="submit" disabled={saving}>
          {saving ? "Guardando..." : "Quiero mi descuento"}
        </button>
      </div>
      <label>
        <input type="checkbox" required />
        Acepto recibir correos con ofertas y preventas de Jova Store. Puedo darme
        de baja cuando quiera.
      </label>
      {errorMessage && <p role="alert">{errorMessage}</p>}
    </form>
  );
}

export function NewsletterSection({ supabase, userEmail }: NewsletterProps) {
  return (
    <section className="newsletter-section" aria-labelledby="newsletter-title">
      <div>
        <h2 id="newsletter-title">Recibe avisos de ofertas y preventas</h2>
        <p>
          Suscríbete, crea tu cuenta con ese correo y llévate {WELCOME_PERCENT}%
          de descuento en tu primera compra. No se suma a otras ofertas.
        </p>
      </div>
      <NewsletterForm supabase={supabase} userEmail={userEmail} />
    </section>
  );
}

/** Opens once per browser, shortly after the first visit. */
export function NewsletterPopup({ supabase, userEmail }: NewsletterProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (wasPopupSeen()) return;

    const timer = window.setTimeout(() => {
      // The visitor may have subscribed at the bottom of the page meanwhile.
      if (wasPopupSeen()) return;
      dialogRef.current?.showModal();
      rememberPopup();
    }, POPUP_DELAY);
    return () => window.clearTimeout(timer);
  }, []);

  function close() {
    dialogRef.current?.close();
  }

  return (
    <dialog
      ref={dialogRef}
      className="newsletter-popup"
      aria-labelledby="newsletter-popup-title"
      onClick={(event) => {
        // Only the backdrop reports the dialog itself as the target.
        if (event.target !== event.currentTarget) return;
        const box = event.currentTarget.getBoundingClientRect();
        const inside =
          event.clientX >= box.left &&
          event.clientX <= box.right &&
          event.clientY >= box.top &&
          event.clientY <= box.bottom;
        if (!inside) close();
      }}
    >
      <button
        type="button"
        className="newsletter-close"
        aria-label="Cerrar"
        onClick={close}
      >
        ×
      </button>
      <img
        className="newsletter-logo"
        src="/jova-logo.png"
        alt="Jova Store"
        width={132}
        height={132}
      />
      <h2 id="newsletter-popup-title">
        <b>{WELCOME_PERCENT}%</b> de descuento en tu primera compra
      </h2>
      <p>
        Suscríbete y crea tu cuenta con ese correo. Al confirmarla te enviamos tu
        código. No se suma a otras ofertas.
      </p>
      <NewsletterForm supabase={supabase} userEmail={userEmail} />
      <button type="button" className="newsletter-later" onClick={close}>
        Seguir viendo la tienda
      </button>
    </dialog>
  );
}
