"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { getCartCount, subscribeToCart } from "../utils/cart";
import { getProductCategories } from "../utils/categories";
import { applyPromotions, loadPromotions } from "../utils/promotions";
import { HeaderSearch } from "./header-search";

type SearchProduct = {
  id: string;
  name: string;
  category: string;
  extra_categories?: string[] | null;
  price: number | string;
  image_url: string;
};

/** Header for the pages outside the home page, which has its own cart drawer. */
export function SiteHeader({ supabase }: { supabase: SupabaseClient }) {
  const [search, setSearch] = useState("");
  const [products, setProducts] = useState<SearchProduct[]>([]);
  const cartCount = useSyncExternalStore(subscribeToCart, getCartCount, () => 0);
  const categories = useMemo(
    () => [...new Set(products.flatMap(getProductCategories))],
    [products]
  );

  useEffect(() => {
    let active = true;

    async function loadProducts() {
      const [{ data, error }, promotions] = await Promise.all([
        supabase
          .from("products")
          .select("id,name,category,extra_categories,price,image_url")
          .eq("visible", true)
          .order("created_at", { ascending: false }),
        loadPromotions(supabase),
      ]);

      // Without suggestions, the search still opens the results on the home page.
      if (error) console.error("No se pudieron cargar las sugerencias.", error);
      else if (active) setProducts(applyPromotions(data ?? [], promotions));
    }

    void loadProducts();
    return () => {
      active = false;
    };
  }, [supabase]);

  function openCatalog(parameter: "buscar" | "categoria", value: string) {
    window.location.assign(
      value.trim() ? `/?${parameter}=${encodeURIComponent(value.trim())}` : "/#catalogo"
    );
  }

  return (
    <div className="site-header">
      <header className="topbar">
        {/* Full reloads avoid Vinext's incompatible client transition. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a className="brand" href="/" aria-label="Jova Store, inicio">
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
          onSelectCategory={(category) => openCatalog("categoria", category)}
          onShowResults={() => openCatalog("buscar", search)}
        />

        <nav className="topbar-actions" aria-label="Navegación principal">
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/#catalogo">Catálogo</a>
          <a className="account-trigger" href="/cuenta" aria-label="Mi cuenta">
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
          </a>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a
            className="cart-button"
            href="/#carrito"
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
          </a>
        </nav>
      </header>
    </div>
  );
}
