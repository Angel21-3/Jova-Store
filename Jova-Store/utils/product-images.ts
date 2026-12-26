type ProductImages = {
  image_url?: string | null;
  image_urls?: string[] | null;
};

export function getProductImages(product: ProductImages): string[] {
  const imageUrls = Array.isArray(product.image_urls)
    ? product.image_urls.filter((url) => typeof url === "string" && url)
    : [];
  const uniqueImageUrls = [...new Set(imageUrls)];

  return product.image_url
    ? [
        product.image_url,
        ...uniqueImageUrls.filter((url) => url !== product.image_url),
      ]
    : uniqueImageUrls;
}
