"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { type CarouselSlide, HomeCarousel } from "../components/home-carousel";
import { DiscountCodeField } from "../components/discount-code-field";
import { HeaderSearch } from "../components/header-search";
import {
  NewsletterPopup,
  NewsletterSection,
} from "../components/newsletter";
import { ProductCard } from "../components/product-card";
import { createClient } from "../utils/supabase/client";
import {
  getProductAvailability,
  getProductStock,
} from "../utils/inventory";
import {
  FREE_SHIPPING_THRESHOLD,
  formatShippingCost,
  getServientregaShippingCost,
} from "../utils/shipping";
import { useDiscountCode } from "../utils/discount-code";
import { type Banner, loadBanners, OFFERS_FILTER } from "../utils/banners";
import {
  applyPromotions,
  getSalePrice,
  type Discount,
  isPromotionExpired,
  loadPromotions,
  type Promotion,
  promotionIncludes,
} from "../utils/promotions";
import { productInquiryLink } from "../utils/product-inquiry";
import { normalizeText } from "../utils/text";

const WHATSAPP = "593990343496";

type Product = {
  id: string;
  name: string;
  category: string;
  price: number | string;
  status: string;
  image_url: string;
  stock_quantity?: number;
} & Discount;

type CartItem = Product & { quantity: number };

type SortOption = "recent" | "price-asc" | "price-desc" | "name";

function syncCart(cart: CartItem[], products: Product[]) {
  return cart.flatMap((item) => {
    const product = products.find((candidate) => candidate.id === item.id);
    if (!product || getProductAvailability(product) !== "En stock") return [];

    return [
      {
        ...product,
        quantity: Math.min(item.quantity, getProductStock(product)),
      },
    ];
  });
}

function getCarouselSlides(
  banners: Banner[],
  promotions: Promotion[],
  products: Product[]
): CarouselSlide[] {
  const promotionSlides = promotions.flatMap((promotion) => {
    const included = products.filter((product) =>
      promotionIncludes(promotion, product)
    );
    if (
      !promotion.show_in_carousel ||
      isPromotionExpired(promotion) ||
      included.length === 0
    ) {
      return [];
    }

    return [
      {
        id: promotion.id,
        title: promotion.title,
        subtitle: promotion.category
          ? `En todos los productos de ${promotion.category}.`
          : promotion.product_ids
            ? "En productos seleccionados."
            : "En toda la tienda.",
        photo: promotion.image_url ?? null,
        productImages: included
          .slice(0, 3)
          .map((product) => product.image_url),
        percent: promotion.percent,
        buttonLabel: promotion.button_label ?? "Ver las ofertas",
        target: promotion.target,
      },
    ];
  });

  return [
    ...banners.map((banner) => ({
      id: banner.id,
      eyebrow: banner.target.startsWith("categoria:")
        ? banner.target.slice("categoria:".length)
        : undefined,
      title: banner.title,
      subtitle: banner.subtitle,
      photo: banner.image_url,
      productImages: [],
      buttonLabel: banner.button_label ?? "Ver más",
      target: banner.target,
    })),
    ...promotionSlides,
  ];
}

const ALL_CATEGORIES = "Todas";

function scrollToCatalog() {
  document.getElementById("catalogo")?.scrollIntoView({ behavior: "smooth" });
}

function cartSignature(cart: CartItem[]) {
  return cart
    .map((item) => `${item.id}:${item.quantity}:${Number(item.price)}`)
    .join("|");
}

