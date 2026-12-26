import type { SupabaseClient } from "@supabase/supabase-js";

export type Banner = {
  id: string;
  title: string;
  subtitle: string | null;
  image_url: string;
  button_label: string | null;
  target: string;
  active: boolean;
};

export const BANNER_COLUMNS =
  "id,title,subtitle,image_url,button_label,target,active";

/** Catalog filter that shows only discounted products. */
export const OFFERS_FILTER = "Ofertas";

/** Catalog filter a carousel button opens, or null when it opens a product. */
export function getTargetFilter(target: string) {
  if (target === "ofertas") return OFFERS_FILTER;
  if (target === "bajo-pedido") return "Bajo pedido";
  if (target.startsWith("categoria:")) return target.slice("categoria:".length);
  if (target.startsWith("producto:")) return null;
  return "Todos";
}

export function getTargetUrl(target: string) {
  const filter = getTargetFilter(target);
  if (filter === null) {
    return `/producto/${encodeURIComponent(target.slice("producto:".length))}`;
  }
  return `/?categoria=${encodeURIComponent(filter)}`;
}

export async function loadBanners(supabase: SupabaseClient) {
  const { data, error } = await supabase
    .from("banners")
    .select(BANNER_COLUMNS)
    .eq("active", true)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("No se pudo cargar el carrusel.", error);
    return [];
  }
  return (data ?? []) as Banner[];
}
