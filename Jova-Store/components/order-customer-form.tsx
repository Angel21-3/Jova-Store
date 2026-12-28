"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { type FormEvent, useState } from "react";
import { getErrorMessage } from "../utils/error-message";

type OrderCustomer = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  cedula: string | null;
  phone: string | null;
  city: string | null;
  address: string | null;
};

export function hasDeliveryDetails(order: OrderCustomer) {
  return Boolean(
    order.first_name &&
      order.last_name &&
      order.cedula &&
      order.phone &&
      order.city &&
      order.address
  );
}

/** Details of a WhatsApp order, which the customer sends in the chat. */
export function OrderCustomerForm({
  supabase,
  order,
  onSaved,
}: {
  supabase: SupabaseClient;
  order: OrderCustomer;
  onSaved: () => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [startsOpen] = useState(!hasDeliveryDetails(order));

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const value = (name: string) => String(values.get(name) ?? "").trim();

    setSaving(true);
    setMessage("");
    const { error } = await supabase.rpc("update_order_customer", {
      p_order_id: order.id,
      p_first_name: value("first_name"),
      p_last_name: value("last_name"),
      p_cedula: value("cedula"),
      p_phone: value("phone"),
      p_city: value("city"),
      p_address: value("address"),
    });
    if (error) {
      setMessage(`No se pudieron guardar los datos. ${getErrorMessage(error)}`);
    } else {
      await onSaved();
      setMessage("Datos guardados.");
    }
    setSaving(false);
  }

  return (
    <details className="admin-shipping-form" open={startsOpen}>
      <summary>Datos que te envió por WhatsApp</summary>
      <form onSubmit={save}>
        <div className="admin-shipping-fields">
          <label>
            Nombre
            <input name="first_name" defaultValue={order.first_name ?? ""} required />
          </label>
          <label>
            Apellido
            <input name="last_name" defaultValue={order.last_name ?? ""} required />
          </label>
          <label>
            Cédula
            <input
              name="cedula"
              defaultValue={order.cedula ?? ""}
              inputMode="numeric"
              pattern="[0-9]{10}"
              maxLength={10}
              title="Ingresa los 10 dígitos de la cédula."
              required
            />
          </label>
          <label>
            Teléfono
            <input
              name="phone"
              type="tel"
              defaultValue={order.phone ?? ""}
              pattern="[0-9+\(\) \-]{7,20}"
              title="Ingresa un teléfono válido."
              required
            />
          </label>
          <label>
            Ciudad
            <input name="city" defaultValue={order.city ?? ""} required />
          </label>
          <label>
            Dirección de entrega
            <input name="address" defaultValue={order.address ?? ""} required />
          </label>
        </div>
        <button className="admin-shipping-button" disabled={saving}>
          {saving ? "Guardando..." : "Guardar datos"}
        </button>
        {message && <p role="status">{message}</p>}
      </form>
    </details>
  );
}
