import type { Metadata } from "next";

type ProductLayoutProps = {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
};

const UUID_PATTERN = /^[0-9a-f-]{36}$/i;

/** Lets WhatsApp and social networks preview a product link with its photo. */
export async function generateMetadata({
  params,
}: ProductLayoutProps): Promise<Metadata> {
  const { id } = await params;
  if (!UUID_PATTERN.test(id)) return {};

  try {
    const response = await fetch(
      `${import.meta.env.VITE_SUPABASE_URL}/rest/v1/products?id=eq.${id}&visible=eq.true&select=name,price,image_url`,
      {
        headers: { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY },
        signal: AbortSignal.timeout(3000),
      }
    );
    if (!response.ok) throw new Error(`Supabase respondió ${response.status}.`);

    const [product] = (await response.json()) as {
      name: string;
      price: number | string;
      image_url: string | null;
    }[];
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