function whatsappLink() {
  const message =
    "Hola Jova Store, quiero consultar por sus productos disponibles.";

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
  const [categoryPhotos, setCategoryPhotos] = useState<
    Record<string, string>
  >({});
  const [slides, setSlides] = useState<CarouselSlide[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("Todos");
  const discountCode = useDiscountCode(supabase);
  const [categoryFilter, setCategoryFilter] = useState(ALL_CATEGORIES);
  const [sort, setSort] = useState<SortOption>("recent");
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartNotice, setCartNotice] = useState("");
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const accountMenuRef = useRef<HTMLDivElement>(null);
  const cartCloseRef = useRef<HTMLButtonElement>(null);
  const [accountUser, setAccountUser] = useState<{
    email: string;
    name: string;
  } | null>(null);

  useEffect(() => {
    async function loadProducts() {
      const [productsResult, categoriesResult, promotions, banners] =
        await Promise.all([
        supabase
          .from("products")
          .select("*")
          .eq("visible", true)
          .order("created_at", { ascending: false }),
        supabase.from("categories").select("*").order("name"),
        loadPromotions(supabase),
        loadBanners(supabase),
      ]);

      if (productsResult.error) {
        console.error(productsResult.error);
        setErrorMessage("No se pudieron cargar los productos.");
      } else {
        const loadedProducts: Product[] = applyPromotions(
          (productsResult.data ?? []) as Product[],
          promotions
        );
        setProducts(loadedProducts);
        setSlides(getCarouselSlides(banners, promotions, loadedProducts));

        // Saved carts can hold outdated prices or units that were already sold.
        try {
          const savedCart = JSON.parse(
            window.localStorage.getItem("jova-cart") ?? "[]"
          ) as CartItem[];
          const updatedCart = syncCart(savedCart, loadedProducts);
          if (cartSignature(savedCart) !== cartSignature(updatedCart)) {
            setCartNotice(
              "Actualizamos tu carrito con los precios y unidades disponibles."
            );
          }
          setCart(updatedCart);
        } catch (error) {
          console.error("No se pudo actualizar el carrito guardado.", error);
        }
      }

      if (categoriesResult.error) {
        // The catalog is still usable without its category filters.
        console.error(categoriesResult.error);
      } else {
        setCategories(
          categoriesResult.data?.map((category) => category.name) ?? []
        );
        setCategoryPhotos(
          Object.fromEntries(
            (categoriesResult.data ?? [])
              .filter((category) => category.image_url)
              .map((category) => [category.name, category.image_url])
          )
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

  const categoriesWithProducts = categories.filter((category) =>
    products.some((product) => product.category === category)
  );
  const filterOptions = [
    "Todos",
    ...(products.some((product) => product.discount_percent)
      ? [OFFERS_FILTER]
      : []),
    "En stock",
    "Bajo pedido",
  ];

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

  /** Opens one filter or category from outside the catalog controls. */
  function openFilter(value: string) {
    const isCategory = ![
      "Todos",
      OFFERS_FILTER,
      "En stock",
      "Bajo pedido",
    ].includes(value);
    setFilter(isCategory ? "Todos" : value);
    setCategoryFilter(isCategory ? value : ALL_CATEGORIES);
  }

  useEffect(() => {
    if (loading) return;

    // Other pages link here to search, open a category or open the cart.
    const parameters = new URLSearchParams(window.location.search);
    const query = parameters.get("buscar");
    const category = parameters.get("categoria");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (query) setSearch(query);
    if (category) openFilter(category);
    if (query || category) scrollToCatalog();

    if (window.location.hash === "#carrito") {
      setCartOpen(true);
      // Reloading the page should not open the cart again.
      window.history.replaceState({}, "", window.location.pathname);
    }
  }, [loading]);

  useEffect(() => {
    if (!cartOpen) return;

    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement as HTMLElement | null;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setCartOpen(false);
    };

    document.body.style.overflow = "hidden";
    cartCloseRef.current?.focus();
    window.addEventListener("keydown", closeOnEscape);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
      previousFocus?.focus();
    };
  }, [cartOpen]);

  useEffect(() => {
    if (!accountMenuOpen) return;

    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!accountMenuRef.current?.contains(event.target as Node)) {
        setAccountMenuOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setAccountMenuOpen(false);
    };

    document.addEventListener("pointerdown", closeOnOutsideClick);
    window.addEventListener("keydown", closeOnEscape);

    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [accountMenuOpen]);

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

  function removeFromCart(productId: string) {
    setCart((current) => current.filter((item) => item.id !== productId));
  }

  const cartCount = cart.reduce((total, item) => total + item.quantity, 0);
  const cartSubtotal = cart.reduce(
    (total, item) => total + Number(item.price) * item.quantity,
    0
  );
  // The code is not added to other offers: each product keeps its best price.
  const codePercent = discountCode.discount?.percent ?? 0;
  const codeSavings = cart.reduce((total, item) => {
    const product = products.find(({ id }) => id === item.id);
    if (!product || codePercent === 0) return total;
    const codePrice = getSalePrice(
      product.original_price ?? product.price,
      codePercent
    );
    return total + Math.max(0, Number(item.price) - codePrice) * item.quantity;
  }, 0);
  const cartPayable = Math.round((cartSubtotal - codeSavings) * 100) / 100;
  const cartShippingCost = getServientregaShippingCost(cartPayable);
  const cartTotal = cartPayable + cartShippingCost;
  const missingForFreeShipping = Math.max(0, FREE_SHIPPING_THRESHOLD - cartPayable);

  const visible = useMemo(() => {
    const query = normalizeText(search);

    const matches = products.filter((product) => {
      const matchesSearch = normalizeText(
        `${product.name} ${product.category}`
      ).includes(query);

      const matchesFilter =
        filter === "Todos" ||
        (filter === OFFERS_FILTER && Boolean(product.discount_percent)) ||
        getProductAvailability(product) === filter;
      const matchesCategory =
        categoryFilter === ALL_CATEGORIES ||
        product.category === categoryFilter;

      return matchesSearch && matchesFilter && matchesCategory;
    });

    if (sort === "price-asc") {
      matches.sort((a, b) => Number(a.price) - Number(b.price));
    } else if (sort === "price-desc") {
      matches.sort((a, b) => Number(b.price) - Number(a.price));
    } else if (sort === "name") {
      matches.sort((a, b) => a.name.localeCompare(b.name, "es"));
    }

    return matches;
  }, [products, search, filter, categoryFilter, sort]);

  // Without anything in the carousel, the home page keeps its own cover.
  const showHero = !loading && slides.length === 0;

  return (
    <main id="inicio">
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
            className="brand-wordmark"
            src="/jova-wordmark.webp"
            alt="Jova Store"
            width={498}
            height={300}
          />
        </a>

        <HeaderSearch
          value={search}
          products={products}
          categories={categories}
          onChange={setSearch}
          onSelectCategory={(category) => {
            setSearch("");
            openFilter(category);
            scrollToCatalog();
          }}
          onShowResults={() => {
            openFilter("Todos");
            scrollToCatalog();
          }}
        />

        <nav className="topbar-actions" aria-label="Navegación principal">
          <a href="#catalogo">Catálogo</a>
          <a href="#como-comprar">Cómo comprar</a>
          <div className="account-menu" ref={accountMenuRef}>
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

      <HomeCarousel
        slides={slides}
        onSelectFilter={(selectedFilter) => {
          setSearch("");
          openFilter(selectedFilter);
          scrollToCatalog();
        }}
      />

      {loading && <div className="carousel-loading" aria-hidden="true" />}

      {showHero ? (
        <section className="hero">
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
      ) : (
        <ul className="trust-strip">
          <li>Funkos 100% originales</li>
          <li>Envíos a todo Ecuador</li>
          <li>Atención directa por WhatsApp</li>
        </ul>
      )}

      <section className="catalog" id="catalogo">
        <div className="section-heading">
          <div>
            <p className="eyebrow">NUESTRO CATÁLOGO</p>
            {showHero ? (
              <h2>Elige tu favorito</h2>
            ) : (
              <h1>Tu próximo Funko favorito está aquí</h1>
            )}
          </div>

          <div className="catalog-tools">
            <span role="status">
              {!loading && !errorMessage
                ? `${visible.length} ${
                    visible.length === 1 ? "producto" : "productos"
                  }`
                : ""}
            </span>
            <label>
              Ordenar por
              <select
                value={sort}
                onChange={(event) => setSort(event.target.value as SortOption)}
              >
                <option value="recent">Más recientes</option>
                <option value="price-asc">Menor precio</option>
                <option value="price-desc">Mayor precio</option>
                <option value="name">Nombre (A-Z)</option>
              </select>
            </label>
          </div>
        </div>

        <div className="catalog-filters">
          <div
            className="category-tiles"
            role="group"
            aria-label="Categorías"
          >
            {[ALL_CATEGORIES, ...categoriesWithProducts].map((category) => {
              const photo =
                category === ALL_CATEGORIES
                  ? "/jova-logo.png"
                  : categoryPhotos[category] ||
                    products.find(
                      (product) =>
                        product.category === category && product.image_url
                    )?.image_url;
              return (
                <button
                  key={category}
                  type="button"
                  className={categoryFilter === category ? "active" : ""}
                  aria-pressed={categoryFilter === category}
                  onClick={() => setCategoryFilter(category)}
                >
                  <span className="category-photo" aria-hidden="true">
                    {photo ? (
                      <img src={photo} alt="" loading="lazy" />
                    ) : (
                      category.charAt(0)
                    )}
                  </span>
                  {category}
                </button>
              );
            })}
          </div>
          <div className="filters" role="group" aria-label="Mostrar">
            {filterOptions.map((option) => (
              <button
                key={option}
                type="button"
                className={filter === option ? "active" : ""}
                aria-pressed={filter === option}
                onClick={() => setFilter(option)}
              >
                {option}
              </button>
            ))}
          </div>
        </div>

        {loading && (
          <div className="product-grid" role="status" aria-label="Cargando productos">
            {Array.from({ length: 8 }, (_, index) => (
              <div
                className="product-card product-skeleton"
                key={index}
                aria-hidden="true"
              >
                <div className="product-image" />
                <div className="product-info">
                  <i />
                  <i />
                  <i />
                </div>
              </div>
            ))}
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
                <ProductCard
                  key={product.id}
                  product={product}
                  action={
                    availability === "Bajo pedido" ? (
                      <a
                        className="add-cart"
                        href={productInquiryLink(product)}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Consultar ${product.name} por WhatsApp`}
                      >
                        Consultar
                      </a>
                    ) : (
                      <button
                        type="button"
                        className="add-cart"
                        onClick={() => addToCart(product)}
                        disabled={stock < 1}
                        aria-label={
                          stock < 1
                            ? `${product.name} agotado`
                            : `Agregar ${product.name} al carrito`
                        }
                      >
                        {stock < 1 ? "Agotado" : "Agregar"}
                      </button>
                    )
                  }
                />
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

              {(search ||
                filter !== "Todos" ||
                categoryFilter !== ALL_CATEGORIES) && (
                <button
                  type="button"
                  className="clear-filters"
                  onClick={() => {
                    setSearch("");
                    openFilter("Todos");
                  }}
                >
                  Ver todos los productos
                </button>
              )}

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
            <h3>Haz tu pedido</h3>
            <p>
              Agrégalo al carrito y envía tu pedido en la tienda o por WhatsApp.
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

      <NewsletterSection supabase={supabase} />
      {!loading && !cartOpen && <NewsletterPopup supabase={supabase} />}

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
          <aside
            className="cart-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Carrito de compras"
          >
            <div className="cart-header">
              <div>
                <p className="eyebrow">TU PEDIDO</p>
                <h2>Carrito</h2>
              </div>
              <button
                type="button"
                className="cart-close"
                ref={cartCloseRef}
                onClick={() => setCartOpen(false)}
                aria-label="Cerrar carrito"
              >
                ×
              </button>
            </div>

            {cart.length > 0 && (
              <div className="cart-shipping-progress">
                <span>
                  {missingForFreeShipping > 0
                    ? `Te faltan $${missingForFreeShipping.toFixed(2)} para el envío gratis`
                    : "¡Tu envío es gratis!"}
                </span>
                <progress
                  max={FREE_SHIPPING_THRESHOLD}
                  value={Math.min(cartPayable, FREE_SHIPPING_THRESHOLD)}
                  aria-label="Progreso hacia el envío gratis"
                />
              </div>
            )}

            {cartNotice && (
              <p className="cart-notice" role="status">
                {cartNotice}
              </p>
            )}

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
                      <span>
                        ${Number(item.price).toFixed(2)}
                        {item.original_price && (
                          <del>${item.original_price.toFixed(2)}</del>
                        )}
                      </span>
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
                          disabled={item.quantity >= getProductStock(item)}
                          aria-label={`Agregar uno de ${item.name}`}
                        >
                          +
                        </button>
                        <button
                          type="button"
                          className="cart-remove"
                          onClick={() => removeFromCart(item.id)}
                          aria-label={`Eliminar ${item.name} del carrito`}
                        >
                          Eliminar
                        </button>
                      </div>
                    </div>
                  </article>
                ))
              )}
            </div>

            {cart.length > 0 && (
              <div className="cart-footer">
                <DiscountCodeField {...discountCode} />
                {codePercent > 0 && codeSavings === 0 && (
                  <p className="discount-code-note">
                    Tus productos ya tienen una oferta igual o mejor. Guarda el
                    código para otra compra.
                  </p>
                )}
                <div className="cart-totals">
                  <div>
                    <span>Subtotal</span>
                    <strong>${cartSubtotal.toFixed(2)}</strong>
                  </div>
                  {codeSavings > 0 && (
                    <div className="cart-code-savings">
                      <span>Tu código ({codePercent}%)</span>
                      <strong>−${codeSavings.toFixed(2)}</strong>
                    </div>
                  )}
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