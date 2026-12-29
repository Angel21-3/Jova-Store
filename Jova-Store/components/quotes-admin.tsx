"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { getErrorMessage, NO_PERMISSION } from "../utils/error-message";
import { downloadQuoteImage } from "../utils/quote-image";
import {
  DELIVERY_MARGIN,
  formatLongDate,
  formatMoney,
  formatQuoteDate,
  formatQuoteNumber,
  getDeliveryLimits,
  getQuoteTotals,
  getToday,
  isQuotePaid,
  matchesQuote,
  type Quote,
  type QuotePayment,
  QUOTE_COLUMNS,
} from "../utils/quotes";
import { QuotePaymentForm } from "./quote-payment-form";
import {
  getProductSuggestions,
  type StoreProduct,
  SuggestInput,
} from "./suggest-input";

type QuotesAdminProps = {
  supabase: SupabaseClient;
  products: StoreProduct[];
};

const ITEM_MARKS = { storage: "En bodega", delivered: "Entregado" } as const;

// Numbers stay as text while they are typed. What was already saved starts
// closed, as one line, so a long quote needs little scrolling.
type DraftItem = {
  key: string;
  open: boolean;
  name: string;
  description: string;
  showDescription: boolean;
  quantity: string;
  price: string;
  // Only a product that was already saved can be marked.
  saved: boolean;
  mark: ItemMark | null;
  saleId?: string;
};
type ItemMark = keyof typeof ITEM_MARKS;
type DraftPart = "client" | "items" | "payments";
type DraftPayment = {
  key: string;
  open: boolean;
  date: string;
  detail: string;
  amount: string;
};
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
  open: true,
  name: "",
  description: "",
  showDescription: false,
  quantity: "1",
  price: "",
  saved: false,
  mark: null,
});

