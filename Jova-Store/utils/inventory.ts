export type ProductAvailability = "En stock" | "Bajo pedido" | "Agotado";

type ProductInventory = {
  status: string;
  stock_quantity?: number | null;
};

export function getProductStock(product: ProductInventory) {
  if (typeof product.stock_quantity === "number") {
    return Math.max(0, product.stock_quantity);
  }

  return product.status === "Bajo pedido" ? 0 : 1;
}

export function getProductAvailability(
  product: ProductInventory
): ProductAvailability {
  if (product.status === "Bajo pedido") {
    return "Bajo pedido";
  }

  return getProductStock(product) > 0 ? "En stock" : "Agotado";
}
