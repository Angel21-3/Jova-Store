export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const ORDER_ITEM_COLUMNS = "product_name,image_url,quantity,subtotal";

export type OrderItem = {
  product_name: string;
  image_url: string | null;
  quantity: number;
  subtotal: number;
};

export function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function money(value: number | null) {
  return `$${Number(value ?? 0).toFixed(2)}`;
}

export function formatOrderNumber(sequence: number) {
  return `JV${String(sequence).padStart(4, "0")}`;
}

/** Products of an order, each one with its small photo. */
export function orderItemsHtml(items: OrderItem[]) {
  const cell = "padding:10px 0;border-bottom:1px solid #e5ddec;vertical-align:middle";
  const rows = items
    .map((item) => {
      const photo = item.image_url?.startsWith("https://")
        ? `<img src="${escapeHtml(item.image_url)}" alt="" width="56" height="56" style="display:block;width:56px;height:56px;border-radius:8px;background:#fbf8ff;object-fit:contain">`
        : "";
      return (
        `<tr><td style="${cell};width:68px">${photo}</td>` +
        `<td style="${cell}">${escapeHtml(item.product_name)} × ${item.quantity}</td>` +
        `<td style="${cell};padding-left:12px;text-align:right;white-space:nowrap">${money(item.subtotal)}</td></tr>`
      );
    })
    .join("");

  return `<table role="presentation" style="width:100%;border-collapse:collapse"><tbody>${rows}</tbody></table>`;
}
