"use client";

import { type FormEvent, useState } from "react";
import {
  formatMoney,
  formatQuoteDate,
  getQuoteTotals,
  getToday,
  type Quote,
  type QuotePayment,
} from "../utils/quotes";

type QuotePaymentFormProps = {
  quote: Quote;
  /** Goes straight to the confirmation, with everything that is owed. */
  paysAll: boolean;
  onSave: (payment: QuotePayment) => Promise<void>;
  onClose: () => void;
};

/** Asks for the payment and shows the new balance before saving it. */
export function QuotePaymentForm({
  quote,
  paysAll,
  onSave,
  onClose,
}: QuotePaymentFormProps) {
  const { balance } = getQuoteTotals(quote);
  const [amount, setAmount] = useState(paysAll ? balance.toFixed(2) : "");
  const [date, setDate] = useState(getToday);
  const [detail, setDetail] = useState("");
  const [confirming, setConfirming] = useState(paysAll);
  const [saving, setSaving] = useState(false);

  const payment = { date, detail: detail.trim(), amount: Number(amount) };
  const nextBalance = getQuoteTotals({
    ...quote,
    payments: [...quote.payments, payment],
  }).balance;

  function review(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setConfirming(true);
  }

  async function confirm() {
    setSaving(true);
    await onSave(payment);
    setSaving(false);
  }

  if (confirming) {
    return (
      <div className="quote-payment" role="group" aria-label="Confirmar abono">
        <strong>
          {nextBalance === 0
            ? "¿Confirmas que ya pagó todo?"
            : "¿Confirmas este abono?"}
        </strong>
        <dl className="quote-totals">
          <div>
            <dt>Cliente</dt>
            <dd>{quote.customer_name}</dd>
          </div>
          <div>
            <dt>Fecha</dt>
            <dd>{formatQuoteDate(date)}</dd>
          </div>
          <div>
            <dt>Abono</dt>
            <dd>{formatMoney(payment.amount)}</dd>
          </div>
          <div>
            <dt>Quedará debiendo</dt>
            <dd>{formatMoney(nextBalance)}</dd>
          </div>
        </dl>
        {nextBalance === 0 && <p>La proforma pasará a Pagadas.</p>}
        <button
          className="account-submit"
          type="button"
          disabled={saving}
          onClick={() => void confirm()}
          autoFocus
        >
          {saving ? "Guardando..." : "Sí, confirmar"}
        </button>
        <button
          className="account-switch"
          type="button"
          disabled={saving}
          onClick={() => setConfirming(false)}
        >
          Corregir
        </button>
        <button
          className="account-switch"
          type="button"
          disabled={saving}
          onClick={onClose}
        >
          Cancelar
        </button>
      </div>
    );
  }

  return (
    <form className="quote-payment" onSubmit={review}>
      <div className="quote-pair">
        <label>
          Valor del abono ($)
          <input
            type="number"
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            min="0.01"
            max={balance}
            step="0.01"
            required
            autoFocus
          />
        </label>
        <label>
          Fecha
          <input
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
            required
          />
        </label>
      </div>
      <button
        className="quote-add"
        type="button"
        onClick={() => setAmount(balance.toFixed(2))}
      >
        Paga todo: {formatMoney(balance)}
      </button>
      <label>
        Detalle (opcional)
        <input
          value={detail}
          onChange={(event) => setDetail(event.target.value)}
          placeholder="Ejemplo: transferencia, efectivo"
          maxLength={120}
        />
      </label>
      <button className="account-submit">Continuar</button>
      <button className="account-switch" type="button" onClick={onClose}>
        Cancelar
      </button>
    </form>
  );
}
