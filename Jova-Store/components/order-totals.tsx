import { formatShippingCost } from "../utils/shipping";

type OrderTotalsProps = {
  /** Price of the products before any discount. */
  regularPrice: number;
  /** Price with the store's offers, without the customer's code. */
  offerPrice: number;
  /** What the customer pays for the products. */
  subtotal: number;
  codePercent: number;
  shippingCost: number;
};

const toCents = (amount: number) => Math.round(amount * 100);
const formatCents = (cents: number) => `$${(cents / 100).toFixed(2)}`;

/** Breakdown shown in the cart and in the checkout. */
export function OrderTotals({
  regularPrice,
  offerPrice,
  subtotal,
  codePercent,
  shippingCost,
}: OrderTotalsProps) {
  const offerSavings = toCents(regularPrice) - toCents(offerPrice);
  const codeSavings = toCents(offerPrice) - toCents(subtotal);
  const savings = offerSavings + codeSavings;

  return (
    <div className="order-totals">
      <dl>
        <div>
          <dt>{savings > 0 ? "Precio normal" : "Productos"}</dt>
          <dd>{formatCents(toCents(regularPrice))}</dd>
        </div>
        {offerSavings > 0 && (
          <div className="order-totals-savings">
            <dt>Ofertas</dt>
            <dd>−{formatCents(offerSavings)}</dd>
          </div>
        )}
        {codeSavings > 0 && (
          <div className="order-totals-savings">
            <dt>Tu código ({codePercent}%)</dt>
            <dd>−{formatCents(codeSavings)}</dd>
          </div>
        )}
        {savings > 0 && (
          <div className="order-totals-subtotal">
            <dt>Subtotal</dt>
            <dd>{formatCents(toCents(subtotal))}</dd>
          </div>
        )}
        <div>
          <dt>Envío Servientrega</dt>
          <dd>{formatShippingCost(shippingCost)}</dd>
        </div>
        <div className="order-totals-total">
          <dt>Total</dt>
          <dd>{formatCents(toCents(subtotal) + toCents(shippingCost))}</dd>
        </div>
      </dl>
      {savings > 0 && (
        <p className="order-totals-saved">Ahorras {formatCents(savings)}</p>
      )}
      {codePercent > 0 && offerSavings > 0 && (
        <p className="discount-code-note">
          {codeSavings > 0
            ? "Tu código no se suma a los Funkos que ya están en oferta: cada uno lleva su mejor descuento."
            : "Tus Funkos ya tienen una oferta igual o mejor. Guarda el código para otra compra."}
        </p>
      )}
    </div>
  );
}
