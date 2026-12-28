import Link from "next/link";
import { formatOrderNumber } from "../utils/order-number";
import { formatShippingCost } from "../utils/shipping";

type OrderItem = {
  product_name: string;
  image_url: string | null;
  quantity: number;
  unit_price: number | string;
  subtotal: number | string;
};

export type Order = {
  id: string;
  order_sequence: number | string;
  total: number | string;
  shipping_cost: number | string;
  status: string;
  shipping_status: string | null;
  tracking_url: string | null;
  source: string;
  payment_method: string;
  created_at: string;
  receipt_path: string | null;
  receipt_url?: string;
  rejection_reason: string | null;
  order_items: OrderItem[];
};

const STATUS_LABELS: Record<string, string> = {
  pendiente: "Revisando tu pago",
  aprobado: "Pago aprobado",
  rechazado: "Pedido rechazado",
};
const SHIPPING_STEPS = [
  { status: "pedido_recibido", label: "Recibido" },
  { status: "recogido", label: "Recogido" },
  { status: "en_transito", label: "En camino" },
  { status: "entregado", label: "Entregado" },
];

export function CustomerOrders({
  orders,
  whatsapp,
}: {
  orders: Order[];
  whatsapp: string;
}) {
  if (orders.length === 0) {
    return (
      <div className="account-empty">
        <img src="/jova-mascot.webp" alt="" />
        <h2>Aún no tienes pedidos</h2>
        <p>Cuando compres tu primer Funko, aquí verás cómo va tu envío.</p>
        <Link className="account-primary" href="/#catalogo">
          Ver los Funkos
        </Link>
      </div>
    );
  }
  return orders.map((order) => (
    <CustomerOrder key={order.id} order={order} whatsapp={whatsapp} />
  ));
}

function CustomerOrder({ order, whatsapp }: { order: Order; whatsapp: string }) {
  const orderNumber = formatOrderNumber(order.order_sequence);
  const items = order.order_items ?? [];
  const subtotal = items.reduce((sum, item) => sum + Number(item.subtotal), 0);
  const stepIndex = Math.max(
    0,
    SHIPPING_STEPS.findIndex(({ status }) => status === order.shipping_status)
  );
  // The customer still has to send the details and the receipt in the chat.
  const waitingForChat =
    order.status === "pendiente" &&
    order.source === "whatsapp" &&
    !order.receipt_path;
  const delivered = stepIndex === SHIPPING_STEPS.length - 1;
  const whatsappUrl = `https://wa.me/${whatsapp}?text=${encodeURIComponent(
    waitingForChat
      ? `Hola Jova Store, quiero completar mi pedido ${orderNumber}.`
      : `Hola, tengo una consulta sobre mi pedido ${orderNumber}.`
  )}`;

  return (
    <article className="customer-order">
      <header>
        <div>
          <h2>Pedido {orderNumber}</h2>
          <p>
            {new Date(order.created_at).toLocaleDateString("es-EC", {
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
          </p>
        </div>
        <span className={`customer-order-status ${order.status}`}>
          {waitingForChat
            ? "Por confirmar"
            : (STATUS_LABELS[order.status] ?? order.status)}
        </span>
      </header>

      {order.status === "aprobado" ? (
        <ol className="customer-order-steps" aria-label="Estado del envío">
          {SHIPPING_STEPS.map(({ status, label }, index) => (
            <li
              key={status}
              className={index <= stepIndex ? "done" : undefined}
              aria-current={index === stepIndex ? "step" : undefined}
            >
              {label}
            </li>
          ))}
        </ol>
      ) : (
        <p className="customer-order-note">
          {order.status === "rechazado"
            ? order.rejection_reason
              ? `No pudimos aprobar este pedido. Motivo: ${order.rejection_reason}`
              : "No pudimos aprobar el pago de este pedido. Escríbenos y lo revisamos contigo."
            : waitingForChat
              ? "Envíanos por WhatsApp tus datos de envío y la foto del comprobante. Cuando confirmemos tu pedido, aquí verás el avance del envío."
              : "Estamos comprobando tu transferencia. Cuando la aprobemos, aquí verás el avance del envío."}
        </p>
      )}

      <ul className="customer-order-items">
        {items.map((item, index) => (
          <li key={index}>
            {item.image_url ? (
              <img src={item.image_url} alt="" loading="lazy" />
            ) : (
              <span aria-hidden="true">{item.product_name.slice(0, 1)}</span>
            )}
            <div>
              <strong>{item.product_name}</strong>
              <small>
                {item.quantity} {item.quantity === 1 ? "unidad" : "unidades"}
              </small>
            </div>
            <b>${Number(item.subtotal).toFixed(2)}</b>
          </li>
        ))}
      </ul>

      <details className="customer-order-details">
        <summary>
          <span>Ver detalles</span>
          <strong>Total ${Number(order.total).toFixed(2)}</strong>
        </summary>
        <dl>
          <div>
            <dt>Productos</dt>
            <dd>${subtotal.toFixed(2)}</dd>
          </div>
          <div>
            <dt>Envío por Servientrega</dt>
            <dd>{formatShippingCost(Number(order.shipping_cost))}</dd>
          </div>
          <div>
            <dt>Forma de pago</dt>
            <dd className="customer-order-payment">{order.payment_method}</dd>
          </div>
          <div>
            <dt>Pedido hecho por</dt>
            <dd>{order.source === "whatsapp" ? "WhatsApp" : "Tienda"}</dd>
          </div>
        </dl>
      </details>

      <div className="customer-order-actions">
        {order.tracking_url && (
          <a
            className="account-primary"
            href={order.tracking_url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Rastrear el envío del pedido ${orderNumber}`}
          >
            {delivered ? "Ver rastreo" : "Rastrear envío"}
          </a>
        )}
        {order.receipt_url && (
          <a href={order.receipt_url} target="_blank" rel="noreferrer">
            Ver comprobante
          </a>
        )}
        <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
          {waitingForChat ? "Completar por WhatsApp" : "Consultar por WhatsApp"}
        </a>
      </div>
    </article>
  );
}
