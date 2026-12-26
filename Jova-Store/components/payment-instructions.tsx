"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { BankAccountCard } from "./bank-account-card";
import {
  PAYMENT_ACCOUNT_COLUMNS,
  type PaymentAccount,
} from "../utils/payment-accounts";

const WHATSAPP = "593990343496";
const STORE_EMAIL = "jovastore.ec@gmail.com";

type PaymentInstructionsProps = {
  supabase: SupabaseClient;
  total: number;
  orderNumber?: string | null;
};

export function PaymentInstructions({
  supabase,
  total,
  orderNumber,
}: PaymentInstructionsProps) {
  const [accounts, setAccounts] = useState<PaymentAccount[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function loadAccounts() {
      const { data, error } = await supabase
        .from("payment_accounts")
        .select(PAYMENT_ACCOUNT_COLUMNS)
        .order("created_at");

      if (error) {
        console.error("No se pudieron cargar las cuentas bancarias.", error);
      }
      if (active) {
        setAccounts((data ?? []) as PaymentAccount[]);
        setLoading(false);
      }
    }

    void loadAccounts();
    return () => {
      active = false;
    };
  }, [supabase]);

  const whatsappUrl = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(
    `Hola Jova Store, les envío el comprobante de mi pago${
      orderNumber ? ` del pedido ${orderNumber}` : ""
    }.`
  )}`;

  return (
    <section className="payment-guide" aria-labelledby="payment-title">
      <header className="payment-guide-header">
        <div>
          <h3 id="payment-title">Paga por transferencia</h3>
          <p>
            Total a transferir: <strong>${total.toFixed(2)}</strong>
          </p>
        </div>
        <img src="/jova-mascot.webp" alt="" width={145} height={260} />
      </header>

      <ol className="payment-steps">
        <li>
          <strong>Transfiere el total</strong> a cualquiera de nuestras cuentas.
        </li>
        <li>
          <strong>Guarda el comprobante:</strong> una captura o foto donde se lea
          el valor y la fecha.
        </li>
        <li>
          <strong>Envíanos el comprobante</strong>{" "}
          {orderNumber
            ? "por WhatsApp o correo, indicando tu número de pedido."
            : "adjuntándolo aquí abajo. También puedes mandarlo por WhatsApp o correo."}
        </li>
        <li>
          <strong>Verificamos el pago</strong> y preparamos tu envío.
        </li>
      </ol>

      {loading ? (
        <p role="status">Cargando cuentas...</p>
      ) : accounts.length === 0 ? (
        <p className="payment-empty">
          Las cuentas no están disponibles en este momento. Inténtalo de nuevo
          en unos minutos.
        </p>
      ) : (
        <div className="payment-accounts">
          {accounts.map((account) => (
            <BankAccountCard account={account} key={account.id} />
          ))}
        </div>
      )}

      {accounts.length > 0 && (
      <div className="payment-contact">
        <a href={whatsappUrl} target="_blank" rel="noreferrer">
          Enviar comprobante por WhatsApp
        </a>
        <a href={`mailto:${STORE_EMAIL}`}>{STORE_EMAIL}</a>
      </div>
      )}
    </section>
  );
}
