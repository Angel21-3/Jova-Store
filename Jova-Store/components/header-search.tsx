"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { getProductCategories } from "../utils/categories";
import { normalizeText } from "../utils/text";

const MAX_PRODUCTS = 5;
const MAX_CATEGORIES = 3;

type SearchProduct = {
  id: string;
  name: string;
  category: string;
  extra_categories?: string[] | null;
  price: number | string;
  image_url: string;
};

type HeaderSearchProps = {
  value: string;
  products: SearchProduct[];
  categories: string[];
  onChange: (value: string) => void;
  onSelectCategory: (category: string) => void;
  onShowResults: () => void;
};

export function HeaderSearch({
  value,
  products,
  categories,
  onChange,
  onSelectCategory,
  onShowResults,
}: HeaderSearchProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const query = normalizeText(value);

  const { matches, matchingCategories } = useMemo(() => {
    if (!query) return { matches: [], matchingCategories: [] };

    const byName = products.filter((product) =>
      normalizeText(product.name).includes(query)
    );
    const byCategory = products.filter(
      (product) =>
        !byName.includes(product) &&
        normalizeText(
          [product.name, ...getProductCategories(product)].join(" ")
        ).includes(query)
    );

    return {
      matches: [...byName, ...byCategory],
      matchingCategories: categories
        .filter((category) => normalizeText(category).includes(query))
        .slice(0, MAX_CATEGORIES),
    };
  }, [categories, products, query]);

  const showPanel = open && query.length > 0 && products.length > 0;

  useEffect(() => {
    if (!open) return;

    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    document.addEventListener("pointerdown", closeOnOutsideClick);
    return () =>
      document.removeEventListener("pointerdown", closeOnOutsideClick);
  }, [open]);

  function showResults() {
    setOpen(false);
    onShowResults();
  }

  return (
    <div
      className="search-box"
      ref={containerRef}
      onKeyDown={(event) => {
        if (event.key === "Escape") setOpen(false);
      }}
      onBlur={(event) => {
        // Tabbing past the last suggestion closes the panel.
        if (
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget)
        ) {
          setOpen(false);
        }
      }}
    >
      <form
        className="header-search"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          showResults();
        }}
      >
        <input
          value={value}
          onChange={(event) => {
            onChange(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder="Buscar productos..."
          aria-label="Buscar productos"
          aria-expanded={showPanel}
          aria-controls="search-suggestions"
          autoComplete="off"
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

      {showPanel && (
        <div className="search-suggestions" id="search-suggestions">
          <p className="search-suggestions-title">Productos</p>
          {matches.length === 0 && (
            <p className="search-suggestions-empty" role="status">
              No encontramos ese Funko.
            </p>
          )}
          <ul>
            {matches.slice(0, MAX_PRODUCTS).map((product) => (
              <li key={product.id}>
                <a href={`/producto/${encodeURIComponent(product.id)}`}>
                  <img
                    src={product.image_url}
                    alt=""
                    width={60}
                    height={60}
                    decoding="async"
                  />
                  <span>
                    <small>{product.category}</small>
                    <strong>{product.name}</strong>
                    <b>${Number(product.price).toFixed(2)}</b>
                  </span>
                </a>
              </li>
            ))}
          </ul>

          {matchingCategories.length > 0 && (
            <>
              <p className="search-suggestions-title">Categorías</p>
              {matchingCategories.map((category) => (
                <button
                  type="button"
                  key={category}
                  onClick={() => {
                    setOpen(false);
                    onSelectCategory(category);
                  }}
                >
                  {category}
                </button>
              ))}
            </>
          )}

          {matches.length > MAX_PRODUCTS && (
            <button
              type="button"
              className="search-suggestions-all"
              onClick={showResults}
            >
              Ver los {matches.length} resultados
            </button>
          )}
        </div>
      )}
    </div>
  );
}
