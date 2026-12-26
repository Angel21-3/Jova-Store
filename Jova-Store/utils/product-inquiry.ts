const WHATSAPP = "593990343496";
const STORE_URL = "https://www.jovastoreec.com";

type InquiryProduct = { id: string; name: string; price: number | string };

/**
 * WhatsApp link to ask about a product. The message ends with the product URL,
 * which WhatsApp turns into a preview with its photo.
 */
export function productInquiryLink(product: InquiryProduct) {
  const message = `Hola Jova Store, quiero consultar por esta figura:

*${product.name}*
Precio: $${Number(product.price).toFixed(2)}

${STORE_URL}/producto/${encodeURIComponent(product.id)}`;

  return `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(message)}`;
}

/** WhatsApp link for a carousel slide. The photo shows which one it is. */
export function presaleInquiryLink(title: string, photoUrl: string | null) {
  const message = `Hola Jova Store, quiero información sobre:

*${title}*${photoUrl ? `\n\n${photoUrl}` : ""}`;

  return `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(message)}`;
}
