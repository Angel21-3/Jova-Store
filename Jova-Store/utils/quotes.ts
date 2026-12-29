import { normalizeText } from "./text";

export type QuoteItem = {
  name: string;
  description: string;
  quantity: number;
  price: number;
  /** Missing in the products that have not been delivered. */
  delivered?: boolean;
  /** It arrived and is kept in the store until the customer takes it. */
  in_storage?: boolean;
  /** Sale it comes from, which is marked as delivered at the same time. */
  sale_id?: string;
};

export type QuotePayment = { date: string; detail: string; amount: number };

export type Quote = {
  id: string;
  quote_number: number;
  customer_name: string;
  customer_phone: string | null;
  quote_date: string;
  items: QuoteItem[];
  payments: QuotePayment[];
  shipping_cost: number;
  notes: string | null;
};

export const QUOTE_COLUMNS =
  "id,quote_number,customer_name,customer_phone,quote_date,items,payments,shipping_cost,notes";

type QuoteAmounts = {
  items: { quantity: number; price: number }[];
  payments: { amount: number }[];
  shipping_cost: number;
};

export const toCents = (value: number) =>
  Math.round((Number(value) || 0) * 100);

/** Added in cents, so decimals never leave a balance of one cent. */
export function getQuoteTotals(quote: QuoteAmounts) {
  const subtotal = quote.items.reduce(
    (sum, item) => sum + toCents(item.price) * (Number(item.quantity) || 0),
    0,
  );
  const total = subtotal + toCents(quote.shipping_cost);
  const paid = quote.payments.reduce(
    (sum, payment) => sum + toCents(payment.amount),
    0,
  );
  return {
    subtotal: subtotal / 100,
    total: total / 100,
    paid: paid / 100,
    balance: Math.max(0, total - paid) / 100,
  };
}

/** What always stays in favour of the store until a quote is fully paid. */
export const DELIVERY_MARGIN = 5;

/**
 * What is delivered cannot be worth more than what was paid, minus the margin.
 * The database checks the same rule when the quote is saved.
 */
export function getDeliveryLimits(quote: {
  items: Omit<QuoteItem, "name" | "description">[];
  payments: { amount: number }[];
  shipping_cost: number;
}) {
  const { subtotal, total, paid } = getQuoteTotals(quote);
  const delivered = getQuoteTotals({
    items: quote.items.filter((item) => item.delivered),
    payments: [],
    shipping_cost: 0,
  }).total;
  const limit =
    total > 0 && paid >= total ? subtotal : Math.max(0, paid - DELIVERY_MARGIN);
  return { delivered, limit, isOver: toCents(delivered) > toCents(limit) };
}

/** A quote without prices yet is still pending. */
export function isQuotePaid(quote: QuoteAmounts) {
  const { total, balance } = getQuoteTotals(quote);
  return total > 0 && balance === 0;
}

export function formatQuoteNumber(quoteNumber: number) {
  return `PF${String(quoteNumber).padStart(4, "0")}`;
}

export function formatMoney(value: number) {
  return `$${value.toFixed(2)}`;
}

/** Turns 2026-12-28 into 28/12/2026 without moving it to another time zone. */
export function formatQuoteDate(date: string) {
  return date.split("-").reverse().join("/");
}

/** Turns 2026-12-28 into 28 de diciembre de 2026. */
export function formatLongDate(date: string, withYear: boolean) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("es-EC", {
    day: "numeric",
    month: "long",
    ...(withYear ? { year: "numeric" } : {}),
  });
}

export function getToday() {
  const now = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Finds by any part of the customer's name, or by number: 3, 0003 or PF0003. */
export function matchesQuote(
  quote: { customer_name: string; quote_number: number },
  search: string,
) {
  const query = normalizeText(search);
  const number = /^(?:pf\s*)?0*(\d+)$/.exec(query);
  if (number) return quote.quote_number === Number(number[1]);

  const name = normalizeText(quote.customer_name);
  return query.split(/\s+/).every((word) => name.includes(word));
}
