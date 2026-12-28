"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useRef, useState } from "react";
import type { AccountUser } from "../utils/account-user";
import { getErrorMessage } from "../utils/error-message";
import { ACCOUNT_SECTIONS } from "./account-sidebar";

type AccountMenuProps = {
  supabase: SupabaseClient;
  /** Undefined while the session is being checked. */
  user: AccountUser | null | undefined;
};

/** Account button of the header, with its menu. */
export function AccountMenu({ supabase, user }: AccountMenuProps) {
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const initial = user?.name.slice(0, 1).toUpperCase();

  useEffect(() => {
    if (!open) return;

    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      triggerRef.current?.focus();
    };

    document.addEventListener("pointerdown", closeOnOutsideClick);
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  async function logout() {
    setLeaving(true);
    setErrorMessage("");
    const { error } = await supabase.auth.signOut();
    if (error) {
      setErrorMessage(`No se pudo cerrar sesión. ${getErrorMessage(error)}`);
      setLeaving(false);
      return;
    }
    // The account page keeps the customer's data until it is loaded again.
    window.location.assign("/");
  }

  return (
    <div className="account-menu" ref={menuRef}>
      <button
        ref={triggerRef}
        className="account-trigger"
        type="button"
        aria-label={user ? `Cuenta de ${user.name}` : "Mi cuenta"}
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        {user ? (
          <b aria-hidden="true">{initial}</b>
        ) : (
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="8" r="4" />
            <path d="M4 21a8 8 0 0 1 16 0" />
          </svg>
        )}
        <span>{user ? user.name : "Mi cuenta"}</span>
        <svg className="account-caret" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div className="account-dropdown">
          {user ? (
            <>
              <div className="account-profile">
                <span aria-hidden="true">{initial}</span>
                <div>
                  <strong>Hola, {user.name}</strong>
                  <small>{user.email}</small>
                </div>
              </div>
              <nav aria-label="Mi cuenta">
                {ACCOUNT_SECTIONS.map(({ id, label, icon }) => (
                  <a key={id} href={`/cuenta?seccion=${id}`}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d={icon} />
                    </svg>
                    {label}
                  </a>
                ))}
              </nav>
              {errorMessage && <p role="alert">{errorMessage}</p>}
              <button
                className="account-logout"
                type="button"
                disabled={leaving}
                onClick={() => void logout()}
              >
                {leaving ? "Cerrando sesión..." : "Cerrar sesión"}
              </button>
            </>
          ) : (
            <div className="account-welcome">
              <img src="/jova-mascot.webp" alt="" width={145} height={260} />
              <div>
                <strong>¡Hola!</strong>
                <p>Entra para comprar y ver cómo va tu pedido.</p>
              </div>
              <a className="account-signin" href="/cuenta">
                Iniciar sesión
              </a>
              <a className="account-signup" href="/cuenta?crear=1">
                Crear una cuenta
              </a>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
