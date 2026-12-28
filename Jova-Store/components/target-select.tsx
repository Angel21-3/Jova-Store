import type { ReactNode } from "react";

type TargetSelectProps = {
  categories: { id: string; name: string }[];
  products: { id: string; name: string }[];
  defaultValue?: string;
  /** With onChange, the form keeps the value itself. */
  value?: string;
  onChange?: (target: string) => void;
  /** More options, shown first. */
  children?: ReactNode;
};

/** Where a button takes the customer. See utils/banners.ts. */
export function TargetSelect({
  categories,
  products,
  defaultValue,
  value,
  onChange,
  children,
}: TargetSelectProps) {
  return (
    <label>
      ¿A dónde lleva el botón?
      <select
        name="target"
        defaultValue={defaultValue}
        value={value}
        onChange={onChange && ((event) => onChange(event.target.value))}
      >
        {children}
        <option value="whatsapp">WhatsApp, para consultar</option>
        <option value="ofertas">Productos en oferta</option>
        <option value="bajo-pedido">Productos bajo pedido</option>
        <option value="catalogo">Todo el catálogo</option>
        <optgroup label="Una categoría">
          {categories.map((category) => (
            <option key={category.id} value={`categoria:${category.name}`}>
              {category.name}
            </option>
          ))}
        </optgroup>
        <optgroup label="Un producto">
          {products.map((product) => (
            <option key={product.id} value={`producto:${product.id}`}>
              {product.name}
            </option>
          ))}
        </optgroup>
      </select>
    </label>
  );
}
