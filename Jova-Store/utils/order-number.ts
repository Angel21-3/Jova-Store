export function formatOrderNumber(orderNumber: number | string) {
  return `JV${String(orderNumber).padStart(4, "0")}`;
}
