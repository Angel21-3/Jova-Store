import type { SupabaseClient } from "@supabase/supabase-js";
import { type Categorized, isInCategory } from "./categories";

export type Promotion = {
  id: string;
  title: string;
  percent: number;
  category: string | null;
  product_ids: string[] | null;
  ends_on: string | null;
  active: boolean;
  show_in_carousel: boolean;
  button_label: string | null;
  target: string;
  /** Missing until the photo migration is applied. */
  image_url?: string | null;
};

type PricedProduct = Categorized & {
  id: string;
  price: number | string;
};

/** Present only on products with a current discount. */
export type Discount = {
  original_price?: number;
  discount_percent?: number;
};

export function isPromotionExpired(promotion: Promotion) {
  if (!promotion.ends_on) return false;
  // en-CA formats dates as YYYY-MM-DD, like the database.
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Guayaquil",
  }).format(new Date());
  return promotion.ends_on < today;
}

export function promotionIncludes(
  promotion: Pick<Promotion, "category" | "product_ids">,
  product: Pick<PricedProduct, "id" | keyof Categorized>
) {
  if (promotion.category) return isInCategory(product, promotion.category);
  if (promotion.product_ids) return promotion.product_ids.includes(product.id);
  return true;
}

export function getSalePrice(price: number | string, percent: number) {
  const cents = Math.round(Number(price) * 100);
  return Math.round((cents * (100 - percent)) / 100) / 100;
}

/**
 * Replaces each price with its sale price; the largest discount applies.
 * The database function product_sale_price charges the same amount.
 */
export function applyPromotions<T extends PricedProduct>(
  products: T[],
  promotions: Promotion[],
  minimumPercent = 0
): (T & Discount)[] {
  const current = promotions.filter(
    (promotion) => promotion.active && !isPromotionExpired(promotion)
  );

  return products.map((product) => {
    const percent = Math.max(
      minimumPercent,
      ...current
        .filter((promotion) => promotionIncludes(promotion, product))
        .map((promotion) => promotion.percent)
    );
    if (percent === 0) return product;

    return {
      ...product,
      price: getSalePrice(product.price, percent),
      original_price: Number(product.price),
      discount_percent: percent,
    };
  });
}

export async function loadPromotions(supabase: SupabaseClient) {
  const { data, error } = await supabase
    .from("promotions")
    .select("*")
    .eq("active", true)
    .order("created_at", { ascending: false });

  if (error) {
    // The store keeps working with its regular prices.
    console.error("No se pudieron cargar los descuentos.", error);
    return [];
  }
  return (data ?? []) as Promotion[];
}
