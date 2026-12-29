"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { getErrorMessage, NO_PERMISSION } from "../utils/error-message";
import { getProductStock } from "../utils/inventory";
import { formatMoney, formatQuoteNumber, getToday } from "../utils/quotes";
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

type RequestSalesAdminProps = {
  supabase: SupabaseClient;
  products: {
    id: string;
    name: string;
    price: number | string;
    status: string;
    stock_quantity?: number;
  }[];
  onStockChange: () => Promise<void>;
};

// Numbers stay as text while they are typed.
type Draft = {
  id: string | null;
  source: SaleSource;
  status: SaleStatus;
  productId: string | null;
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
});

const toDraft = (sale: RequestSale): Draft => ({
  id: sale.id,
  source: sale.source,
  status: sale.status,
  productId: sale.product_id,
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
  }, [loadAll]);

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

  function changeProduct(name: string) {
    const product = products.find((option) => option.name === name);
    change({
      product: name,
      // A product of the store brings its price, which can still be changed.
      ...(product ? { price: String(product.price) } : {}),
    });
  }

  function chooseProduct(id: string) {
    const product = products.find((option) => option.id === id);
    if (!product) return;
    change({
      productId: id,
      product: product.name,
      price: String(product.price),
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

    if (addsAnother) {
      // The next product is usually of the same customer and store.
      const { date, customer, store: sameStore } = draft;
      openDraft({
        ...newDraft(draft.source),
        date,
        customer,
        store: sameStore,
      });
    } else {
      openDraft(null);
      // Show the section where the sale is now.
      setStatus(draft.status);
    }
    setMessage(
      `${draft.product.trim()} de ${draft.customer.trim()} guardado.${changesStock ? " El stock de la tienda se actualizó." : ""}`,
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
  }

  async function createQuote(sale: RequestSale) {
    const items = getSalesForQuote(sales, sale.customer_name);
    const list = items.map((item) => `• ${item.product}`).join("\n");
    const { total } = getSalesTotals(items);
    if (
      !window.confirm(
        `¿Crear una proforma para ${sale.customer_name} con ${countProducts(items.length)} (${formatMoney(total)})?\n\n${list}`,
      )
    ) {
      return;
    }

    setSaving(true);
    const { data, error } = await supabase.rpc("create_quote_from_sales", {
      p_sale_ids: items.map(({ id }) => id),
    });
    setSaving(false);
    notify(
      error
        ? `No se pudo crear la proforma. ${getErrorMessage(error)}`
        : `Proforma ${formatQuoteNumber(Number(data))} de ${sale.customer_name} creada. Está en la sección Proformas.`,
    );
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
    const getAvailable = (product: (typeof products)[number]) =>
      getProductStock(product) +
      (draft.taken?.productId === product.id ? draft.taken.quantity : 0);
    const chosen =
      draft.source === "catalogo"
        ? products.find(({ id }) => id === draft.productId)
        : undefined;
    const catalog = products
      .filter(
        ({ id, status: productStatus }) =>
          productStatus !== "Bajo pedido" || id === draft.productId,
      )
      .sort((a, b) => a.name.localeCompare(b.name, "es"));
    return (
      <div className="admin-accounts">
        {notice}
        <form
          className="account-form admin-account-form"
          key={formKey}
          onSubmit={saveSale}
        >
          <h2>{draft.id ? "Editar venta" : "Anotar venta"}</h2>
          <datalist id="sale-customers">
            {getUniqueNames(sales.map((sale) => sale.customer_name)).map(
              (name) => (
                <option key={name} value={name} />
              ),
            )}
          </datalist>
          <datalist id="sale-stores">
            {stores.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <datalist id="sale-products">
            {products.map((product) => (
              <option key={product.id} value={product.name} />
            ))}
          </datalist>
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
          <label>
            Cliente
            <input
              value={draft.customer}
              onChange={(event) => change({ customer: event.target.value })}
              list="sale-customers"
              minLength={2}
              maxLength={120}
              pattern=".*\S.*\S.*"
              title="Escribe el nombre del cliente"
              autoFocus={!draft.customer}
              required
            />
          </label>
          <label>
            Producto
            {draft.source === "catalogo" ? (
              <select
                value={draft.productId ?? ""}
                autoFocus={!draft.id && Boolean(draft.customer)}
                onChange={(event) => chooseProduct(event.target.value)}
                // A sale whose product was deleted from the store keeps its name.
                required={!draft.id || !draft.product}
              >
                <option value="" disabled>
                  {draft.id && draft.product
                    ? draft.product
                    : "Elige un producto"}
                </option>
                {catalog.map((product) => {
                  const available = getAvailable(product);
                  return (
                    <option
                      key={product.id}
                      value={product.id}
                      disabled={available === 0}
                    >
                      {product.name} ·{" "}
                      {available === 0 ? "agotado" : `quedan ${available}`}
                    </option>
                  );
                })}
              </select>
            ) : (
              <input
                value={draft.product}
                onChange={(event) => changeProduct(event.target.value)}
                list="sale-products"
                maxLength={120}
                pattern=".*\S.*"
                title="Escribe el producto"
                autoFocus={!draft.id && Boolean(draft.customer)}
                required
              />
            )}
          </label>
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
              <label>
                Tienda (opcional)
                <input
                  value={draft.store}
                  onChange={(event) => change({ store: event.target.value })}
                  list="sale-stores"
                  placeholder="Dónde lo compras"
                  maxLength={60}
                />
              </label>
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
                            onClick={() => void createQuote(sale)}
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
