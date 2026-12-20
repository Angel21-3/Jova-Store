"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "../utils/supabase/client";
import {
  getProductAvailability,
  getProductStock,
} from "../utils/inventory";
import {
  formatShippingCost,
  getServientregaShippingCost,
} from "../utils/shipping";
const WHATSAPP = "593990343496";

type Product = {
  id: string;
  name: string;
  category: string;
  price: number | string;
  status: string;
  image_url: string;
  stock_quantity?: number;
};

type CartItem = Product & { quantity: number };

function whatsappLink(product?: Product) {
  const message = product
    ? `Hola Jova Store, quiero pedir este producto:
${product.name}
Precio: $${Number(product.price).toFixed(2)}
Disponibilidad: ${getProductAvailability(product)}`
    : "Hola Jova Store, quiero consultar por sus productos disponibles.";

  return `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(message)}`;
}

function productInquiryLink(product: Product) {
  const message = `Hola Jova Store, quisiera consultar disponibilidad y precio de:
${product.name}
Precio: $${Number(product.price).toFixed(2)}`;

  return `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(message)}`;
}

function WhatsAppIcon() {
  return (
    <svg
      className="whatsapp-icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M20.3 11.5a8.3 8.3 0 0 1-12.2 7.3L3.7 20l1.3-4.2a8.3 8.3 0 1 1 15.3-4.3Z"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.7"
      />
      <path
        d="M8.1 7.6c-.3.3-.6.8-.5 1.4.3 2.1 2.9 4.8 5.3 5.7.7.3 1.3.1 1.7-.3l.6-.7-2-1-.7.7a7 7 0 0 1-2.7-2.7l.7-.7-1-2-.7.6Z"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.5"
      />
    </svg>
  );
}

function InstagramIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <rect
        x="3"
        y="3"
        width="18"
        height="18"
        rx="5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
      <circle
        cx="12"
        cy="12"
        r="4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
      <circle cx="17.5" cy="6.5" r="1.25" fill="currentColor" />
    </svg>
  );
}

function FacebookIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M13.5 22v-8h2.8l.4-3h-3.2V9c0-.9.3-1.5 1.6-1.5h1.7V4.8c-.3 0-1.5-.2-2.5-.2-2.5 0-4.1 1.5-4.1 4.2V11H7.5v3h2.7v8h3.3Z"
        fill="currentColor"
      />
    </svg>
  );
}

function TikTokIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M19.5 7.4v3.2a8.4 8.4 0 0 1-4.9-1.7v6.8a5.6 5.6 0 1 1-5.6-5.6c.4 0 .8 0 1.2.1v3.3a2.5 2.5 0 1 0 1.2 2.1V2h3.2c.2 2.9 2.3 5.1 4.9 5.4Z"
        fill="currentColor"
      />
    </svg>
  );
}


