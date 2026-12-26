"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import {
  getBankTheme,
  PAYMENT_ACCOUNT_COLUMNS,
  type PaymentAccount,
} from "../utils/payment-accounts";

export function PaymentAccountsAdmin({ supabase }: { supabase: SupabaseClient }) {
  const [accounts, setAccounts] = useState<PaymentAccount[]>([]);
  const [editing, setEditing] = useState<PaymentAccount | null>(null);
  const [formVersion, setFormVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const loadAccounts = useCallback(async () => {
    const { data, error } = await supabase
      .from("payment_accounts")
      .select(PAYMENT_ACCOUNT_COLUMNS)
      .order("created_at");

    if (error) {
      console.error(error);
      setMessage(
        "No se pudieron cargar las cuentas. Revisa que la migración de cuentas bancarias esté aplicada en Supabase."
      );
      return;
    }
    setAccounts((data ?? []) as PaymentAccount[]);
  }, [supabase]);

  useEffect(() => {
    // Load the saved accounts when the section opens.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAccounts();
  }, [loadAccounts]);

  function openForm(account: PaymentAccount | null) {
    setEditing(account);
    // A new key resets the uncontrolled fields.
    setFormVersion((version) => version + 1);
  }

  async function saveAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (field: string) => String(form.get(field) ?? "").trim();
    const values = {
      bank_name: read("bank_name"),
      account_type: read("account_type"),
      account_number: read("account_number"),
      holder_name: read("holder_name"),
      holder_document: read("holder_document"),
      swift_code: read("swift_code").toUpperCase() || null,
    };

    setSaving(true);
    setMessage("");
    const table = supabase.from("payment_accounts");
    const { data, error } = await (editing
      ? table.update(values).eq("id", editing.id).select("id")
      : table.insert(values).select("id"));
    setSaving(false);

    if (error || !data?.length) {
      setMessage(
        `No se pudo guardar la cuenta: ${error?.message ?? "sin permisos"}`
      );
      return;
    }

    openForm(null);
    setMessage("Cuenta guardada. Los clientes ya la ven al pagar.");
    await loadAccounts();
  }

  async function deleteAccount(account: PaymentAccount) {
    if (!window.confirm(`¿Eliminar la cuenta de ${account.bank_name}?`)) return;

    const { data, error } = await supabase
      .from("payment_accounts")
      .delete()
      .eq("id", account.id)
      .select("id");

    if (error || !data?.length) {
      setMessage(
        `No se pudo eliminar la cuenta: ${error?.message ?? "sin permisos"}`
      );
      return;
    }

    if (editing?.id === account.id) openForm(null);
    setMessage("Cuenta eliminada.");
    await loadAccounts();
  }

  return (
    <div className="admin-accounts">
      {message && (
        <p className="admin-message" role="status">
          {message}
        </p>
      )}

      {accounts.length > 0 && (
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
                </div>
                <div>
                  <dt>Titular</dt>
                  <dd>{account.holder_name}</dd>
                </div>
              </dl>
              <div className="admin-account-actions">
                <button type="button" onClick={() => openForm(account)}>
                  Editar
                </button>
                <button type="button" onClick={() => void deleteAccount(account)}>
                  Eliminar
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <form
        className="account-form admin-account-form"
        key={formVersion}
        onSubmit={saveAccount}
      >
        <h2>{editing ? "Editar cuenta" : "Agregar cuenta"}</h2>
        <label>
          Banco
          <input
            name="bank_name"
            defaultValue={editing?.bank_name}
            placeholder="Ejemplo: Banco Pichincha"
            minLength={2}
            maxLength={60}
            required
          />
        </label>
        <label>
          Tipo de cuenta
          <input
            name="account_type"
            defaultValue={editing?.account_type ?? "Cuenta de ahorros"}
            minLength={2}
            maxLength={60}
            required
          />
        </label>
        <label>
          Número de cuenta
          <input
            name="account_number"
            defaultValue={editing?.account_number}
            inputMode="numeric"
            pattern="[0-9\-]{5,30}"
            title="Solo números y guiones."
            autoComplete="off"
            required
          />
        </label>
        <label>
          Nombre del titular
          <input
            name="holder_name"
            defaultValue={editing?.holder_name}
            minLength={3}
            maxLength={100}
            autoComplete="off"
            required
          />
        </label>
        <label>
          Cédula o RUC
          <input
            name="holder_document"
            defaultValue={editing?.holder_document}
            inputMode="numeric"
            pattern="[0-9]{10,13}"
            title="Entre 10 y 13 números."
            autoComplete="off"
            required
          />
        </label>
        <label>
          Código SWIFT (opcional)
          <input
            name="swift_code"
            defaultValue={editing?.swift_code ?? ""}
            pattern="[A-Za-z0-9]{8,11}"
            title="Entre 8 y 11 letras o números."
            autoComplete="off"
          />
        </label>
        <button className="account-submit" disabled={saving}>
          {saving ? "Guardando..." : "Guardar cuenta"}
        </button>
        {editing && (
          <button
            type="button"
            className="account-switch"
            onClick={() => openForm(null)}
          >
            Cancelar edición
          </button>
        )}
      </form>
    </div>
  );
}
