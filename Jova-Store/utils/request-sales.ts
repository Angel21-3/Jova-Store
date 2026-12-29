import { toCents } from "./quotes";
import { normalizeText } from "./text";

/** The order is the one of the tabs. */
export const SALE_STATUSES = {
  por_pedir: "Por pedir",
  pedido: "Pedido",
  entregado: "Entregado",
  agotado: "Agotado",
} as const;

export type SaleStatus = keyof typeof SALE_STATUSES;

export const SALE_SOURCES = {
  bajo_pedido: "Bajo pedido",
  catalogo: "Del catálogo",
} as const;

export type SaleSource = keyof typeof SALE_SOURCES;

export type RequestSale = {
  id: string;
  source: SaleSource;
  sale_date: string;
  customer_name: string;
  product: string;
  detail: string;
  store: string;
  quantity: number;
  price: number;
  cost: number | null;
  note: string;
  status: SaleStatus;
  /** Only the sales of the catalog have it: they take units from its stock. */
  product_id: string | null;
  quote_id: string | null;
  quotes: { quote_number: number } | null;
};

export const SALE_COLUMNS =
  "id,source,sale_date,customer_name,product,detail,store,quantity,price,cost,note,status,product_id,quote_id,quotes(quote_number)";

/** The profit only counts the sales that have a cost. */
export function getSalesTotals(sales: RequestSale[]) {
  let total = 0;
  let profit = 0;
  let withCost = 0;
  for (const { quantity, price, cost } of sales) {
    total += toCents(price) * quantity;
    if (cost === null) continue;
    profit += (toCents(price) - toCents(cost)) * quantity;
    withCost += 1;
  }
  return { total: total / 100, profit: profit / 100, withCost };
}

export function groupSalesByDate(sales: RequestSale[]) {
  const groups = new Map<string, RequestSale[]>();
  for (const sale of sales) {
    const group = groups.get(sale.sale_date);
    if (group) group.push(sale);
    else groups.set(sale.sale_date, [sale]);
  }
  return [...groups];
}

/** Turns 2026-12-28 into "Lunes 28 de diciembre de 2026". */
export function formatSaleDay(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  const text = new Date(year, month - 1, day)
    .toLocaleDateString("es-EC", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    })
    .replace(",", "");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function matchesSale(sale: RequestSale, search: string) {
  const text = normalizeText(
    `${sale.customer_name} ${sale.product} ${sale.detail} ${sale.store} ${sale.note}`,
  );
  return normalizeText(search)
    .split(/\s+/)
    .every((word) => text.includes(word));
}

/** What a customer has bought that can still go to a new quote. */
export function getSalesForQuote(sales: RequestSale[], customerName: string) {
  const customer = normalizeText(customerName);
  return sales.filter(
    (sale) =>
      normalizeText(sale.customer_name) === customer &&
      !sale.quote_id &&
      sale.status !== "agotado",
  );
}

/** Each value once, ignoring capitals and accents, in alphabetical order. */
export function getUniqueNames(names: string[]) {
  const unique = new Map<string, string>();
  for (const name of names) {
    const key = normalizeText(name);
    if (key && !unique.has(key)) unique.set(key, name.trim());
  }
  return [...unique.values()].sort((a, b) => a.localeCompare(b, "es"));
}