export default function Home() {
  const [supabase] = useState(() => createClient());
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("Todos");
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [accountUser, setAccountUser] = useState<{
    email: string;
    name: string;
  } | null>(null);

  useEffect(() => {
    async function loadProducts() {
      const [productsResult, categoriesResult] = await Promise.all([
        supabase
          .from("products")
          .select("*")
          .eq("visible", true)
          .order("created_at", { ascending: false }),
        supabase.from("categories").select("name").order("name"),
      ]);

      if (productsResult.error) {
        console.error(productsResult.error);
        setErrorMessage("No se pudieron cargar los productos.");
      } else {
        setProducts(productsResult.data ?? []);
      }

      if (categoriesResult.error) {
        console.error(categoriesResult.error);
        setErrorMessage("No se pudieron cargar las categorías.");
      } else {
        setCategories(
          categoriesResult.data?.map((category) => category.name) ?? []
        );
      }

      setLoading(false);
    }

    loadProducts();
  }, [supabase]);

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user;
      if (!user) {
        setAccountUser(null);
        return;
      }

      const firstName =
        typeof user.user_metadata.first_name === "string"
          ? user.user_metadata.first_name.trim()
          : "";
      setAccountUser({
        email: user.email ?? "",
        name: firstName || user.email?.split("@")[0] || "Mi cuenta",
      });
    });

    return () => subscription.unsubscribe();
  }, [supabase]);

  const filterOptions = Array.from(
    new Set(["Todos", "En stock", "Bajo pedido", ...categories])
  );

  useEffect(() => {
    const savedCart = window.localStorage.getItem("jova-cart");
    if (savedCart) {
      try {
        const savedItems = JSON.parse(savedCart) as CartItem[];
        // Restore browser-persisted cart data after hydration.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setCart(
          savedItems.filter(
            (item) =>
              item.status !== "Bajo pedido" && getProductStock(item) > 0
          )
        );
      } catch {
        window.localStorage.removeItem("jova-cart");
      }
    }
  }, []);

  useEffect(() => {
    window.localStorage.setItem("jova-cart", JSON.stringify(cart));
  }, [cart]);

  function addToCart(product: Product) {
    if (getProductAvailability(product) === "Bajo pedido") return;

    const available = getProductStock(product);
    if (available < 1) return;

    setCart((current) => {
      const existing = current.find((item) => item.id === product.id);
      if (existing) {
        return current.map((item) =>
          item.id === product.id
            ? {
                ...item,
                quantity: Math.min(
                  item.quantity + 1,
                  getProductStock(item)
                ),
              }
            : item
        );
      }
      return [...current, { ...product, quantity: 1 }];
    });
    setCartOpen(true);
  }

  function changeQuantity(productId: string, change: number) {
    setCart((current) =>
      current
        .map((item) =>
          item.id === productId
            ? {
                ...item,
                quantity: Math.min(
                  getProductStock(item),
                  Math.max(0, item.quantity + change)
                ),
              }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  }

  const cartCount = cart.reduce((total, item) => total + item.quantity, 0);
  const cartSubtotal = cart.reduce(
    (total, item) => total + Number(item.price) * item.quantity,
    0
  );
  const cartShippingCost = getServientregaShippingCost(cartSubtotal);
  const cartTotal = cartSubtotal + cartShippingCost;

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();

    return products.filter((product) => {
      const matchesSearch =
        `${product.name} ${product.category}`
          .toLowerCase()
          .includes(query);

      const matchesFilter =
        filter === "Todos" ||
        getProductAvailability(product) === filter ||
        product.category === filter;

      return matchesSearch && matchesFilter;
    });
  }, [products, search, filter]);

  return (
    <main>
      <div className="shipping-promo">
        <div className="shipping-promo-content">
          <span className="shipping-promo-icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              width="22"
              height="22"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3 7h11v10H3zM14 10h4l3 3v4h-7z" />
              <circle cx="7.5" cy="18" r="1.5" />
              <circle cx="17.5" cy="18" r="1.5" />
            </svg>
          </span>
          <span className="shipping-promo-copy">
            <strong>ENVÍO GRATIS EN PEDIDOS DESDE $99</strong>
            <span>Servientrega $7 en pedidos menores</span>
          </span>
        </div>
        <details className="shipping-promo-details">
          <summary>VER DETALLES</summary>
          <p>
            En compras desde $99, el envío por Servientrega es gratis. En
            pedidos menores, el envío cuesta $7.
          </p>
        </details>
      </div>
      <header className="topbar">
        <a
          className="brand"
          href="#inicio"
          aria-label="Jova Store, inicio"
        >
          <img
            src="/jova-logo.png"
            alt="Logo de Jova Store"
            width={52}
            height={52}
          />

          <span>
            JOVA <b>STORE</b>
          </span>
        </a>

        <form
          className="header-search"
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            document
              .getElementById("catalogo")
              ?.scrollIntoView({ behavior: "smooth" });
          }}
        >
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar productos..."
            aria-label="Buscar productos"
          />
          <button type="submit" aria-label="Buscar">
            <svg
              viewBox="0 0 24 24"
              width="22"
              height="22"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-4-4" />
            </svg>
          </button>
        </form>

        <nav className="topbar-actions" aria-label="Navegación principal">
          <a href="#catalogo">Catálogo</a>
          <a href="#como-comprar">Cómo comprar</a>
          <div className="account-menu">
            <button
              className="account-trigger"
              type="button"
              aria-label={accountUser ? `Cuenta de ${accountUser.name}` : "Iniciar sesión"}
              aria-expanded={accountMenuOpen}
              aria-haspopup="true"
              onClick={() => setAccountMenuOpen((open) => !open)}
            >
              <svg
                viewBox="0 0 24 24"
                width="22"
                height="22"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="8" r="4" />
                <path d="M4 21a8 8 0 0 1 16 0" />
              </svg>
              <span>Mi cuenta</span>
              <span className="account-caret" aria-hidden="true">⌄</span>
            </button>
            {accountMenuOpen && (
              <div className="account-dropdown">
                <p>
                  {accountUser ? `Hola, ${accountUser.name}` : "Bienvenido a Jova Store"}
                </p>
                {accountUser && <small>{accountUser.email}</small>}
                <a className="account-signin" href="/cuenta">
                  {accountUser ? "Ver mi cuenta" : "Iniciar sesión o registrarse"}
                </a>
                <a className="account-orders" href="/cuenta#ordenes">
                  {accountUser ? "Ver mis pedidos" : "Pedidos y devoluciones"}
                </a>
              </div>
            )}
          </div>

          <button
            className="cart-button"
            type="button"
            onClick={() => setCartOpen(true)}
            aria-label={`Abrir carrito, ${cartCount} artículos`}
          >
            <svg
              viewBox="0 0 24 24"
              width="23"
              height="23"
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="9" cy="20" r="1" />
              <circle cx="18" cy="20" r="1" />
              <path d="M3 4h2l2.4 10.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.6L21 7H6" />
            </svg>
            <b>{cartCount}</b>
          </button>

          <a
            className="nav-cta"
            href={whatsappLink()}
            target="_blank"
            rel="noreferrer"
          >
            WhatsApp
          </a>
        </nav>
      </header>

      <nav className="category-strip" aria-label="Categorías de productos">
        <span>Categorías</span>
        <button
          type="button"
          className={filter === "Todos" ? "active" : ""}
          onClick={() => {
            setFilter("Todos");
            document
              .getElementById("catalogo")
              ?.scrollIntoView({ behavior: "smooth" });
          }}
        >
          Ver todos
        </button>
        {categories.map((category) => (
          <button
            type="button"
            className={filter === category ? "active" : ""}
            key={category}
            onClick={() => {
              setFilter(category);
              document
                .getElementById("catalogo")
                ?.scrollIntoView({ behavior: "smooth" });
            }}
          >
            {category}
          </button>
        ))}
      </nav>

      <section className="hero" id="inicio">
        <div className="hero-copy">
          <p className="eyebrow">FUNKOS 100% ORIGINALES</p>

          <h1>Tu próximo Funko favorito está aquí.</h1>

          <p>
            Encuentra personajes increíbles, consulta su disponibilidad
            y pide fácilmente por WhatsApp. Hacemos envíos a todo Ecuador.
          </p>

          <div className="hero-actions">
            <a className="button primary" href="#catalogo">
              Ver catálogo <span>↓</span>
            </a>

            <a
              className="button secondary"
              href={whatsappLink()}
              target="_blank"
              rel="noreferrer"
            >
              Hablar con nosotros
            </a>
          </div>

          <div className="trust-row">
            <span>✓ Productos originales</span>
            <span>✓ Envíos nacionales</span>
            <span>✓ Atención directa</span>
          </div>
        </div>

        <div className="hero-art">
          <img
            className="hero-logo"
            src="/jova-logo.png"
            alt="Jova Store"
          />
        </div>
      </section>

      <section className="catalog" id="catalogo">
        <div className="section-heading">
          <div>
            <p className="eyebrow">NUESTRO CATÁLOGO</p>
            <h2>Elige tu favorito</h2>
          </div>
        </div>

        <div className="filters" aria-label="Filtros del catálogo">
          {filterOptions.map((category) => (
            <button
              key={category}
              className={filter === category ? "active" : ""}
              onClick={() => setFilter(category)}
            >
              {category}
            </button>
          ))}
        </div>

        {loading && (
          <div className="empty">
            <strong>Cargando productos...</strong>
          </div>
        )}

        {errorMessage && (
          <div className="empty">
            <strong>{errorMessage}</strong>

            <a
              href={whatsappLink()}
              target="_blank"
              rel="noreferrer"
            >
              Consultar por WhatsApp
            </a>
          </div>
        )}

        {!loading && !errorMessage && (
          <div className="product-grid">
            {visible.map((product) => {
              const availability = getProductAvailability(product);
              const stock = getProductStock(product);

              return (
                <article className="product-card" key={product.id}>
                  <a
                    className="product-image"
                    href={`/producto/${encodeURIComponent(product.id)}`}
                    aria-label={`Ver detalles de ${product.name}`}
                  >
                    <img
                      src={product.image_url}
                      alt={`Foto de ${product.name}`}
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
                    {stock > 0 && (
                      <span className="stock-count">
                        {stock} disponibles
                      </span>
                    )}
                  </a>

                  <div className="product-info">
                    <p>{product.category}</p>
                    <h3>
                      <a href={`/producto/${encodeURIComponent(product.id)}`}>
                        {product.name}
                      </a>
                    </h3>

                    <div className="price-row">
                      <strong>
                        ${Number(product.price).toFixed(2)}
                      </strong>

                      {availability === "Bajo pedido" ? (
                        <a
                          className="add-cart"
                          href={productInquiryLink(product)}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Consultar WhatsApp
                        </a>
                      ) : (
                        <button
                          type="button"
                          className="add-cart"
                          onClick={() => addToCart(product)}
                          disabled={stock < 1}
                        >
                          {stock < 1 ? "Agotado" : "Agregar"}
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {!loading &&
          !errorMessage &&
          visible.length === 0 && (
            <div className="empty">
              <strong>No encontramos ese Funko.</strong>

              <span>
                Escríbenos; podemos conseguirlo bajo pedido.
              </span>

              <a
                href={whatsappLink()}
                target="_blank"
                rel="noreferrer"
              >
                Consultar por WhatsApp
              </a>
            </div>
          )}
      </section>

      <section className="steps" id="como-comprar">
        <p className="eyebrow">COMPRAR ES MUY FÁCIL</p>
        <h2>Tu pedido en 3 pasos</h2>

        <div className="step-grid">
          <article>
            <b>01</b>
            <span className="step-icon">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                aria-hidden="true"
              >
                <circle cx="10.8" cy="10.8" r="6.8" />
                <path d="m16 16 4 4" />
              </svg>
            </span>
            <h3>Elige tu Funko</h3>
            <p>Busca tu personaje favorito en nuestro catálogo.</p>
          </article>

          <article>
            <b>02</b>
            <span className="step-icon">
              <WhatsAppIcon />
            </span>
            <h3>Escríbenos</h3>
            <p>
              Presiona “Pedir” y confirma la disponibilidad por WhatsApp.
            </p>
          </article>

          <article>
            <b>03</b>
            <span className="step-icon">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="1.8"
                aria-hidden="true"
              >
                <path d="m3.5 7 8.5-4 8.5 4v10l-8.5 4-8.5-4V7Z" />
                <path d="m3.5 7 8.5 4 8.5-4M12 11v10M7.3 5.2l9.4 4.4" />
              </svg>
            </span>
            <h3>Recíbelo</h3>
            <p>
              Coordinamos el pago y el envío seguro a tu ciudad.
            </p>
          </article>
        </div>
      </section>

      <section className="cta-band">
        <div className="cta-band-copy">
          <p>¿No encuentras el personaje que buscas?</p>
          <h2>Lo conseguimos bajo pedido.</h2>
        </div>

        <div className="cta-band-aside">
          <img
            className="cta-band-logo"
            src="/jova-logo.png"
            alt=""
            width={104}
            height={104}
          />
          <a
            className="button light cta-whatsapp"
            href={whatsappLink()}
            target="_blank"
            rel="noreferrer"
          >
            <WhatsAppIcon />
            Consultar por WhatsApp
          </a>
        </div>
      </section>

      <footer>
        <div className="brand footer-brand">
          <img
            className="footer-logo"
            src="/jova-logo.png"
            alt=""
            width={64}
            height={64}
          />

          <span>
            JOVA <b>STORE</b>
          </span>
        </div>

        <p>Funkos originales · Envíos a todo Ecuador</p>

        <a
          href={whatsappLink()}
          target="_blank"
          rel="noreferrer"
        >
          099 034 3496
        </a>

        <nav className="footer-socials" aria-label="Redes sociales">
          <a
            href="https://www.instagram.com/jova_store.ec?avpt=MWNpdGVwOXExeGV1cA=="
            target="_blank"
            rel="noreferrer"
            aria-label="Instagram de Jova Store"
          >
            <InstagramIcon />
            <span>Instagram</span>
          </a>
          <a
            href="https://www.facebook.com/share/1A62vppnY1/"
            target="_blank"
            rel="noreferrer"
            aria-label="Facebook de Jova Store"
          >
            <FacebookIcon />
            <span>Facebook</span>
          </a>
          <a
            href="https://www.tiktok.com/@jova.otaku?is_from_webapp=1&sender_device=pc"
            target="_blank"
            rel="noreferrer"
            aria-label="TikTok de Jova Store"
          >
            <TikTokIcon />
            <span>TikTok</span>
          </a>
        </nav>
      </footer>

      {cartOpen && (
        <>
          <button
            className="cart-overlay"
            type="button"
            aria-label="Cerrar carrito"
            onClick={() => setCartOpen(false)}
          />
          <aside className="cart-drawer" aria-label="Carrito de compras">
            <div className="cart-header">
              <div>
                <p className="eyebrow">TU PEDIDO</p>
                <h2>Carrito</h2>
              </div>
              <button
                type="button"
                className="cart-close"
                onClick={() => setCartOpen(false)}
                aria-label="Cerrar carrito"
              >
                ×
              </button>
            </div>

            <div className="cart-items">
              {cart.length === 0 ? (
                <div className="cart-empty">
                  <strong>Tu carrito está vacío.</strong>
                  <span>Agrega tus Funkos favoritos.</span>
                </div>
              ) : (
                cart.map((item) => (
                  <article className="cart-item" key={item.id}>
                    <img src={item.image_url} alt={item.name} />
                    <div className="cart-item-info">
                      <strong>{item.name}</strong>
                      <span>${Number(item.price).toFixed(2)}</span>
                      <div className="quantity">
                        <button
                          type="button"
                          onClick={() => changeQuantity(item.id, -1)}
                          aria-label={`Quitar uno de ${item.name}`}
                        >
                          −
                        </button>
                        <b>{item.quantity}</b>
                        <button
                          type="button"
                          onClick={() => changeQuantity(item.id, 1)}
                          aria-label={`Agregar uno de ${item.name}`}
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </article>
                ))
              )}
            </div>

            {cart.length > 0 && (
              <div className="cart-footer">
                <div className="cart-totals">
                  <div>
                    <span>Subtotal</span>
                    <strong>${cartSubtotal.toFixed(2)}</strong>
                  </div>
                  <div>
                    <span>Envío Servientrega</span>
                    <strong>{formatShippingCost(cartShippingCost)}</strong>
                  </div>
                  <div className="cart-grand-total">
                    <span>Total</span>
                    <strong>${cartTotal.toFixed(2)}</strong>
                  </div>
                </div>
                <a
                  className="checkout checkout-secondary"
                  href="/cuenta?checkout=whatsapp"
                >
                  Registrar y pedir por WhatsApp
                </a>
                <a
                  className="checkout"
                  href="/cuenta?checkout=web"
                >
                  Enviar pedido en la tienda
                </a>
              </div>
            )}
          </aside>
        </>
      )}

      <a
        className="floating-wa"
        href={whatsappLink()}
        target="_blank"
        rel="noreferrer"
        aria-label="Abrir WhatsApp"
      >
        <WhatsAppIcon />
      </a>
    </main>
  );
}