"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { getErrorMessage, NO_PERMISSION } from "../utils/error-message";
import { downloadQuoteImage } from "../utils/quote-image";
import {
  formatMoney,
  formatQuoteDate,
  formatQuoteNumber,
  getQuoteTotals,
  getToday,
  isQuotePaid,
  matchesQuote,
  type Quote,
  QUOTE_COLUMNS,
} from "../utils/quotes";

type QuotesAdminProps = {
  supabase: SupabaseClient;
  products: { id: string; name: string; price: number | string }[];
};

// Numbers stay as text while they are typed.
type DraftItem = {
  key: string;
  name: string;
  description: string;
  quantity: string;
  price: string;
};
type DraftPayment = { key: string; date: string; detail: string; amount: string };
type Draft = {
  id: string | null;
  number: number | null;
  customerName: string;
  customerPhone: string;
  date: string;
  items: DraftItem[];
  payments: DraftPayment[];
  shippingCost: string;
  notes: string;
};

const newItem = (): DraftItem => ({
  key: crypto.randomUUID(),
  name: "",
  description: "",
  quantity: "1",
  price: "",
});

const newPayment = (): DraftPayment => ({
  key: crypto.randomUUID(),
  date: getToday(),
  detail: "",
  amount: "",
});

const newDraft = (): Draft => ({
  id: null,
  number: null,
  customerName: "",
  customerPhone: "",
  date: getToday(),
  items: [newItem()],
  payments: [],
  shippingCost: "0",
  notes: "",
});

function toDraft(quote: Quote): Draft {
  return {
    id: quote.id,
    number: quote.quote_number,
    customerName: quote.customer_name,
    customerPhone: quote.customer_phone ?? "",
    date: quote.quote_date,
    items: quote.items.map((item) => ({
      key: crypto.randomUUID(),
      name: item.name,
      description: item.description,
      quantity: String(item.quantity),
      price: String(item.price),
    })),
    payments: quote.payments.map((payment) => ({
      key: crypto.randomUUID(),
      date: payment.date,
      detail: payment.detail,
      amount: String(payment.amount),
    })),
    shippingCost: String(quote.shipping_cost),
    notes: quote.notes ?? "",
  };
}

function toValues(draft: Draft) {
  return {
    customer_name: draft.customerName.trim(),
    customer_phone: draft.customerPhone.trim() || null,
    quote_date: draft.date,
    items: draft.items.map((item) => ({
      name: item.name.trim(),
      description: item.description.trim(),
      quantity: Number(item.quantity),
      price: Number(item.price),
    })),
    payments: draft.payments.map((payment) => ({
      date: payment.date,
      detail: payment.detail.trim(),
      amount: Number(payment.amount),
    })),
    shipping_cost: Number(draft.shippingCost),
    notes: draft.notes.trim() || null,
  };
}

