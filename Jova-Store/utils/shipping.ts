export const SERVIENTREGA_SHIPPING_COST = 7;
export const FREE_SHIPPING_THRESHOLD = 99;

export function getServientregaShippingCost(subtotal: number) {
  return subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : SERVIENTREGA_SHIPPING_COST;
}

export function formatShippingCost(shippingCost: number) {
  return shippingCost === 0 ? "Gratis" : `$${shippingCost.toFixed(2)}`;
}
