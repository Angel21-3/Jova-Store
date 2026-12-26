import type { ReactNode } from "react";
import type { Discount } from "../utils/promotions";
import { getProductAvailability, getProductStock } from "../utils/inventory";

type ProductCardProps = {
  product: {
    id: string;
    name: string;
    category: string;
    price: number | string;
    status: string;
    image_url: string;
    stock_quantity?: number;
  } & Discount;
  /** Purchase button. Without it, the card only links to the product. */
  action?: ReactNode;
};

export function ProductCard({ product, action }: ProductCardProps) {
  const availability = getProductAvailability(product);
  const stock = getProductStock(product);
  const productUrl = `/producto/${encodeURIComponent(product.id)}`;

  let stockClass = "sold-out";
  let stockLabel = "Agotado";
  if (availability === "Bajo pedido") {
    stockClass = "order";
    stockLabel = "Bajo pedido";
  } else if (availability === "En stock") {
    stockClass = "stock";
    stockLabel = stock === 1 ? "Última unidad" : `${stock} disponibles`;
  }

  return (
    <article className={`product-card ${stockClass}`}>
      <a className="product-image" href={productUrl} tabIndex={-1} aria-hidden="true">
        <img src={product.image_url} alt="" loading="lazy" decoding="async" />
        {product.discount_percent && (
          <span className="discount-badge">-{product.discount_percent}%</span>
        )}
      </a>

      <div className="product-info">
        <p className="product-category">{product.category}</p>
        <h3>
          <a href={productUrl} title={product.name}>
            {product.name}
          </a>
        </h3>
        <p className="product-stock">{stockLabel}</p>

        <div className="price-row">
          <strong>
            ${Number(product.price).toFixed(2)}
            {product.original_price && (
              <del>${product.original_price.toFixed(2)}</del>
            )}
          </strong>
          {action}
        </div>
      </div>
    </article>
  );
}
