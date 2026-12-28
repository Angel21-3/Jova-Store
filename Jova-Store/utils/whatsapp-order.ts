import type { SupabaseClient } from "@supabase/supabase-js";
import { notifyCartChange } from "./cart";
import { getErrorMessage } from "./error-message";
import { formatOrderNumber } from "./order-number";
import { formatShippingCost } from "./shipping";

const WHATSAPP = "593990343496";

type SavedOrder = {
  order_sequence: number | string;
  total: number | string;
  shipping_cost: number | string;
  order_items: {
    product_name: string;
    quantity: number;
    subtotal: number | string;
  }[];
};

function orderMessage(order: SavedOrder | null) {
  if (!order) {
    return "Hola Jova Store, acabo de hacer un pedido en la tienda. ¿Me ayudas a completarlo?";
  }

  const total = Number(order.total);
  const shippingCost = Number(order.shipping_cost);
  return `Hola Jova Store, quiero completar mi pedido ${formatOrderNumber(order.order_sequence)}:

${order.order_items
  .map(
    (item) =>
      `• ${item.product_name} x${item.quantity} - $${Number(item.subtotal).toFixed(2)}`
  )
  .join("\n")}

Subtotal: $${(total - shippingCost).toFixed(2)}
Envío Servientrega: ${formatShippingCost(shippingCost)}
Total: $${total.toFixed(2)}

¿Me ayudas con el pago y el envío?`;
}

/**
 * Creates the order of the cart without asking for details, and opens the chat
 * with it. Call it directly from a click, or the browser blocks the new tab.
 * Returns the error to show, or null.
 */
export async function orderByWhatsApp(
  supabase: SupabaseClient,
  cart: { id: string; quantity: number }[],
  discountCode: { discount: { code: string } | null; remove: () => void }
) {
  const whatsappTab = window.open("about:blank", "_blank");
  const { data: orderId, error } = await supabase.rpc("place_whatsapp_order", {
    p_items: cart.map((item) => ({
      product_id: item.id,
      quantity: item.quantity,
    })),
    p_discount_code: discountCode.discount?.code ?? null,
  });

  if (error || !orderId) {
    whatsappTab?.close();
    return `No se pudo crear el pedido. ${getErrorMessage(error)}`;
  }

  window.localStorage.removeItem("jova-cart");
  discountCode.remove();
  notifyCartChange();

  const { data: order } = await supabase
    .from("orders")
    .select(
      "order_sequence,total,shipping_cost,order_items(product_name,quantity,subtotal)"
    )
    .eq("id", orderId)
    .single();
  const chatUrl = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(
    orderMessage(order)
  )}`;

  if (whatsappTab) {
    whatsappTab.location.href = chatUrl;
    window.location.assign("/cuenta?seccion=ordenes");
  } else {
    window.location.assign(chatUrl);
  }
  return null;
}
