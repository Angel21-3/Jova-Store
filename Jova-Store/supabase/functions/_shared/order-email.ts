import type { InlineImage } from "./smtp.ts";

export const STORE_URL = "https://www.jovastoreec.com";
export const LOGO_URL = `${STORE_URL}/jova-logo.png`;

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

/** Small photos that travel inside the email, by their original address. */
export type EmailPhotos = Map<string, InlineImage>;

/**
 * Many mail apps block linked photos or cannot show WebP, so each one is
 * reduced to a small JPG or PNG by the image service of the store's website.
 * A photo that cannot be prepared stays as a link.
 */
export async function loadEmailPhotos(urls: (string | null)[]) {
  const photos: EmailPhotos = new Map();
  const uniqueUrls = [...new Set(urls)].filter(
    (url): url is string => url?.startsWith("https://") ?? false
  );

  await Promise.all(
    uniqueUrls.map(async (url, index) => {
      // The service takes the files of the website itself without their domain.
      const source = url.startsWith(`${STORE_URL}/`)
        ? url.slice(STORE_URL.length)
        : url;
      try {
        const response = await fetch(
          `${STORE_URL}/_vercel/image?url=${encodeURIComponent(source)}&w=128&q=80`,
          {
            headers: { Accept: "image/jpeg,image/png" },
            signal: AbortSignal.timeout(8000),
          }
        );
        const contentType = response.headers.get("content-type") ?? "";
        if (!response.ok || !/^image\/(jpeg|png)$/.test(contentType)) {
          throw new Error(`${response.status} ${contentType}`);
        }
        photos.set(url, {
          contentId: `foto-${index + 1}`,
          contentType,
          fileName: `foto-${index + 1}.${contentType === "image/png" ? "png" : "jpg"}`,
          bytes: new Uint8Array(await response.arrayBuffer()),
        });
      } catch (error) {
        console.error(
          "No se pudo preparar una foto del correo:",
          error instanceof Error ? error.message : "Error desconocido."
        );
      }
    })
  );
  return photos;
}

export function photoSource(url: string, photos: EmailPhotos) {
  const photo = photos.get(url);
  return photo ? `cid:${photo.contentId}` : escapeHtml(url);
}

/** Products of an order, each one with its small photo. */
export function orderItemsHtml(items: OrderItem[], photos: EmailPhotos) {
  const cell = "padding:10px 0;border-bottom:1px solid #e5ddec;vertical-align:middle";
  const rows = items
    .map((item) => {
      const photo = item.image_url?.startsWith("https://")
        ? `<img src="${photoSource(item.image_url, photos)}" alt="" width="56" style="display:block;width:56px;height:auto;border-radius:8px">`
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