const newPayment = (): DraftPayment => ({
  key: crypto.randomUUID(),
  open: true,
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
      open: false,
      name: item.name,
      description: item.description,
      showDescription: Boolean(item.description),
      quantity: String(item.quantity),
      price: String(item.price),
      saved: true,
      mark: item.delivered ? "delivered" : item.in_storage ? "storage" : null,
      saleId: item.sale_id,
    })),
    payments: quote.payments.map((payment) => ({
      key: crypto.randomUUID(),
      open: false,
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
      ...(item.mark === "delivered" ? { delivered: true } : {}),
      ...(item.mark === "storage" ? { in_storage: true } : {}),
      ...(item.saleId ? { sale_id: item.saleId } : {}),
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

/** A closed row is not validated, so it only closes when it is complete. */
function isRowComplete(button: HTMLButtonElement) {
  // A fieldset does not check its own fields.
  const invalid = button
    .closest("fieldset")
    ?.querySelector<HTMLInputElement>("input:invalid, textarea:invalid");
  invalid?.reportValidity();
  return !invalid;
}

export function QuotesAdmin({ supabase, products }: QuotesAdminProps) {
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [search, setSearch] = useState("");
  const [showPaid, setShowPaid] = useState(false);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [paysAll, setPaysAll] = useState(false);
  const [part, setPart] = useState<DraftPart>("client");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [blockedKey, setBlockedKey] = useState<string | null>(null);
  // While it is a list, pressing a product adds it to the sum.
  const [selectedKeys, setSelectedKeys] = useState<string[] | null>(null);

  const loadAll = useCallback(async () => {
    const { data, error } = await supabase
      .from("quotes")
      .select(QUOTE_COLUMNS)
      .order("quote_number", { ascending: false });

    setLoading(false);
    if (error) {
      setMessage(
        `No se pudieron cargar las proformas. ${getErrorMessage(error)}`,
      );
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
    setPayingId(null);
    setBlockedKey(null);
    setSelectedKeys(null);
    // An existing quote is opened to add something to it.
    setPart(next?.id ? "items" : "client");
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
            item.key === key ? { ...item, ...values } : item,
          ),
        },
    );
  }

  function changePayment(key: string, values: Partial<DraftPayment>) {
    setDraft(
      (current) =>
        current && {
          ...current,
          payments: current.payments.map((payment) =>
            payment.key === key ? { ...payment, ...values } : payment,
          ),
        },
    );
  }

  function chooseProduct(item: DraftItem, id: string) {
    const product = products.find((option) => option.id === id);
    if (!product) return;
    // A product of the store brings its price, which can still be changed.
    changeItem(item.key, { name: product.name, price: String(product.price) });
  }

  function toggleMark(item: DraftItem, mark: ItemMark) {
    if (!draft) return;
    const nextMark = item.mark === mark ? null : mark;
    const items = draft.items.map((option) =>
      option.key === item.key ? { ...option, mark: nextMark } : option,
    );
    // Only what the customer takes home depends on the payments.
    const isBlocked =
      nextMark === "delivered" &&
      getDeliveryLimits(toValues({ ...draft, items })).isOver;
    setBlockedKey(isBlocked ? item.key : null);
    if (!isBlocked) change({ items });
  }

  function toggleSelected(key: string) {
    setSelectedKeys(
      (current) =>
        current &&
        (current.includes(key)
          ? current.filter((option) => option !== key)
          : [...current, key]),
    );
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

  async function addPayment(quote: Quote, payment: QuotePayment) {
    setMessage("");
    // Read it again, so a payment added on another device is not lost.
    const { data: current, error: readError } = await supabase
      .from("quotes")
      .select(QUOTE_COLUMNS)
      .eq("id", quote.id)
      .maybeSingle();
    if (readError || !current) {
      setMessage(
        `No se pudo guardar el abono. ${getErrorMessage(readError, NO_PERMISSION)}`,
      );
      return;
    }

    const latest = current as Quote;
    const { balance } = getQuoteTotals(latest);
    if (payment.amount > balance) {
      setPayingId(null);
      setMessage(
        `El abono no se guardó: la proforma cambió y ahora debe ${formatMoney(balance)}.`,
      );
      await loadAll();
      return;
    }

    const { data, error } = await supabase
      .from("quotes")
      .update({ payments: [...latest.payments, payment] })
      .eq("id", quote.id)
      .select(QUOTE_COLUMNS);
    if (error || !data?.length) {
      setMessage(
        `No se pudo guardar el abono. ${getErrorMessage(error, NO_PERMISSION)}`,
      );
      return;
    }

    const saved = data[0] as Quote;
    const paid = isQuotePaid(saved);
    setPayingId(null);
    setShowPaid(paid);
    setMessage(
      `Abono de ${formatMoney(payment.amount)} confirmado. ${formatQuoteNumber(saved.quote_number)} ${
        paid
          ? "quedó pagada."
          : `ahora debe ${formatMoney(getQuoteTotals(saved).balance)}.`
      }`,
    );
    await loadAll();
    window.scrollTo(0, 0);
  }

  // A hidden field cannot show its error, so open the section that has it.
  function showInvalidField(event: FormEvent<HTMLFormElement>) {
    const first = event.currentTarget.querySelector(
      "input:invalid, textarea:invalid",
    );
    if (event.target !== first) return;
    const invalidPart =
      first?.closest<HTMLElement>("[data-part]")?.dataset.part;
    if (invalidPart && invalidPart !== part) {
      flushSync(() => setPart(invalidPart as DraftPart));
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
        `No se pudo guardar la proforma. ${getErrorMessage(error, NO_PERMISSION)}`,
      );
      window.scrollTo(0, 0);
      setSaving(false);
      return;
    }

    const saved = data[0] as Quote;
    // What is in storage was already ordered, so it leaves "Por pedir".
    const storedSales = saved.items.flatMap((item) =>
      item.in_storage && item.sale_id ? [item.sale_id] : [],
    );
    const { error: salesError } = storedSales.length
      ? await supabase
          .from("request_sales")
          .update({ status: "pedido" })
          .in("id", storedSales)
          .eq("status", "por_pedir")
      : { error: null };
    openDraft(null);
    const paid = isQuotePaid(saved);
    // Show the section where the quote is now.
    setShowPaid(paid);
    setMessage(
      `Proforma ${formatQuoteNumber(saved.quote_number)} guardada${paid ? " en Pagadas" : ""}.${
        salesError
          ? ` Pero lo que está en bodega sigue en "Por pedir" en Ventas. ${getErrorMessage(salesError)}`
          : ""
      }`,
    );
    if (downloads) await download(saved);
    await loadAll();
    setSaving(false);
  }

  async function deleteQuote(quote: Quote) {
    const label = `${formatQuoteNumber(quote.quote_number)} de ${quote.customer_name}`;
    if (
      !window.confirm(`¿Eliminar la proforma ${label}? No se puede recuperar.`)
    ) {
      return;
    }

    const { data, error } = await supabase
      .from("quotes")
      .delete()
      .eq("id", quote.id)
      .select("id");
    if (error || !data?.length) {
      setMessage(
        `No se pudo eliminar la proforma. ${getErrorMessage(error, NO_PERMISSION)}`,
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
          <p>
            Todavía no hay proformas. Crea la primera con el botón de arriba.
          </p>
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
          <div
            className="quote-tabs"
            role="group"
            aria-label="Estado de las proformas"
          >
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
        <ul className="admin-promo-list quote-list">
          {visibleQuotes.map((quote) => {
            const { total, paid: paidAmount, balance } = getQuoteTotals(quote);
            const paid = isQuotePaid(quote);
            return (
              <li key={quote.id}>
                <div className="quote-summary">
                  <div>
                    <strong>{quote.customer_name}</strong>
                    <span>
                      {formatQuoteNumber(quote.quote_number)} ·{" "}
                      {formatLongDate(quote.quote_date, true)}
                    </span>
                  </div>
                  <div>
                    <strong>{formatMoney(total)}</strong>
                    <span className={paid ? "quote-paid" : "quote-pending"}>
                      {paid ? "Pagada" : `Debe ${formatMoney(balance)}`}
                    </span>
                  </div>
                  <progress
                    value={Math.min(paidAmount, total)}
                    max={total || 1}
                    aria-label={`Abonado ${formatMoney(paidAmount)} de ${formatMoney(total)}`}
                  />
                </div>
                <div className="admin-account-actions">
                  {balance > 0 && payingId !== quote.id && (
                    <div className="quote-pay">
                      <button
                        type="button"
                        onClick={() => {
                          setPaysAll(false);
                          setPayingId(quote.id);
                        }}
                      >
                        Abonar
                      </button>
                      <button
                        className="quote-pay-all"
                        type="button"
                        onClick={() => {
                          setPaysAll(true);
                          setPayingId(quote.id);
                        }}
                      >
                        ✓ Pagada
                      </button>
                    </div>
                  )}
                  <button type="button" onClick={() => void download(quote)}>
                    Descargar
                  </button>
                  <button
                    type="button"
                    onClick={() => openDraft(toDraft(quote))}
                  >
                    Editar
                  </button>
                  <button type="button" onClick={() => void deleteQuote(quote)}>
                    Eliminar
                  </button>
                </div>
                {payingId === quote.id && (
                  <QuotePaymentForm
                    quote={quote}
                    paysAll={paysAll}
                    onSave={(payment) => addPayment(quote, payment)}
                    onClose={() => setPayingId(null)}
                  />
                )}
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  const totals = getQuoteTotals(toValues(draft));
  const deliveries = getDeliveryLimits(toValues(draft));
  const stored = getQuoteTotals({
    items: toValues(draft).items.filter((item) => item.in_storage),
    payments: [],
    shipping_cost: 0,
  }).total;
  const closedItems = draft.items.filter((item) => !item.open);
  const selectedItems = closedItems.filter((item) =>
    selectedKeys?.includes(item.key),
  );
  const selectedTotal = getQuoteTotals({
    items: toValues({ ...draft, items: selectedItems }).items,
    payments: [],
    shipping_cost: 0,
  }).total;
  const suggestions = getProductSuggestions(products);

  return (
    <div className="admin-accounts">
      {notice}
      <form
        className="account-form admin-account-form"
        onSubmit={saveQuote}
        onInvalidCapture={showInvalidField}
      >
        <h2>
          {draft.number
            ? `Editar proforma ${formatQuoteNumber(draft.number)}`
            : "Nueva proforma"}
        </h2>
        <div
          className="quote-tabs"
          role="group"
          aria-label="Partes de la proforma"
        >
          <button
            type="button"
            aria-pressed={part === "client"}
            onClick={() => setPart("client")}
          >
            Cliente
          </button>
          <button
            type="button"
            aria-pressed={part === "items"}
            onClick={() => setPart("items")}
          >
            Productos <b>{draft.items.length}</b>
          </button>
          <button
            type="button"
            aria-pressed={part === "payments"}
            onClick={() => setPart("payments")}
          >
            Abonos <b>{draft.payments.length}</b>
          </button>
        </div>

        <div
          className="quote-section"
          data-part="client"
          hidden={part !== "client"}
        >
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
                onChange={(event) =>
                  change({ customerPhone: event.target.value })
                }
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

          <label>
            Notas para el cliente (opcional)
            <textarea
              value={draft.notes}
              onChange={(event) => change({ notes: event.target.value })}
              maxLength={500}
              rows={3}
            />
          </label>
          {!draft.id && (
            <button
              className="quote-add"
              type="button"
              onClick={() => setPart("items")}
            >
              Seguir con los productos
            </button>
          )}
        </div>

        <div
          className="quote-section"
          data-part="items"
          hidden={part !== "items"}
        >
          <p className="admin-promo-example">
            Escribe cualquier producto bajo pedido. Si ya está en tu tienda,
            elígelo de la lista y se llena el precio.
          </p>
          {draft.id && totals.total > 0 && (
            <p className="quote-delivery">
              Entregado <b>{formatMoney(deliveries.delivered)}</b> · Puede
              llevarse{" "}
              <b>
                {formatMoney(
                  Math.max(0, deliveries.limit - deliveries.delivered),
                )}
              </b>{" "}
              más
              {totals.balance > 0 &&
                ` (sus abonos menos ${formatMoney(DELIVERY_MARGIN)})`}
              {stored > 0 && (
                <>
                  {" "}
                  · En bodega <b>{formatMoney(stored)}</b>
                </>
              )}
            </p>
          )}
          {!selectedKeys && closedItems.length > 1 && (
            <button
              className="quote-add"
              type="button"
              onClick={() => {
                setBlockedKey(null);
                setSelectedKeys([]);
              }}
            >
              Sumar productos
            </button>
          )}
          {selectedKeys && (
            <p className="quote-delivery">
              Toca los productos que quieres sumar.
            </p>
          )}
          {draft.items.map((item, index) =>
            !item.open && selectedKeys ? (
              <button
                className="quote-line quote-select"
                key={item.key}
                type="button"
                aria-pressed={selectedKeys.includes(item.key)}
                onClick={() => toggleSelected(item.key)}
              >
                <i aria-hidden="true">
                  {selectedKeys.includes(item.key) && "✓"}
                </i>
                <span>
                  <strong>{item.name}</strong>
                  {item.quantity} × {formatMoney(Number(item.price))}
                  {item.mark && ` · ${ITEM_MARKS[item.mark]}`}
                </span>
                <b>{formatMoney(Number(item.price) * Number(item.quantity))}</b>
              </button>
            ) : !item.open ? (
              <div className="quote-item-line" key={item.key}>
                <button
                  className="quote-line"
                  type="button"
                  onClick={() => changeItem(item.key, { open: true })}
                >
                  <span>
                    <strong>{item.name}</strong>
                    {item.quantity} × {formatMoney(Number(item.price))}
                  </span>
                  <b>Cambiar</b>
                </button>
                {item.saved && (
                  <div className="quote-marks">
                    {(Object.keys(ITEM_MARKS) as ItemMark[]).map((mark) => (
                      <button
                        type="button"
                        key={mark}
                        data-mark={mark}
                        aria-pressed={item.mark === mark}
                        aria-label={`${ITEM_MARKS[mark]}: ${item.name}`}
                        onClick={() => toggleMark(item, mark)}
                      >
                        <i aria-hidden="true">{item.mark === mark && "✓"}</i>
                        {ITEM_MARKS[mark]}
                      </button>
                    ))}
                  </div>
                )}
                {blockedKey === item.key && (
                  <p className="quote-blocked" role="alert">
                    No puedes entregarlo todavía: ha abonado{" "}
                    {formatMoney(totals.paid)} y puede llevarse hasta{" "}
                    {formatMoney(deliveries.limit)}. Ya tiene entregado{" "}
                    {formatMoney(deliveries.delivered)}.
                  </p>
                )}
              </div>
            ) : (
              <fieldset className="quote-row" key={item.key}>
                <legend>Producto {index + 1}</legend>
                <div className="quote-item">
                  <SuggestInput
                    label="Nombre"
                    value={item.name}
                    options={suggestions}
                    onChange={(name) => changeItem(item.key, { name })}
                    onChoose={({ id }) => chooseProduct(item, id)}
                    placeholder="Escribe o busca en tu tienda"
                    maxLength={120}
                    // Only a product that was just added starts without a name.
                    autoFocus={!item.name}
                    required
                  />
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
                    Precio ($)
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
                {item.showDescription && (
                  <label>
                    Descripción
                    <textarea
                      value={item.description}
                      onChange={(event) =>
                        changeItem(item.key, {
                          description: event.target.value,
                        })
                      }
                      placeholder="Ejemplo: edición especial, llega en 3 semanas"
                      maxLength={300}
                      rows={2}
                      autoFocus={!item.description}
                    />
                  </label>
                )}
                <div className="quote-row-actions">
                  <button
                    className="quote-describe"
                    type="button"
                    onClick={(event) => {
                      if (isRowComplete(event.currentTarget)) {
                        changeItem(item.key, { open: false });
                      }
                    }}
                  >
                    Listo
                  </button>
                  {!item.showDescription && (
                    <button
                      className="quote-describe"
                      type="button"
                      onClick={() =>
                        changeItem(item.key, { showDescription: true })
                      }
                    >
                      + Descripción
                    </button>
                  )}
                  {draft.items.length > 1 && (
                    <button
                      className="quote-remove"
                      type="button"
                      onClick={() =>
                        change({
                          items: draft.items.filter(
                            ({ key }) => key !== item.key,
                          ),
                        })
                      }
                    >
                      Quitar
                    </button>
                  )}
                </div>
              </fieldset>
            ),
          )}
          {selectedKeys && (
            <div className="quote-sum">
              <p role="status">
                {selectedItems.length === 1
                  ? "1 producto"
                  : `${selectedItems.length} productos`}
                <strong>{formatMoney(selectedTotal)}</strong>
              </p>
              <button
                type="button"
                onClick={() =>
                  setSelectedKeys(
                    selectedItems.length === closedItems.length
                      ? []
                      : closedItems.map(({ key }) => key),
                  )
                }
              >
                {selectedItems.length === closedItems.length
                  ? "Ninguno"
                  : "Todos"}
              </button>
              <button type="button" onClick={() => setSelectedKeys(null)}>
                Listo
              </button>
            </div>
          )}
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
        </div>

        <div
          className="quote-section"
          data-part="payments"
          hidden={part !== "payments"}
        >
          <button
            className="quote-add"
            type="button"
            disabled={draft.payments.length >= 100}
            onClick={() =>
              change({ payments: [...draft.payments, newPayment()] })
            }
          >
            + Agregar abono
          </button>
          {draft.payments.length === 0 && <p>Todavía no hay abonos.</p>}
          {draft.payments
            .map((payment, index) =>
              !payment.open ? (
                <button
                  className="quote-line"
                  key={payment.key}
                  type="button"
                  onClick={() => changePayment(payment.key, { open: true })}
                >
                  <span>
                    <strong>{formatMoney(Number(payment.amount))}</strong>
                    {formatQuoteDate(payment.date)}
                    {payment.detail && ` · ${payment.detail}`}
                  </span>
                  <b>Cambiar</b>
                </button>
              ) : (
                <fieldset className="quote-row" key={payment.key}>
                  <legend>Abono {index + 1}</legend>
                  <div className="quote-pair">
                    <label>
                      Fecha
                      <input
                        type="date"
                        value={payment.date}
                        onChange={(event) =>
                          changePayment(payment.key, {
                            date: event.target.value,
                          })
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
                          changePayment(payment.key, {
                            amount: event.target.value,
                          })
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
                        changePayment(payment.key, {
                          detail: event.target.value,
                        })
                      }
                      placeholder="Ejemplo: transferencia, descuento"
                      maxLength={120}
                    />
                  </label>
                  <div className="quote-row-actions">
                    <button
                      className="quote-describe"
                      type="button"
                      onClick={(event) => {
                        if (isRowComplete(event.currentTarget)) {
                          changePayment(payment.key, { open: false });
                        }
                      }}
                    >
                      Listo
                    </button>
                    <button
                      className="quote-remove"
                      type="button"
                      onClick={() =>
                        change({
                          payments: draft.payments.filter(
                            ({ key }) => key !== payment.key,
                          ),
                        })
                      }
                    >
                      Quitar abono
                    </button>
                  </div>
                </fieldset>
              ),
            )
            // The newest one goes first, next to the button that adds it.
            .reverse()}
        </div>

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
            if (window.confirm("¿Salir sin guardar los cambios?"))
              openDraft(null);
          }}
        >
          Volver a las proformas
        </button>
      </form>
    </div>
  );
}
