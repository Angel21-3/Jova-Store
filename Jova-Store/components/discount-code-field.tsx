"use client";

import Link from "next/link";
import { useId, useState } from "react";
import type { useDiscountCode } from "../utils/discount-code";

/** Not a form, because the checkout shows it inside its own form. */
export function DiscountCodeField({
  discount,
  checking,
  needsAccount,
  errorMessage,
  apply,
  remove,
}: ReturnType<typeof useDiscountCode>) {
  const [value, setValue] = useState("");
  const inputId = useId();

  if (discount) {
    return (
      <div className="discount-code discount-code-applied">
        <span role="status">
          Código <b>{discount.code}</b> aplicado
        </span>
        <button
          type="button"
          onClick={() => {
            setValue("");
            remove();
          }}
        >
          Quitar
        </button>
      </div>
    );
  }

  if (needsAccount) {
    return (
      <div className="discount-code discount-code-account">
        <p role="status">
          <b>Guardamos tu código.</b> Para usarlo, entra con la cuenta del correo
          donde lo recibiste.
        </p>
        <div>
          <Link href="/cuenta?crear=1">Crear mi cuenta</Link>
          <Link href="/cuenta">Ya tengo cuenta</Link>
          <button
            type="button"
            onClick={() => {
              setValue("");
              remove();
            }}
          >
            Quitar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="discount-code">
      <label htmlFor={inputId}>¿Tienes un código de descuento?</label>
      <div>
        <input
          id={inputId}
          value={value}
          placeholder="JOVA-"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={40}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            void apply(value);
          }}
        />
        <button
          type="button"
          disabled={checking || !value.trim()}
          onClick={() => void apply(value)}
        >
          {checking ? "Revisando..." : "Aplicar"}
        </button>
      </div>
      {errorMessage && <p role="alert">{errorMessage}</p>}
    </div>
  );
}
