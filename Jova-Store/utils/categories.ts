export type Categorized = {
  /** Main category, shown on the product card. */
  category: string;
  /** Missing in carts saved before products had several categories. */
  extra_categories?: string[] | null;
};

/** Every category of a product, starting with the main one. */
export function getProductCategories(product: Categorized) {
  return [...new Set([product.category, ...(product.extra_categories ?? [])])];
}

export function isInCategory(product: Categorized, category: string) {
  return getProductCategories(product).includes(category);
}
