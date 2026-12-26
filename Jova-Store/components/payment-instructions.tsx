"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import {
  getBankTheme,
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
  const [copyMessage, setCopyMessage] = useState("");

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

  async function copyValue(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopyMessage(`${label} copiado.`);
    } catch (error) {
      console.error("No se pudo copiar.", error);
      setCopyMessage("No se pudo copiar. Mantén presionado el dato para copiarlo.");
    }
  }

  const whatsappUrl = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(
    `Hola Jova Store, ${
      accounts.length > 0
        ? "les envío el comprobante de mi pago"
        : "necesito los datos para pagar mi pedido"
    }${orderNumber ? ` del pedido ${orderNumber}` : ""}.`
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
          Escríbenos por WhatsApp y te enviaremos los datos de la cuenta.
        </p>
      ) : (
        <div className="payment-accounts">
          {accounts.map((account) => (
            <article
              className={`payment-account bank-${getBankTheme(account.bank_name)}`}
              key={account.id}
            >
              <h4>{account.bank_name}</h4>
              <dl>
                <div>
                  <dt>{account.account_type}</dt>
                  <dd className="payment-number">{account.account_number}</dd>
                  <button
                    type="button"
                    onClick={() =>
                      void copyValue("Número de cuenta", account.account_number)
                    }
                    aria-label={`Copiar número de cuenta de ${account.bank_name}`}
                  >
                    Copiar
                  </button>
                </div>
                <div>
                  <dt>Titular</dt>
                  <dd>{account.holder_name}</dd>
                </div>
                <div>
                  <dt>Cédula</dt>
                  <dd>{account.holder_document}</dd>
                  <button
                    type="button"
                    onClick={() =>
                      void copyValue("Número de cédula", account.holder_document)
                    }
                    aria-label={`Copiar cédula del titular de ${account.bank_name}`}
                  >
                    Copiar
                  </button>
                </div>
                {account.swift_code && (
                  <div>
                    <dt>Código SWIFT</dt>
                    <dd>{account.swift_code}</dd>
                  </div>
                )}
              </dl>
            </article>
          ))}
        </div>
      )}

      <p className="payment-copy-status" role="status">
        {copyMessage}
      </p>

      <div className="payment-contact">
        <a href={whatsappUrl} target="_blank" rel="noreferrer">
          {accounts.length > 0 ? "Enviar por WhatsApp" : "Pedir datos por WhatsApp"}
        </a>
        <a href={`mailto:${STORE_EMAIL}`}>{STORE_EMAIL}</a>
      </div>
    </section>
  );
}
