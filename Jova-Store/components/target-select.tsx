type TargetSelectProps = {
  categories: { id: string; name: string }[];
  products: { id: string; name: string }[];
  defaultValue: string;
};

/** Where a carousel button takes the customer. See utils/banners.ts. */
export function TargetSelect({
  categories,
  products,
  defaultValue,
}: TargetSelectProps) {
  return (
    <label>
      ¿A dónde lleva el botón?
      <select name="target" defaultValue={defaultValue}>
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
