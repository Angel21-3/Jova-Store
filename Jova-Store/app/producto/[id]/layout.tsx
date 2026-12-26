import type { Metadata } from "next";
import {
  applyPromotions,
  type Promotion,
  PROMOTION_COLUMNS,
} from "../../../utils/promotions";

type ProductLayoutProps = {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
};

const UUID_PATTERN = /^[0-9a-f-]{36}$/i;

async function readTable<T>(query: string) {
  const response = await fetch(
    `${import.meta.env.VITE_SUPABASE_URL}/rest/v1/${query}`,
    {
      headers: { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY },
      signal: AbortSignal.timeout(3000),
    }
  );
  if (!response.ok) throw new Error(`Supabase respondió ${response.status}.`);
  return (await response.json()) as T[];
}

/** Lets WhatsApp and social networks preview a product link with its photo. */
export async function generateMetadata({
  params,
}: ProductLayoutProps): Promise<Metadata> {
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) return {};

  try {
    const [products, promotions] = await Promise.all([
      readTable<{
        id: string;
        category: string;
        name: string;
        price: number | string;
        image_url: string | null;
      }>(
        `products?id=eq.${id}&visible=eq.true&select=id,category,name,price,image_url`
      ),
      readTable<Promotion>(
        `promotions?active=eq.true&select=${PROMOTION_COLUMNS}`
      ).catch((error) => {
        // Without discounts, the preview still shows the photo.
        console.error("No se pudieron leer los descuentos.", error);
        return [];
      }),
    ]);
    const [product] = applyPromotions(products, promotions);
    if (!product) return {};

    const title = `${product.name} | Jova Store`;
    const description = `$${Number(product.price).toFixed(2)} · Figura original con envíos a todo Ecuador.`;

    return {
      title,
      description,
      openGraph: {
        type: "website",
        locale: "es_EC",
        siteName: "Jova Store",
        title,
        description,
        url: `/producto/${id}`,
        images: product.image_url ? [product.image_url] : ["/jova-logo.png"],
      },
    };
  } catch (error) {
    // The page still works with the store's general preview.
    console.error("No se pudo preparar la vista previa del producto.", error);
    return {};
  }
}

export default function ProductLayout({ children }: ProductLayoutProps) {
  return children;
}
