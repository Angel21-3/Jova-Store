const CART_KEY = "jova-cart";
const CART_CHANGE_EVENT = "jova-cart-change";

/** Call after writing the saved cart, so the header count stays current. */
export function notifyCartChange() {
  window.dispatchEvent(new Event(CART_CHANGE_EVENT));
}

export function subscribeToCart(onChange: () => void) {
  window.addEventListener(CART_CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CART_CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function getCartCount() {
  try {
    const cart = JSON.parse(window.localStorage.getItem(CART_KEY) ?? "[]") as {
      quantity: number;
      status?: string;
    }[];
    return cart
      .filter((item) => item.status !== "Bajo pedido")
      .reduce((count, item) => count + item.quantity, 0);
  } catch {
    return 0;
  }
}
