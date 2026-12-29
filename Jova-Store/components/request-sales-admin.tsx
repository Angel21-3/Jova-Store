"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { getErrorMessage, NO_PERMISSION } from "../utils/error-message";
import { getProductStock } from "../utils/inventory";
import {
  formatMoney,
  formatQuoteNumber,
  getToday,
  type Quote,
  QUOTE_COLUMNS,
} from "../utils/quotes";
import {
  formatSaleDay,
  getSalesForQuote,
  getSalesTotals,
  getUniqueNames,
  groupSalesByDate,
  matchesSale,
  type RequestSale,
  SALE_COLUMNS,
  SALE_SOURCES,
  SALE_STATUSES,
  type SaleSource,
  type SaleStatus,
} from "../utils/request-sales";
import { normalizeText } from "../utils/text";
import {
  getCustomerQuotes,
  NEW_QUOTE,
  QuoteLinkForm,
  QuoteSelect,
} from "./quote-link";
import {
  getProductSuggestions,
  type StoreProduct,
  SuggestInput,
} from "./suggest-input";

type RequestSalesAdminProps = {
  supabase: SupabaseClient;
  products: StoreProduct[];
  onStockChange: () => Promise<void>;
};

// Numbers stay as text while they are typed.
type Draft = {
  id: string | null;
  source: SaleSource;
  status: SaleStatus;
  productId: string | null;
  /** Name in a sale whose product was deleted from the store. */
  unlinked: string | null;
  /** What the saved sale already took from the stock of its product. */
  taken: { productId: string; quantity: number } | null;
  date: string;
  customer: string;
  product: string;
  detail: string;
  store: string;
  quantity: string;
  price: string;
  cost: string;
  note: string;
  /** Quote where the sale is added when it is saved. */
  quote: string;
  /** Number of the quote where the saved sale already is. */
  quoteNumber: number | null;
};

const STATUS_KEYS = Object.keys(SALE_STATUSES) as SaleStatus[];
const SOURCE_KEYS = Object.keys(SALE_SOURCES) as SaleSource[];

// What is in the catalog is usually delivered when it is sold.
const FIRST_STATUS: Record<SaleSource, SaleStatus> = {
  bajo_pedido: "por_pedir",
  catalogo: "entregado",
};

// The first change of each status is the usual next step.
const STATUS_CHANGES: Record<SaleStatus, [SaleStatus, string][]> = {
  por_pedir: [
    ["pedido", "✓ Ya lo pedí"],
    ["agotado", "Agotado"],
  ],
  pedido: [
    ["entregado", "✓ Entregado"],
    ["agotado", "Agotado"],
    ["por_pedir", "Volver a Por pedir"],
  ],
  entregado: [["pedido", "Volver a Pedido"]],
  agotado: [["por_pedir", "Volver a Por pedir"]],
};

// Supabase returns at most this many rows per request.
const PAGE_SIZE = 1000;

const newDraft = (source: SaleSource = "bajo_pedido"): Draft => ({
  id: null,
  source,
  status: FIRST_STATUS[source],
  productId: null,
  unlinked: null,
  taken: null,
  date: getToday(),
  customer: "",
  product: "",
  detail: "",
  store: "",
  quantity: "1",
  price: "",
  cost: "",
  note: "",
  quote: "",
  quoteNumber: null,
});

const toDraft = (sale: RequestSale): Draft => ({
  id: sale.id,
  source: sale.source,
  status: sale.status,
  productId: sale.product_id,
  unlinked: sale.product_id ? null : sale.product,
  taken:
    sale.product_id && sale.status !== "agotado"
      ? { productId: sale.product_id, quantity: sale.quantity }
      : null,
  date: sale.sale_date,
  customer: sale.customer_name,
  product: sale.product,
  detail: sale.detail,
  store: sale.store,
  quantity: String(sale.quantity),
  price: String(sale.price),
  cost: sale.cost === null ? "" : String(sale.cost),
  note: sale.note,
  quote: "",
  quoteNumber: sale.quotes?.quote_number ?? null,
});

