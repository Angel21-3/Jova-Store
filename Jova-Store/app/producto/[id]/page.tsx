"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { createClient } from "../../../utils/supabase/client";
import {
  getProductAvailability,
  getProductStock,
} from "../../../utils/inventory";
import { getProductImages } from "../../../utils/product-images";

const WHATSAPP = "593990343496";

type Product = {
  id: string;
  name: string;
  price: number | string;
  category: string;
  status: string;
  image_url: string;
  image_urls?: string[] | null;
  visible: boolean;
  stock_quantity?: number;
};

type CartItem = Product & { quantity: number };

export default function ProductPage() {
  const params = useParams();
  const [supabase] = useState(() => createClient());

  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [cartMessage, setCartMessage] = useState("");
  const [selectedImage, setSelectedImage] = useState("");
  const [relatedProducts, setRelatedProducts] = useState<Product[]>([]);
  const [shareMessage, setShareMessage] = useState("");

  const productId = Array.isArray(params.id)
    ? params.id[0]
    : params.id;

  useEffect(() => {
    async function loadProduct() {
      if (!productId) {
        return;
      }

      const { data, error } = await supabase
        .from("products")
        .select("*")
        .eq("id", productId)
        .eq("visible", true)
        .single();

      if (error || !data) {
        setErrorMessage("Este producto no está disponible.");
      } else {
        setProduct(data);
      }

      setLoading(false);
    }

    loadProduct();
  }, [productId, supabase]);

  useEffect(() => {
    if (!product) return;

    const { id, category, name } = product;
    let active = true;
    document.title = `${name} | Jova Store`;

    async function loadRelatedProducts() {
      const { data, error } = await supabase
        .from("products")
        .select("*")
        .eq("visible", true)
        .eq("category", category)
        .neq("id", id)
        .order("created_at", { ascending: false })
        .limit(4);

      if (error) {
        console.error("No se pudieron cargar productos relacionados.", error);
      } else if (active) {
        setRelatedProducts(data ?? []);
      }
    }

    void loadRelatedProducts();
    return () => {
      active = false;
    };
  }, [product, supabase]);

  function whatsappLink() {
    if (!product) {
      return "#";
    }

    const message = `Hola Jova Store, quiero consultar por este producto:

${product.name}
Precio: $${Number(product.price).toFixed(2)}
Disponibilidad: ${getProductAvailability(product)}`;

    return `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(
      message
    )}`;
  }

  function getStock() {
    return product ? getProductStock(product) : 0;
  }

  function addToCart() {
    if (!product) {
      return;
    }

    const available = getStock();
    if (available < 1) {
      return;
    }

    try {
      const savedCart = window.localStorage.getItem("jova-cart");
      const cart = savedCart ? (JSON.parse(savedCart) as CartItem[]) : [];
      const existing = cart.find((item) => item.id === product.id);
      const currentQuantity = existing?.quantity ?? 0;
      const quantityToAdd = Math.min(quantity, available - currentQuantity);

      if (quantityToAdd < 1) {
        setCartMessage("Ya tienes todas las unidades disponibles en el carrito.");
        return;
      }

      const updatedCart = existing
        ? cart.map((item) =>
            item.id === product.id
              ? { ...item, quantity: currentQuantity + quantityToAdd }
              : item
          )
        : [...cart, { ...product, quantity: quantityToAdd }];

      window.localStorage.setItem("jova-cart", JSON.stringify(updatedCart));
      setCartMessage("Producto agregado al carrito.");
    } catch (error) {
      console.error("No se pudo actualizar el carrito.", error);
      setCartMessage("No se pudo actualizar el carrito. Inténtalo de nuevo.");
    }
  }

  async function shareProduct() {
    const url = window.location.href;

    try {
      if (navigator.share) {
        await navigator.share({
          title: product?.name ?? "Jova Store",
          text: `Mira este producto de Jova Store: ${product?.name}`,
          url,
        });
        return;
      }

      await navigator.clipboard.writeText(url);
      setShareMessage("Enlace copiado.");
    } catch (error) {
      // Closing the share sheet is not a failure.
      if (error instanceof DOMException && error.name === "AbortError") return;
      console.error("No se pudo compartir el producto.", error);
      setShareMessage("No se pudo compartir. Copia el enlace del navegador.");
    }
  }

  if (loading) {
    return (
      <main className="product-status">
        Cargando producto...
      </main>
    );
  }

  if (errorMessage || !product) {
    return (
      <main className="product-status">
        <img
          src="/jova-logo.png"
          alt="Jova Store"
          className="status-logo"
        />

        <h1>Producto no disponible</h1>
        <p>{errorMessage}</p>

        {/* Full reload avoids Vinext's incompatible client transition. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="back-button">
          Volver al catálogo
        </a>
      </main>
    );
  }

  const productImages = getProductImages(product);
  const activeImage = productImages.includes(selectedImage)
    ? selectedImage
    : productImages[0];

  return (
    <main className="product-page">
      <header className="product-header">
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="product-brand">
          <img
            src="/jova-logo.png"
            alt="Jova Store"
          />

          <strong>
            JOVA <span>STORE</span>
          </strong>
        </a>

        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="catalog-link">
          Volver al catálogo
        </a>
      </header>

      <section className="product-detail">
        <div className="detail-gallery">
          <div className="detail-image">
            <img
              src={activeImage}
              alt={product.name}
            />

            <span
              className={`detail-badge ${
                getProductAvailability(product) === "En stock"
                  ? "stock"
                  : getProductAvailability(product) === "Bajo pedido"
                    ? "order"
                    : "sold-out"
              }`}
            >
              {getProductAvailability(product)}
            </span>
          </div>
          {productImages.length > 1 && (
            <div
              className="detail-thumbnails"
              role="group"
              aria-label="Fotos del producto"
            >
              {productImages.map((imageUrl, index) => (
                <button
                  key={imageUrl}
                  type="button"
                  className={activeImage === imageUrl ? "selected" : ""}
                  onClick={() => setSelectedImage(imageUrl)}
                  aria-label={`Ver fotografía ${index + 1}`}
                  aria-pressed={activeImage === imageUrl}
                >
                  <img src={imageUrl} alt="" loading="lazy" decoding="async" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="detail-information">
          <p className="detail-kicker">PRODUCTO ORIGINAL</p>
          <p className="detail-category">
            {product.category}
          </p>

          <h1>{product.name}</h1>

          <p className="detail-availability">
            <span className={getStock() > 0 ? "available-dot" : "unavailable-dot"} />
            {getStock() > 0
              ? `En stock · ${getStock()} ${
                  getStock() === 1 ? "disponible" : "disponibles"
                }`
              : getProductAvailability(product) === "Bajo pedido"
                ? "Disponible bajo pedido"
                : "Agotado"}
          </p>

          <p className="detail-price">
            ${Number(product.price).toFixed(2)}
          </p>

          <p className="detail-description">
            Figura original disponible en Jova Store. Realizamos envíos seguros
            a todo Ecuador.
          </p>

          {getStock() > 0 ? (
            <>
              <div className="purchase-row">
                <div className="quantity-control" aria-label="Cantidad">
                  <button
                    type="button"
                    onClick={() => setQuantity((current) => Math.max(1, current - 1))}
                    disabled={quantity <= 1}
                    aria-label="Reducir cantidad"
                  >
                    −
                  </button>
                  <span aria-live="polite">{quantity}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setQuantity((current) => Math.min(getStock(), current + 1))
                    }
                    disabled={quantity >= getStock()}
                    aria-label="Aumentar cantidad"
                  >
                    +
                  </button>
                </div>

                <button
                  className="whatsapp-button"
                  type="button"
                  onClick={addToCart}
                >
                  Agregar al carrito
                </button>
              </div>
              {cartMessage && (
                <p className="cart-message" role="status">{cartMessage}</p>
              )}
              <a className="checkout-link" href="/cuenta?checkout=whatsapp">
                Continuar al carrito
              </a>
            </>
          ) : product.status === "Bajo pedido" ? (
            <a
              className="whatsapp-button"
              href={whatsappLink()}
              target="_blank"
              rel="noreferrer"
            >
              Consultar por WhatsApp
            </a>
          ) : (
            <p className="sold-out-message">Este producto está agotado.</p>
          )}

          <button
            className="share-button"
            onClick={shareProduct}
          >
            Compartir producto
          </button>
          {shareMessage && (
            <p className="cart-message" role="status">{shareMessage}</p>
          )}
        </div>
      </section>

      {relatedProducts.length > 0 && (
        <section className="related-products" aria-labelledby="related-title">
          <h2 id="related-title">También te puede gustar</h2>
          <div className="product-grid">
            {relatedProducts.map((related) => {
              const availability = getProductAvailability(related);

              return (
                <article className="product-card" key={related.id}>
                  <a
                    className="product-image"
                    href={`/producto/${encodeURIComponent(related.id)}`}
                    aria-label={`Ver detalles de ${related.name}`}
                  >
                    <img
                      src={related.image_url}
                      alt=""
                      loading="lazy"
                      decoding="async"
                    />
                    <span
                      className={`badge ${
                        availability === "En stock"
                          ? "stock"
                          : availability === "Bajo pedido"
                            ? "order"
                            : "sold-out"
                      }`}
                    >
                      {availability}
                    </span>
                  </a>
                  <div className="product-info">
                    <p>{related.category}</p>
                    <h3>
                      <a href={`/producto/${encodeURIComponent(related.id)}`}>
                        {related.name}
                      </a>
                    </h3>
                    <div className="price-row">
                      <strong>${Number(related.price).toFixed(2)}</strong>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      <style>{`
        .product-page {
          min-height: 100vh;
          background: #fff;
          color: var(--ink);
          font-family: var(--font-geist), Arial, sans-serif;
        }

        .product-header {
          min-height: 76px;
          padding: 10px max(25px, calc((100vw - 1150px) / 2));
          background: white;
          border-bottom: 1px solid var(--line);
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 20px;
        }

        .product-brand {
          display: flex;
          align-items: center;
          gap: 11px;
          color: var(--ink);
          text-decoration: none;
          font-size: 21px;
        }

        .product-brand img {
          width: 52px;
          height: 52px;
          object-fit: cover;
          border-radius: 50%;
        }

        .product-brand span {
          color: var(--purple);
        }

        .catalog-link {
          padding: 11px 16px;
          background: var(--purple);
          color: white;
          border-radius: 9px;
          font-weight: 800;
          text-decoration: none;
        }

        .product-detail {
          width: min(1280px, calc(100% - 48px));
          margin: 42px auto 70px;
          display: grid;
          grid-template-columns: minmax(0, 1.15fr) minmax(360px, .85fr);
          gap: clamp(35px, 7vw, 100px);
          align-items: start;
        }

        .related-products {
          width: min(1280px, calc(100% - 48px));
          margin: 0 auto;
          padding: 44px 0 80px;
          border-top: 1px solid var(--line);
        }

        .related-products h2 {
          margin-bottom: 26px;
          font-size: clamp(26px, 3vw, 36px);
        }

        .detail-gallery {
          display: grid;
          gap: 12px;
        }

        .detail-image {
          position: relative;
          display: grid;
          place-items: center;
          min-height: 600px;
          padding: 32px;
          background: #faf9fb;
          border: 1px solid var(--line);
          border-radius: 12px;
        }

        .detail-image img {
          width: 100%;
          height: min(68vh, 640px);
          object-fit: contain;
        }

        .detail-thumbnails {
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
        }

        .detail-thumbnails button {
          width: 76px;
          height: 76px;
          padding: 5px;
          border: 1px solid var(--line);
          border-radius: 8px;
          background: white;
          cursor: pointer;
        }

        .detail-thumbnails button.selected {
          border: 2px solid var(--purple);
        }

        .detail-thumbnails img {
          width: 100%;
          height: 100%;
          object-fit: contain;
        }

        .detail-badge {
          position: absolute;
          top: 20px;
          left: 20px;
          padding: 9px 13px;
          border-radius: 8px;
          font-size: 13px;
          font-weight: 900;
        }

        .detail-badge.stock {
          background: #138a56;
          color: white;
        }

        .detail-badge.order {
          background: var(--lavender);
          color: var(--ink);
        }

        .detail-badge.sold-out {
          background: #737373;
          color: white;
        }

        .detail-information {
          padding: 30px 12px 30px 0;
          display: flex;
          flex-direction: column;
          align-items: flex-start;
        }

        .detail-kicker {
          margin: 0 0 22px;
          color: var(--muted);
          font-size: 12px;
          font-weight: 850;
          letter-spacing: .14em;
        }

        .detail-category {
          margin: 0 0 12px;
          color: var(--purple);
          font-weight: 900;
          letter-spacing: 1.5px;
          text-transform: uppercase;
          font-size: 12px;
        }

        .detail-information h1 {
          max-width: 600px;
          margin: 0;
          font-size: clamp(30px, 3.2vw, 44px);
          line-height: 1.13;
          letter-spacing: -.04em;
        }

        .detail-availability {
          display: flex;
          align-items: center;
          gap: 9px;
          margin: 18px 0 0;
          color: var(--muted);
          font-size: 14px;
        }

        .available-dot,
        .unavailable-dot {
          width: 9px;
          height: 9px;
          border-radius: 50%;
          background: #138a56;
        }

        .unavailable-dot {
          background: #a33b3b;
        }

        .detail-price {
          margin: 32px 0 22px;
          color: var(--purple);
          font-size: 36px;
          font-weight: 900;
        }

        .detail-description {
          margin: 0 0 25px;
          color: var(--muted);
          font-size: 15px;
          line-height: 1.65;
        }

        .purchase-row {
          width: 100%;
          display: grid;
          grid-template-columns: 118px minmax(0, 1fr);
          gap: 12px;
        }

        .quantity-control {
          min-height: 52px;
          display: flex;
          align-items: center;
          justify-content: space-around;
          border: 1px solid #aaa;
          border-radius: 7px;
        }

        .quantity-control button {
          width: 32px;
          height: 40px;
          border: 0;
          background: transparent;
          font-size: 20px;
          cursor: pointer;
        }

        .quantity-control button:disabled {
          color: #aaa;
          cursor: not-allowed;
        }

        .quantity-control span {
          min-width: 20px;
          text-align: center;
          font-weight: 800;
        }

        .whatsapp-button,
        .share-button {
          min-height: 52px;
          padding: 14px 18px;
          border: 1px solid var(--purple);
          border-radius: 7px;
          font-size: 14px;
          font-weight: 900;
          text-align: center;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
        }

        .whatsapp-button {
          background: var(--purple);
          color: white;
          text-decoration: none;
          box-shadow: none;
        }

        .purchase-row .whatsapp-button {
          width: 100%;
        }

        .cart-message {
          margin: 12px 0 0;
          color: #138a56;
          font-size: 14px;
          font-weight: 750;
        }

        .checkout-link {
          margin-top: 15px;
          color: var(--purple);
          font-size: 14px;
          font-weight: 800;
          text-decoration: underline;
          text-underline-offset: 3px;
        }

        .sold-out-message {
          padding: 14px 0;
          color: #a33b3b;
          font-weight: 800;
        }

        .share-button {
          width: 100%;
          margin-top: 24px;
          background: var(--lavender);
          color: var(--ink);
          border-color: var(--line);
        }

        .product-status {
          min-height: 100vh;
          padding: 25px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          text-align: center;
          background: var(--cream);
          font-family: Arial, sans-serif;
        }

        .status-logo {
          width: 130px;
          height: 130px;
          border-radius: 50%;
        }

        .back-button {
          margin-top: 20px;
          padding: 13px 18px;
          border-radius: 9px;
          background: var(--purple);
          color: white;
          text-decoration: none;
          font-weight: 800;
        }

        @media (max-width: 760px) {
          .product-detail {
            width: min(100% - 32px, 600px);
            margin: 24px auto 45px;
            grid-template-columns: 1fr;
            gap: 22px;
          }

          .related-products {
            width: calc(100% - 32px);
            padding-bottom: 50px;
          }

          .detail-image {
            min-height: 340px;
            padding: 16px;
          }

          .detail-image img {
            height: min(58vh, 440px);
          }

          .detail-information {
            padding: 8px 2px 20px;
          }

          .product-header {
            padding: 10px 17px;
          }

          .product-brand strong {
            font-size: 17px;
          }

          .detail-kicker {
            margin-bottom: 16px;
          }

          .detail-information h1 {
            font-size: clamp(29px, 8vw, 40px);
          }
        }

        @media (max-width: 420px) {
          .purchase-row {
            grid-template-columns: 100px minmax(0, 1fr);
            gap: 8px;
          }

          .purchase-row .whatsapp-button {
            padding-inline: 8px;
            font-size: 13px;
          }
        }
      `}</style>
    </main>
  );
}