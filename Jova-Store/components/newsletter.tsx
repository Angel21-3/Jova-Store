"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { type FormEvent, useEffect, useRef, useState } from "react";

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

function NewsletterForm({ supabase }: { supabase: SupabaseClient }) {
  const [saving, setSaving] = useState(false);
  const [subscribed, setSubscribed] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  async function subscribe(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email") ?? "");

    setSaving(true);
    setErrorMessage("");
    const { error } = await supabase.rpc("subscribe_to_offers", {
      p_email: email.trim(),
    });
    setSaving(false);

    if (error) {
      console.error("No se pudo guardar la suscripción.", error);
      setErrorMessage(
        // P0001 is a rejection written for the customer in the database.
        error.code === "P0001"
          ? `${error.message}.`
          : "No pudimos guardar tu correo. Inténtalo de nuevo."
      );
      return;
    }
    rememberPopup();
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

export function NewsletterSection({ supabase }: { supabase: SupabaseClient }) {
  return (
    <section className="newsletter-section" aria-labelledby="newsletter-title">
      <div>
        <h2 id="newsletter-title">Recibe avisos de ofertas y preventas</h2>
        <p>
          Suscríbete y llévate {WELCOME_PERCENT}% de descuento en tu primera
          compra. No se suma a otras ofertas.
        </p>
      </div>
      <NewsletterForm supabase={supabase} />
    </section>
  );
}

/** Opens once per browser, shortly after the first visit. */
export function NewsletterPopup({ supabase }: { supabase: SupabaseClient }) {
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
        Suscríbete para recibir ofertas y preventas antes que nadie. No se suma a
        otras ofertas.
      </p>
      <NewsletterForm supabase={supabase} />
      <button type="button" className="newsletter-later" onClick={close}>
        Seguir viendo la tienda
      </button>
    </dialog>
  );
}