export function QuotesAdmin({ supabase, products }: QuotesAdminProps) {
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [search, setSearch] = useState("");
  const [showPaid, setShowPaid] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const loadAll = useCallback(async () => {
    const { data, error } = await supabase
      .from("quotes")
      .select(QUOTE_COLUMNS)
      .order("quote_number", { ascending: false });

    setLoading(false);
    if (error) {
      setMessage(`No se pudieron cargar las proformas. ${getErrorMessage(error)}`);
      return;
    }
    setQuotes((data ?? []) as Quote[]);
  }, [supabase]);

  useEffect(() => {
    // Load the saved quotes when the section opens.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAll();
  }, [loadAll]);

  function openDraft(next: Draft | null) {
    setDraft(next);
    setMessage("");
    window.scrollTo(0, 0);
  }

  function change(values: Partial<Draft>) {
    setDraft((current) => current && { ...current, ...values });
  }

  function changeItem(key: string, values: Partial<DraftItem>) {
    setDraft(
      (current) =>
        current && {
          ...current,
          items: current.items.map((item) =>
            item.key === key ? { ...item, ...values } : item
          ),
        }
    );
  }

  function changePayment(key: string, values: Partial<DraftPayment>) {
    setDraft(
      (current) =>
        current && {
          ...current,
          payments: current.payments.map((payment) =>
            payment.key === key ? { ...payment, ...values } : payment
          ),
        }
    );
  }

  function changeItemName(item: DraftItem, name: string) {
    const product = products.find((option) => option.name === name);
    changeItem(item.key, {
      name,
      // A product of the store brings its price, which can still be changed.
      ...(product ? { price: String(product.price) } : {}),
    });
  }

  async function download(quote: Quote) {
    try {
      await downloadQuoteImage(quote);
      return true;
    } catch (error) {
      setMessage(`No se pudo crear la imagen. ${getErrorMessage(error)}`);
      return false;
    }
  }

  async function saveQuote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const downloads = submitter?.getAttribute("value") === "download";

    setSaving(true);
    setMessage("");
    const table = supabase.from("quotes");
    const { data, error } = await (draft.id
      ? table.update(toValues(draft)).eq("id", draft.id).select(QUOTE_COLUMNS)
      : table.insert(toValues(draft)).select(QUOTE_COLUMNS));

    if (error || !data?.length) {
      setMessage(
        `No se pudo guardar la proforma. ${getErrorMessage(error, NO_PERMISSION)}`
      );
      setSaving(false);
      return;
    }

    const saved = data[0] as Quote;
    openDraft(null);
    const paid = isQuotePaid(saved);
    // Show the section where the quote is now.
    setShowPaid(paid);
    setMessage(
      `Proforma ${formatQuoteNumber(saved.quote_number)} guardada${paid ? " en Pagadas" : ""}.`
    );
    if (downloads) await download(saved);
    await loadAll();
    setSaving(false);
  }

  async function deleteQuote(quote: Quote) {
    const label = `${formatQuoteNumber(quote.quote_number)} de ${quote.customer_name}`;
    if (!window.confirm(`¿Eliminar la proforma ${label}? No se puede recuperar.`)) {
      return;
    }

    const { data, error } = await supabase
      .from("quotes")
      .delete()
      .eq("id", quote.id)
      .select("id");
    if (error || !data?.length) {
      setMessage(
        `No se pudo eliminar la proforma. ${getErrorMessage(error, NO_PERMISSION)}`
      );
      return;
    }
    setMessage(`Proforma ${label} eliminada.`);
    await loadAll();
  }

  const notice = message && (
    <p className="admin-message" role="status">
      {message}
    </p>
  );

  if (!draft) {
    const foundQuotes = quotes.filter((quote) => matchesQuote(quote, search));
    const paidQuotes = foundQuotes.filter(isQuotePaid);
    const pendingQuotes = foundQuotes.filter((quote) => !isQuotePaid(quote));
    const visibleQuotes = showPaid ? paidQuotes : pendingQuotes;
    return (
      <div className="admin-accounts">
        {notice}
        <button
          className="account-submit quote-new"
          type="button"
          onClick={() => openDraft(newDraft())}
        >
          Nueva proforma
        </button>
        {!loading && quotes.length === 0 && (
          <p>Todavía no hay proformas. Crea la primera con el botón de arriba.</p>
        )}
        {quotes.length > 0 && (
          <label className="quote-search">
            Buscar proforma
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Nombre del cliente o número"
            />
          </label>
        )}
        {quotes.length > 0 && (
          <div className="quote-tabs" role="group" aria-label="Estado de las proformas">
            <button
              type="button"
              aria-pressed={!showPaid}
              onClick={() => setShowPaid(false)}
            >
              Pendientes <b>{pendingQuotes.length}</b>
            </button>
            <button
              type="button"
              aria-pressed={showPaid}
              onClick={() => setShowPaid(true)}
            >
              Pagadas <b>{paidQuotes.length}</b>
            </button>
          </div>
        )}
        {quotes.length > 0 && visibleQuotes.length === 0 && (
          <p role="status">
            {foundQuotes.length > 0 && search.trim()
              ? `Lo que buscas está en ${showPaid ? "Pendientes" : "Pagadas"}.`
              : search.trim()
                ? "No hay proformas con ese nombre o número."
                : showPaid
                  ? "Todavía no hay proformas pagadas."
                  : "No hay proformas pendientes de pago."}
          </p>
        )}
        <ul className="admin-promo-list">
          {visibleQuotes.map((quote) => {
            const { total, balance } = getQuoteTotals(quote);
            const paid = isQuotePaid(quote);
            return (
              <li key={quote.id}>
                <div className="admin-promo-info">
                  <b className="quote-number">
                    {formatQuoteNumber(quote.quote_number)}
                  </b>
                  <strong>{quote.customer_name}</strong>
                  <span>
                    {formatQuoteDate(quote.quote_date)} · Total{" "}
                    {formatMoney(total)}
                  </span>
                  <span className={paid ? "quote-paid" : "quote-pending"}>
                    {paid ? "Pagada" : `Debe ${formatMoney(balance)}`}
                  </span>
                </div>
                <div className="admin-account-actions">
                  <button type="button" onClick={() => void download(quote)}>
                    Descargar
                  </button>
                  <button type="button" onClick={() => openDraft(toDraft(quote))}>
                    Editar
                  </button>
                  <button type="button" onClick={() => void deleteQuote(quote)}>
                    Eliminar
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  const totals = getQuoteTotals(toValues(draft));

  return (
    <div className="admin-accounts">
      {notice}
      <form className="account-form admin-account-form" onSubmit={saveQuote}>
        <h2>
          {draft.number
            ? `Editar proforma ${formatQuoteNumber(draft.number)}`
            : "Nueva proforma"}
        </h2>
        <label>
          Cliente
          <input
            value={draft.customerName}
            onChange={(event) => change({ customerName: event.target.value })}
            minLength={2}
            maxLength={120}
            required
          />
        </label>
        <div className="quote-pair">
          <label>
            Teléfono (opcional)
            <input
              type="tel"
              value={draft.customerPhone}
              onChange={(event) => change({ customerPhone: event.target.value })}
              maxLength={30}
            />
          </label>
          <label>
            Fecha
            <input
              type="date"
              value={draft.date}
              onChange={(event) => change({ date: event.target.value })}
              required
            />
          </label>
        </div>

        <h3>Productos</h3>
        <p className="admin-promo-example">
          Escribe cualquier producto bajo pedido. Si ya está en tu tienda,
          elígelo de la lista y se llena el precio.
        </p>
        <datalist id="quote-products">
          {products.map((product) => (
            <option key={product.id} value={product.name} />
          ))}
        </datalist>
        {draft.items.map((item, index) => (
          <fieldset className="quote-row" key={item.key}>
            <legend>Producto {index + 1}</legend>
            <label>
              Nombre
              <input
                value={item.name}
                onChange={(event) => changeItemName(item, event.target.value)}
                list="quote-products"
                maxLength={120}
                required
              />
            </label>
            <label>
              Descripción (opcional)
              <textarea
                value={item.description}
                onChange={(event) =>
                  changeItem(item.key, { description: event.target.value })
                }
                placeholder="Ejemplo: edición especial, llega en 3 semanas"
                maxLength={300}
                rows={2}
              />
            </label>
            <div className="quote-pair">
              <label>
                Cantidad
                <input
                  type="number"
                  value={item.quantity}
                  onChange={(event) =>
                    changeItem(item.key, { quantity: event.target.value })
                  }
                  min={1}
                  max={999}
                  step={1}
                  required
                />
              </label>
              <label>
                Precio de cada uno ($)
                <input
                  type="number"
                  value={item.price}
                  onChange={(event) =>
                    changeItem(item.key, { price: event.target.value })
                  }
                  min={0}
                  max={99999}
                  step="0.01"
                  required
                />
              </label>
            </div>
            {draft.items.length > 1 && (
              <button
                className="quote-remove"
                type="button"
                onClick={() =>
                  change({
                    items: draft.items.filter(({ key }) => key !== item.key),
                  })
                }
              >
                Quitar producto
              </button>
            )}
          </fieldset>
        ))}
        <button
          className="quote-add"
          type="button"
          disabled={draft.items.length >= 100}
          onClick={() => change({ items: [...draft.items, newItem()] })}
        >
          + Agregar producto
        </button>
        <label>
          Envío / entrega ($)
          <input
            type="number"
            value={draft.shippingCost}
            onChange={(event) => change({ shippingCost: event.target.value })}
            min={0}
            max={99999}
            step="0.01"
            required
          />
        </label>

        <h3>Abonos</h3>
        {draft.payments.map((payment, index) => (
          <fieldset className="quote-row" key={payment.key}>
            <legend>Abono {index + 1}</legend>
            <div className="quote-pair">
              <label>
                Fecha
                <input
                  type="date"
                  value={payment.date}
                  onChange={(event) =>
                    changePayment(payment.key, { date: event.target.value })
                  }
                  required
                />
              </label>
              <label>
                Valor ($)
                <input
                  type="number"
                  value={payment.amount}
                  onChange={(event) =>
                    changePayment(payment.key, { amount: event.target.value })
                  }
                  min="0.01"
                  max={99999}
                  step="0.01"
                  required
                />
              </label>
            </div>
            <label>
              Detalle (opcional)
              <input
                value={payment.detail}
                onChange={(event) =>
                  changePayment(payment.key, { detail: event.target.value })
                }
                placeholder="Ejemplo: transferencia, descuento"
                maxLength={120}
              />
            </label>
            <button
              className="quote-remove"
              type="button"
              onClick={() =>
                change({
                  payments: draft.payments.filter(
                    ({ key }) => key !== payment.key
                  ),
                })
              }
            >
              Quitar abono
            </button>
          </fieldset>
        ))}
        <button
          className="quote-add"
          type="button"
          disabled={draft.payments.length >= 100}
          onClick={() => change({ payments: [...draft.payments, newPayment()] })}
        >
          + Agregar abono
        </button>

        <label>
          Notas para el cliente (opcional)
          <textarea
            value={draft.notes}
            onChange={(event) => change({ notes: event.target.value })}
            maxLength={500}
            rows={3}
          />
        </label>

        <dl className="quote-totals">
          <div>
            <dt>Total</dt>
            <dd>{formatMoney(totals.total)}</dd>
          </div>
          <div>
            <dt>Abonado</dt>
            <dd>{formatMoney(totals.paid)}</dd>
          </div>
          <div>
            <dt>Saldo pendiente</dt>
            <dd>{formatMoney(totals.balance)}</dd>
          </div>
        </dl>

        <button className="account-submit" value="download" disabled={saving}>
          {saving ? "Guardando..." : "Guardar y descargar imagen"}
        </button>
        <button className="quote-add" value="save" disabled={saving}>
          Solo guardar
        </button>
        <button
          className="account-switch"
          type="button"
          onClick={() => {
            if (window.confirm("¿Salir sin guardar los cambios?")) openDraft(null);
          }}
        >
          Volver a las proformas
        </button>
      </form>
    </div>
  );
}