const toValues = (draft: Draft) => ({
  source: draft.source,
  status: draft.status,
  product_id: draft.source === "catalogo" ? draft.productId : null,
  sale_date: draft.date,
  customer_name: draft.customer.trim(),
  product: draft.product.trim(),
  detail: draft.detail.trim(),
  // Only what is on request is bought in another store.
  store: draft.source === "catalogo" ? "" : draft.store.trim(),
  quantity: Number(draft.quantity),
  price: Number(draft.price),
  cost: draft.cost === "" ? null : Number(draft.cost),
  note: draft.note.trim(),
});

const countProducts = (count: number) =>
  `${count} ${count === 1 ? "producto" : "productos"}`;

export function RequestSalesAdmin({
  supabase,
  products,
  onStockChange,
}: RequestSalesAdminProps) {
  const [sales, setSales] = useState<RequestSale[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [linkingId, setLinkingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<SaleStatus>("por_pedir");
  const [search, setSearch] = useState("");
  const [store, setStore] = useState("");
  const [source, setSource] = useState<SaleSource | "">("");
  const [draft, setDraft] = useState<Draft | null>(null);
  // Changes when another sale is started, to put the cursor in its product.
  const [formKey, setFormKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const loadQuotes = useCallback(async () => {
    const { data, error } = await supabase
      .from("quotes")
      .select(QUOTE_COLUMNS)
      .order("quote_number", { ascending: false });
    if (error) {
      setMessage(
        `No se pudieron cargar las proformas. ${getErrorMessage(error)}`,
      );
      return [];
    }
    const loaded = (data ?? []) as Quote[];
    setQuotes(loaded);
    return loaded;
  }, [supabase]);

  const loadAll = useCallback(async () => {
    const loaded: RequestSale[] = [];
    for (;;) {
      const { data, error } = await supabase
        .from("request_sales")
        .select(SALE_COLUMNS)
        .order("sale_date", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id")
        .range(loaded.length, loaded.length + PAGE_SIZE - 1);
      if (error) {
        setLoading(false);
        setMessage(
          `No se pudieron cargar las ventas. ${getErrorMessage(error)}`,
        );
        return;
      }
      loaded.push(...((data ?? []) as unknown as RequestSale[]));
      if ((data?.length ?? 0) < PAGE_SIZE) break;
    }
    setLoading(false);
    setSales(loaded);
  }, [supabase]);

  useEffect(() => {
    // Load the saved sales when the section opens.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAll();
    void loadQuotes();
  }, [loadAll, loadQuotes]);

  function notify(text: string) {
    setMessage(text);
    window.scrollTo(0, 0);
  }

  function openDraft(next: Draft | null) {
    setDraft(next);
    setFormKey((key) => key + 1);
    setMessage("");
    window.scrollTo(0, 0);
  }

  function change(values: Partial<Draft>) {
    setDraft((current) => current && { ...current, ...values });
  }

  function chooseProduct(id: string) {
    const product = products.find((option) => option.id === id);
    if (!product) return;
    // A product of the store brings its price, which can still be changed.
    change({
      productId: id,
      product: product.name,
      price: String(product.price),
    });
  }

  function chooseQuote(id: string) {
    const quote = quotes.find((option) => option.id === id);
    change({
      quote: id,
      // What goes to a quote is delivered as the customer pays it.
      ...(id && !draft?.id && draft?.status === "entregado"
        ? { status: "pedido" as const }
        : {}),
      ...(quote && !draft?.customer.trim()
        ? { customer: quote.customer_name }
        : {}),
    });
  }

  async function saveSale(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const addsAnother = submitter?.getAttribute("value") === "another";

    setSaving(true);
    setMessage("");
    const table = supabase.from("request_sales");
    const { data, error } = await (draft.id
      ? table.update(toValues(draft)).eq("id", draft.id).select("id")
      : table.insert(toValues(draft)).select("id"));
    setSaving(false);
    // An error can also mean that the stock shown here is old.
    const changesStock = Boolean(draft.taken || toValues(draft).product_id);
    if (changesStock) void onStockChange();
    if (error || !data?.length) {
      notify(
        `No se pudo guardar la venta. ${getErrorMessage(error, NO_PERMISSION)}`,
      );
      return;
    }

    let quoteMessage = "";
    let quote = draft.status === "agotado" ? "" : draft.quote;
    if (quote) {
      const result = await addToQuote(
        [data[0].id],
        quote === NEW_QUOTE ? null : quote,
      );
      quoteMessage = ` ${result.message}`;
      // The next product goes to the same quote, also when it is new.
      quote = result.quoteId;
    }

    if (addsAnother) {
      // The next product is usually of the same customer and store.
      const { date, customer, store: sameStore } = draft;
      openDraft({
        ...newDraft(draft.source),
        date,
        customer,
        store: sameStore,
        quote,
      });
    } else {
      openDraft(null);
      // Show the section where the sale is now.
      setStatus(draft.status);
    }
    setMessage(
      `${draft.product.trim()} de ${draft.customer.trim()} guardado.${changesStock ? " El stock de la tienda se actualizó." : ""}${quoteMessage}`,
    );
    await loadAll();
  }

  async function changeStatus(sale: RequestSale, next: SaleStatus) {
    setMessage("");
    const changesStock =
      sale.product_id !== null &&
      (sale.status === "agotado") !== (next === "agotado");
    const { data, error } = await supabase
      .from("request_sales")
      .update({ status: next })
      .eq("id", sale.id)
      .select("id");
    if (error || !data?.length) {
      notify(
        `No se pudo cambiar la venta. ${getErrorMessage(error, NO_PERMISSION)}`,
      );
      return;
    }
    setSales((current) =>
      current.map((item) =>
        item.id === sale.id ? { ...item, status: next } : item,
      ),
    );
    setMessage(
      `${sale.product} pasó a ${SALE_STATUSES[next]}.${changesStock ? " El stock de la tienda se actualizó." : ""}`,
    );
    if (changesStock) await onStockChange();
    // The mark of its quote also changes.
    if (sale.quote_id) await loadQuotes();
  }

  /** Without a quote, a new one is created. */
  async function addToQuote(saleIds: string[], quoteId: string | null) {
    const { data, error } = await supabase.rpc("add_sales_to_quote", {
      p_sale_ids: saleIds,
      p_quote_id: quoteId,
    });
    const loaded = await loadQuotes();
    if (error) {
      return {
        done: false,
        quoteId: quoteId ?? "",
        message: `No se pudo agregar a la proforma. ${getErrorMessage(error)}`,
      };
    }
    const number = formatQuoteNumber(Number(data));
    return {
      done: true,
      quoteId:
        loaded.find((quote) => quote.quote_number === Number(data))?.id ?? "",
      message: quoteId
        ? `Se agregó a la proforma ${number}.`
        : `Se creó la proforma ${number}.`,
    };
  }

  async function linkSales(saleIds: string[], quoteId: string | null) {
    const { done, message: result } = await addToQuote(saleIds, quoteId);
    if (done) setLinkingId(null);
    notify(result);
    await loadAll();
  }

  async function deleteSale(sale: RequestSale) {
    const returnsStock = sale.product_id !== null && sale.status !== "agotado";
    if (
      !window.confirm(
        `¿Eliminar ${sale.product} de ${sale.customer_name}? No se puede recuperar.${
          returnsStock
            ? ` Se ${sale.quantity === 1 ? "devolverá 1 unidad" : `devolverán ${sale.quantity} unidades`} al stock de la tienda.`
            : ""
        }`,
      )
    ) {
      return;
    }
    const { data, error } = await supabase
      .from("request_sales")
      .delete()
      .eq("id", sale.id)
      .select("id");
    if (error || !data?.length) {
      notify(
        `No se pudo eliminar la venta. ${getErrorMessage(error, NO_PERMISSION)}`,
      );
      return;
    }
    setSales((current) => current.filter(({ id }) => id !== sale.id));
    setMessage(`${sale.product} de ${sale.customer_name} eliminado.`);
    if (returnsStock) await onStockChange();
  }

  const notice = message && (
    <p className="admin-message" role="status">
      {message}
    </p>
  );
  const stores = getUniqueNames(sales.map((sale) => sale.store));

  if (draft) {
    /** Includes what this sale already took, because it can be changed. */
    const getAvailable = (product: StoreProduct) =>
      getProductStock(product) +
      (draft.taken?.productId === product.id ? draft.taken.quantity : 0);
    const chosen =
      draft.source === "catalogo"
        ? products.find(({ id }) => id === draft.productId)
        : undefined;
    const suggestions = getProductSuggestions(
      draft.source === "catalogo"
        ? products.filter(
            (product) =>
              product.status !== "Bajo pedido" ||
              product.id === draft.productId,
          )
        : products,
      getAvailable,
    ).map((option) => ({
      ...option,
      // What is sold out can only be bought on request.
      disabled:
        draft.source === "catalogo" && option.detail?.endsWith("Agotado"),
    }));
    const customers = getUniqueNames([
      ...sales.map((sale) => sale.customer_name),
      ...quotes.map((quote) => quote.customer_name),
    ]).map((name) => {
      const numbers = getCustomerQuotes(quotes, name).map((quote) =>
        formatQuoteNumber(quote.quote_number),
      );
      return {
        id: name,
        name,
        detail: numbers.length > 0 ? `Proforma ${numbers.join(", ")}` : "",
      };
    });
    const toOptions = (names: string[]) =>
      names.map((name) => ({ id: name, name }));
    return (
      <div className="admin-accounts">
        {notice}
        <form
          className="account-form admin-account-form"
          key={formKey}
          onSubmit={saveSale}
        >
          <h2>{draft.id ? "Editar venta" : "Anotar venta"}</h2>
          <div
            className="quote-tabs sale-kind"
            role="group"
            aria-label="Tipo de venta"
          >
            {SOURCE_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={draft.source === key}
                disabled={draft.source === key}
                onClick={() =>
                  change({
                    source: key,
                    // The name typed for one kind is not a product of the other.
                    product: "",
                    productId: null,
                    // A saved sale keeps the status it already has.
                    ...(draft.id ? {} : { status: FIRST_STATUS[key] }),
                  })
                }
              >
                {SALE_SOURCES[key]}
              </button>
            ))}
          </div>
          <SuggestInput
            label="Cliente"
            value={draft.customer}
            options={customers}
            onChange={(customer) => change({ customer })}
            error={
              draft.customer && draft.customer.trim().length < 2
                ? "Escribe el nombre del cliente"
                : ""
            }
            maxLength={120}
            autoFocus={!draft.customer}
            required
          />
          {draft.quoteNumber !== null ? (
            <p className="admin-promo-example">
              Ya está en la proforma {formatQuoteNumber(draft.quoteNumber)}. Si
              la marcas como entregada, también se marca allá. Los demás cambios
              hazlos en los dos lados.
            </p>
          ) : (
            draft.status !== "agotado" && (
              <label>
                Proforma (opcional)
                <QuoteSelect
                  quotes={quotes}
                  customer={draft.customer}
                  value={draft.quote}
                  onChange={chooseQuote}
                  emptyLabel="No agregar a una proforma"
                />
              </label>
            )
          )}
          <SuggestInput
            label="Producto"
            // The two kinds have different lists.
            key={draft.source}
            value={draft.product}
            options={suggestions}
            onChange={(product) => change({ product, productId: null })}
            onChoose={({ id }) => chooseProduct(id)}
            error={
              draft.product && !draft.product.trim()
                ? "Escribe el producto"
                : draft.source === "catalogo" &&
                    draft.product &&
                    !draft.productId &&
                    draft.product !== draft.unlinked
                  ? "Elige el producto en la lista"
                  : ""
            }
            placeholder={
              draft.source === "catalogo"
                ? "Escribe para buscar en tu tienda"
                : "Escribe o busca en tu tienda"
            }
            maxLength={120}
            autoFocus={!draft.id && Boolean(draft.customer)}
            required
          />
          <div className="quote-pair">
            <label>
              Detalle o talla (opcional)
              <input
                value={draft.detail}
                onChange={(event) => change({ detail: event.target.value })}
                maxLength={300}
              />
            </label>
            {draft.source === "bajo_pedido" && (
              <SuggestInput
                label="Tienda (opcional)"
                value={draft.store}
                options={toOptions(stores)}
                onChange={(value) => change({ store: value })}
                placeholder="Dónde lo compras"
                maxLength={60}
              />
            )}
          </div>
          <div className="sale-numbers">
            <label>
              Cantidad
              <input
                type="number"
                value={draft.quantity}
                onChange={(event) => change({ quantity: event.target.value })}
                min={1}
                max={
                  chosen && draft.status !== "agotado"
                    ? Math.max(1, getAvailable(chosen))
                    : 999
                }
                step={1}
                required
              />
            </label>
            <label>
              Precio ($)
              <input
                type="number"
                value={draft.price}
                onChange={(event) => change({ price: event.target.value })}
                min={0}
                max={99999}
                step="0.01"
                required
              />
            </label>
            <label>
              Costo ($)
              <input
                type="number"
                value={draft.cost}
                onChange={(event) => change({ cost: event.target.value })}
                placeholder="Opcional"
                min={0}
                max={99999}
                step="0.01"
              />
            </label>
          </div>
          <p className="admin-promo-example">
            El precio y el costo son por unidad. El costo es lo que te cuesta a
            ti: solo lo ves tú y sirve para calcular la ganancia.
            {draft.source === "catalogo" &&
              " Al guardar, la cantidad se descuenta del stock de tu tienda."}
          </p>
          <div className="quote-pair">
            <label>
              Fecha
              <input
                type="date"
                value={draft.date}
                onChange={(event) => change({ date: event.target.value })}
                required
              />
            </label>
            <label>
              Nota (opcional)
              <input
                value={draft.note}
                onChange={(event) => change({ note: event.target.value })}
                placeholder="Solo para ti"
                maxLength={200}
              />
            </label>
          </div>
          <label>
            Estado
            <select
              value={draft.status}
              onChange={(event) =>
                change({ status: event.target.value as SaleStatus })
              }
            >
              {STATUS_KEYS.map((key) => (
                <option key={key} value={key}>
                  {SALE_STATUSES[key]}
                </option>
              ))}
            </select>
          </label>
          <button className="account-submit" value="save" disabled={saving}>
            {saving ? "Guardando..." : "Guardar"}
          </button>
          {!draft.id && (
            <button className="quote-add" value="another" disabled={saving}>
              Guardar y anotar otra
            </button>
          )}
          <button
            className="account-switch"
            type="button"
            onClick={() => openDraft(null)}
          >
            Volver sin guardar
          </button>
        </form>
      </div>
    );
  }

  const foundSales = sales.filter(
    (sale) =>
      matchesSale(sale, search) &&
      (!source || sale.source === source) &&
      (!store || normalizeText(sale.store) === normalizeText(store)),
  );
  const visibleSales = foundSales.filter((sale) => sale.status === status);
  const totals = getSalesTotals(visibleSales);
  const isFiltered = Boolean(search.trim() || store || source);

  return (
    <div className="admin-accounts">
      {notice}
      <button
        className="account-submit quote-new"
        type="button"
        onClick={() => openDraft(newDraft())}
      >
        Anotar venta
      </button>
      {!loading && sales.length === 0 && (
        <p>Todavía no hay ventas. Anota la primera con el botón de arriba.</p>
      )}
      {sales.length > 0 && (
        <>
          <div className="sale-filters">
            <label className="quote-search">
              Buscar
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Cliente o producto"
              />
            </label>
            <label className="quote-search">
              Tipo
              <select
                value={source}
                onChange={(event) =>
                  setSource(event.target.value as SaleSource | "")
                }
              >
                <option value="">Todo</option>
                {SOURCE_KEYS.map((key) => (
                  <option key={key} value={key}>
                    {SALE_SOURCES[key]}
                  </option>
                ))}
              </select>
            </label>
            {stores.length > 0 && (
              <label className="quote-search">
                Tienda
                <select
                  value={store}
                  onChange={(event) => setStore(event.target.value)}
                >
                  <option value="">Todas</option>
                  {stores.map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <div
            className="quote-tabs sale-tabs"
            role="group"
            aria-label="Estado de las ventas"
          >
            {STATUS_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                data-status={key}
                aria-pressed={status === key}
                onClick={() => setStatus(key)}
              >
                {SALE_STATUSES[key]}{" "}
                <b>{foundSales.filter((sale) => sale.status === key).length}</b>
              </button>
            ))}
          </div>
          {visibleSales.length === 0 ? (
            <p role="status">
              {isFiltered
                ? `No hay nada en ${SALE_STATUSES[status]} con esa búsqueda.`
                : `No hay productos en ${SALE_STATUSES[status]}.`}
            </p>
          ) : (
            <dl className="quote-totals sale-totals">
              {status !== "agotado" && totals.withCost > 0 && (
                <div>
                  <dt>
                    {totals.profit < 0 ? "Pérdida" : "Ganancia"}
                    {totals.withCost < visibleSales.length &&
                      ` (${totals.withCost} de ${visibleSales.length} con costo)`}
                  </dt>
                  <dd>{formatMoney(Math.abs(totals.profit))}</dd>
                </div>
              )}
              <div>
                <dt>
                  {status === "agotado" ? "No se vendió" : "Total"} ·{" "}
                  {countProducts(visibleSales.length)}
                </dt>
                <dd>{formatMoney(totals.total)}</dd>
              </div>
            </dl>
          )}
          {groupSalesByDate(visibleSales).map(([date, daySales]) => (
            <section className="sale-day" key={date}>
              <h2>
                {formatSaleDay(date)}
                <b>{formatMoney(getSalesTotals(daySales).total)}</b>
              </h2>
              <ul>
                {daySales.map((sale) => {
                  const { total, profit } = getSalesTotals([sale]);
                  return (
                    <li key={sale.id} data-status={sale.status}>
                      <div className="quote-summary">
                        <div>
                          <strong>{sale.customer_name}</strong>
                          <span className="sale-product">
                            {sale.quantity > 1 && `${sale.quantity} × `}
                            {sale.product}
                            {sale.detail && ` · ${sale.detail}`}
                          </span>
                          <span>
                            {[
                              SALE_SOURCES[sale.source],
                              sale.store,
                              sale.quotes &&
                                `Proforma ${formatQuoteNumber(sale.quotes.quote_number)}`,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                          {sale.note && <span>Nota: {sale.note}</span>}
                        </div>
                        <div>
                          <strong>{formatMoney(total)}</strong>
                          {sale.quantity > 1 && (
                            <span>{formatMoney(sale.price)} c/u</span>
                          )}
                          {sale.cost !== null && sale.status !== "agotado" && (
                            <span
                              className={
                                profit < 0 ? "quote-pending" : "quote-paid"
                              }
                            >
                              {profit < 0 ? "Pierdes" : "Ganas"}{" "}
                              {formatMoney(Math.abs(profit))}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="sale-actions">
                        {STATUS_CHANGES[sale.status].map(([next, label]) => (
                          <button
                            key={next}
                            type="button"
                            data-next={label.startsWith("✓") ? next : undefined}
                            onClick={() => void changeStatus(sale, next)}
                          >
                            {label}
                          </button>
                        ))}
                        {!sale.quote_id && sale.status !== "agotado" && (
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => setLinkingId(sale.id)}
                          >
                            Pasar a proforma
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openDraft(toDraft(sale))}
                        >
                          Editar
                        </button>
                        <button
                          className="sale-delete"
                          type="button"
                          onClick={() => void deleteSale(sale)}
                        >
                          Eliminar
                        </button>
                      </div>
                      {linkingId === sale.id && !sale.quote_id && (
                        <QuoteLinkForm
                          sale={sale}
                          sales={getSalesForQuote(sales, sale.customer_name)}
                          quotes={quotes}
                          onSave={linkSales}
                          onClose={() => setLinkingId(null)}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
