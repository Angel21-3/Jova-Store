"use client";

import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { getProductAvailability, getProductStock } from "../utils/inventory";
import { formatMoney } from "../utils/quotes";
import { normalizeText } from "../utils/text";

export type Suggestion = {
  id: string;
  name: string;
  detail?: string;
  image?: string | null;
  disabled?: boolean;
};

export type StoreProduct = {
  id: string;
  name: string;
  price: number | string;
  status: string;
  stock_quantity?: number;
  image_url?: string | null;
};

type SuggestInputProps = {
  label: string;
  value: string;
  options: Suggestion[];
  onChange: (value: string) => void;
  onChoose?: (option: Suggestion) => void;
  /** Stops the form from being sent while it has a text. */
  error?: string;
  placeholder?: string;
  minLength?: number;
  maxLength: number;
  required?: boolean;
  autoFocus?: boolean;
};

/** Products of the store with their photo, price and units left. */
export function getProductSuggestions(
  products: StoreProduct[],
  getStock: (product: StoreProduct) => number = getProductStock,
): Suggestion[] {
  return products
    .map((product) => {
      const onRequest = getProductAvailability(product) === "Bajo pedido";
      const stock = getStock(product);
      return {
        id: product.id,
        name: product.name,
        image: product.image_url,
        detail: `${formatMoney(Number(product.price))} · ${
          onRequest
            ? "Bajo pedido"
            : stock === 0
              ? "Agotado"
              : `${stock === 1 ? "Queda" : "Quedan"} ${stock}`
        }`,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
}

/** A text field with a list of suggestions that match what is typed. */
export function SuggestInput({
  label,
  value,
  options,
  onChange,
  onChoose,
  error = "",
  ...input
}: SuggestInputProps) {
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState(false);
  const [active, setActive] = useState(-1);

  // Before typing, the whole list can be seen.
  const words = typed ? normalizeText(value).split(/\s+/) : [];
  const matches = options.filter((option) => {
    const name = normalizeText(option.name);
    return words.every((word) => name.includes(word));
  });
  const showsList = open && matches.length > 0;

  useEffect(() => {
    inputRef.current?.setCustomValidity(error);
  }, [error]);

  function openList() {
    setTyped(false);
    setActive(-1);
    setOpen(true);
  }

  function choose(option: Suggestion) {
    if (option.disabled) return;
    onChange(option.name);
    onChoose?.(option);
    setOpen(false);
  }

  function move(step: number) {
    if (!showsList) {
      openList();
      return;
    }
    let next = active;
    do next += step;
    while (matches[next]?.disabled);
    if (!matches[next]) return;
    setActive(next);
    listRef.current?.children[next]?.scrollIntoView({ block: "nearest" });
  }

  function handleKey(event: KeyboardEvent) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      move(event.key === "ArrowDown" ? 1 : -1);
    } else if (event.key === "Enter" && showsList && matches[active]) {
      event.preventDefault();
      choose(matches[active]);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  }

  return (
    <div className="suggest">
      <label>
        {label}
        <input
          {...input}
          ref={inputRef}
          value={value}
          role="combobox"
          aria-expanded={showsList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            showsList && active >= 0 ? `${listId}-${active}` : undefined
          }
          autoComplete="off"
          onChange={(event) => {
            onChange(event.target.value);
            setTyped(true);
            setActive(-1);
            setOpen(true);
          }}
          onClick={() => {
            if (!open) openList();
          }}
          onKeyDown={handleKey}
          onBlur={() => setOpen(false)}
        />
      </label>
      <ul
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label={label}
        hidden={!showsList}
        // Keeps the cursor in the field, also when the list is scrolled.
        onMouseDown={(event) => event.preventDefault()}
      >
        {showsList &&
          matches.map((option, index) => (
            <li
              key={option.id}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              aria-disabled={option.disabled}
              onClick={() => choose(option)}
            >
              {option.image !== undefined && (
                <span className="suggest-photo">
                  {option.image && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={option.image} alt="" loading="lazy" />
                  )}
                </span>
              )}
              <span>
                <b>{option.name}</b>
                {option.detail && <small>{option.detail}</small>}
              </span>
            </li>
          ))}
      </ul>
    </div>
  );
}
