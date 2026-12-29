"use client";

import { type FormEvent, useState } from "react";
import {
  formatMoney,
  formatQuoteNumber,
  getQuoteTotals,
  isQuotePaid,
  type Quote,
} from "../utils/quotes";
import { getSalesTotals, type RequestSale } from "../utils/request-sales";
import { normalizeText } from "../utils/text";

/** The other values of the list are the ids of the quotes. */
export const NEW_QUOTE = "new";

export function getCustomerQuotes(quotes: Quote[], customerName: string) {
  const customer = normalizeText(customerName);
  return quotes.filter(
    (quote) => normalizeText(quote.customer_name) === customer,
  );
}

type QuoteSelectProps = {
  quotes: Quote[];
  customer: string;
  value: string;
  onChange: (value: string) => void;
  /** Text of the empty value, for when a quote is not needed. */
  emptyLabel?: string;
};

export function QuoteSelect({
  quotes,
  customer,
  value,
  onChange,
  emptyLabel,
}: QuoteSelectProps) {
  const own = getCustomerQuotes(quotes, customer);
  const others = quotes.filter((quote) => !own.includes(quote));
  const toOption = (quote: Quote) => (
    <option key={quote.id} value={quote.id}>
      {formatQuoteNumber(quote.quote_number)} · {quote.customer_name} ·{" "}
      {isQuotePaid(quote)
        ? "Pagada"
        : `Debe ${formatMoney(getQuoteTotals(quote).balance)}`}
    </option>
  );

  return (
    <select value={value} onChange={(event) => onChange(event.target.value)}>
      {emptyLabel && <option value="">{emptyLabel}</option>}
      <option value={NEW_QUOTE}>Crear una proforma nueva</option>
      {own.length > 0 && (
        <optgroup label="De este cliente">{own.map(toOption)}</optgroup>
      )}
      {others.length > 0 && (
        <optgroup label={own.length > 0 ? "De otros clientes" : "Ya creadas"}>
          {others.map(toOption)}
        </optgroup>
      )}
    </select>
  );
}

type QuoteLinkFormProps = {
  /** The sale whose button was pressed. */
  sale: RequestSale;
  /** All the sales of the customer that can go to a quote. */
  sales: RequestSale[];
  quotes: Quote[];
  onSave: (saleIds: string[], quoteId: string | null) => Promise<void>;
  onClose: () => void;
};

/** Chooses which sales go together to a quote, and to which one. */
export function QuoteLinkForm({
  sale,
  sales,
  quotes,
  onSave,
  onClose,
}: QuoteLinkFormProps) {
  const [chosen, setChosen] = useState([sale.id]);
  const [target, setTarget] = useState(
    // The quote where the customer is still paying is the usual one.
    () =>
      getCustomerQuotes(quotes, sale.customer_name).find(
        (quote) => !isQuotePaid(quote),
      )?.id ?? NEW_QUOTE,
  );
  const [saving, setSaving] = useState(false);
  const chosenSales = sales.filter(({ id }) => chosen.includes(id));
  const quote = quotes.find(({ id }) => id === target);

  async function save(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    await onSave(
      chosenSales.map(({ id }) => id),
      quote?.id ?? null,
    );
    setSaving(false);
  }

  return (
    <form className="quote-payment sale-link" onSubmit={save}>
      <fieldset>
        <legend>¿Qué productos van a la proforma?</legend>
        {sales.map((item) => (
          <label key={item.id}>
            <input
              type="checkbox"
              checked={chosen.includes(item.id)}
              onChange={(event) =>
                setChosen(
                  event.target.checked
                    ? [...chosen, item.id]
                    : chosen.filter((id) => id !== item.id),
                )
              }
            />
            <span>
              {item.quantity > 1 && `${item.quantity} × `}
              {item.product}
            </span>
            <b>{formatMoney(getSalesTotals([item]).total)}</b>
          </label>
        ))}
      </fieldset>
      <label>
        ¿A cuál proforma?
        <QuoteSelect
          quotes={quotes}
          customer={sale.customer_name}
          value={target}
          onChange={setTarget}
        />
      </label>
      <button
        className="account-submit"
        disabled={saving || chosenSales.length === 0}
      >
        {saving
          ? "Guardando..."
          : `${quote ? `Agregar a ${formatQuoteNumber(quote.quote_number)}` : "Crear proforma"} · ${formatMoney(getSalesTotals(chosenSales).total)}`}
      </button>
      <button className="account-switch" type="button" onClick={onClose}>
        Cancelar
      </button>
    </form>
  );
}
