const PUBLIC_STORE_ORIGIN = "https://www.jovastoreec.com";

export function getAuthRedirectUrl(path: string) {
  return new URL(path, PUBLIC_STORE_ORIGIN).toString();
}
