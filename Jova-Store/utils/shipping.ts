export const SERVIENTREGA_SHIPPING_COST = 7;
export const FREE_SHIPPING_THRESHOLD = 99;

export function getServientregaShippingCost(subtotal: number) {
  return subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : SERVIENTREGA_SHIPPING_COST;
}

export function formatShippingCost(shippingCost: number) {
  return shippingCost === 0 ? "Gratis" : `$${shippingCost.toFixed(2)}`;
}

const ESTIMATED_DELIVERY_DAYS = 3;

/** Turns today into "viernes, 1 de enero": about when an order would arrive. */
export function getEstimatedArrival(from = new Date()) {
  const arrival = new Date(from);
  arrival.setDate(arrival.getDate() + ESTIMATED_DELIVERY_DAYS);
  // There are no deliveries on Sundays.
  if (arrival.getDay() === 0) arrival.setDate(arrival.getDate() + 1);
  return arrival.toLocaleDateString("es-EC", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}
