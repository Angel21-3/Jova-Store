const PUBLIC_STORE_ORIGIN = "https://jova-store-jova-store-3xgo.vercel.app";

export function getAuthRedirectUrl(path: string) {
  return new URL(path, PUBLIC_STORE_ORIGIN).toString();
}
