"use client";

import { useState } from "react";

/** Button to reject an order, which first asks for the reason. */
export function RejectOrder({
  disabled,
  saving,
  onReject,
}: {
  disabled: boolean;
  saving: boolean;
  onReject: (reason: string) => void;
}) {
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <button
        className="admin-reject-button"
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        Rechazar pedido
      </button>
    );
  }

  return (
    <form
      className="admin-reject-form"
      onSubmit={(event) => {
        event.preventDefault();
        const reason = String(
          new FormData(event.currentTarget).get("reason") ?? ""
        ).trim();
        if (reason) onReject(reason);
      }}
    >
      <label>
        ¿Por qué rechazas este pedido?
        <textarea
          name="reason"
          rows={3}
          maxLength={500}
          placeholder="Ej. No encontramos la transferencia en nuestra cuenta."
          autoFocus
          required
        />
      </label>
      <small>
        El cliente recibirá este texto por correo. Las unidades volverán al
        inventario.
      </small>
      <div>
        <button className="admin-reject-button" disabled={disabled}>
          {saving ? "Guardando..." : "Rechazar y avisar"}
        </button>
        <button type="button" disabled={disabled} onClick={() => setOpen(false)}>
          Volver
        </button>
      </div>
    </form>
  );
}
