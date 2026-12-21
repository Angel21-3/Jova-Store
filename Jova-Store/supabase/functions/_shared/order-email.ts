export type OrderEmailItem = {
  product_name: string;
  image_url: string | null;
  quantity: number;
  subtotal: number | string;
};

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });
}

export function getEmailHttpsUrl(value: string | null) {
  if (!value) return null;

  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

export function renderOrderItemGalleryRows(items: OrderEmailItem[]) {
  const cells = items.map((item) => {
    const name = escapeHtml(item.product_name);
    const imageUrl = getEmailHttpsUrl(item.image_url);
    const image = imageUrl
      ? `<img src="${escapeHtml(imageUrl)}" alt="${name}" width="72" height="72" style="display:block;width:72px;height:72px;margin:0 auto;object-fit:contain;border-radius:8px;background:#fff" />`
      : '<div style="width:72px;height:72px;margin:0 auto;line-height:72px;border-radius:8px;background:#f3f0f6;color:#696271;font-size:10px">Sin foto</div>';

    return (
      '<td style="width:33.33%;padding:10px 6px;text-align:center;vertical-align:top">' +
      image +
      `<div style="margin-top:6px;color:#222;font-size:12px;line-height:1.35">${name}</div>` +
      `<div style="margin-top:4px;color:#696271;font-size:12px">× ${Number(item.quantity)} · $${Number(item.subtotal).toFixed(2)}</div>` +
      "</td>"
    );
  });

  const rows: string[] = [];
  for (let index = 0; index < cells.length; index += 3) {
    const row = cells.slice(index, index + 3);
    while (row.length < 3) row.push('<td style="width:33.33%">&nbsp;</td>');
    rows.push(`<tr>${row.join("")}</tr>`);
  }
  return rows.join("");
}
