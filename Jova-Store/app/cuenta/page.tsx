"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { CheckoutSection } from "../../components/checkout-section";
import { SiteHeader } from "../../components/site-header";
import { DiscountCodeField } from "../../components/discount-code-field";
import { PasswordStrength } from "../../components/password-strength";
import { checkPassword } from "../../utils/password-strength";
import { notifyCartChange } from "../../utils/cart";
import { getErrorMessage, getRetrySeconds } from "../../utils/error-message";
import { useDiscountCode } from "../../utils/discount-code";
import { applyPromotions, loadPromotions } from "../../utils/promotions";
import { PaymentInstructions } from "../../components/payment-instructions";
import { createClient } from "../../utils/supabase/client";
import { getAuthRedirectUrl } from "../../utils/auth-redirect";
import { formatOrderNumber } from "../../utils/order-number";
import {
  formatShippingCost,
  getServientregaShippingCost,
} from "../../utils/shipping";

type CartItem = {
  id: string;
  name: string;
  image_url?: string;
  price: number | string;
  status: string;
  stock_quantity?: number;
  quantity: number;
};

type OrderItem = {
  product_name: string;
  image_url: string | null;
  quantity: number;
  unit_price: number | string;
  subtotal: number | string;
};

type Order = {
  id: string;
  order_sequence: number | string;
  total: number | string;
  shipping_cost: number | string;
  status: string;
  shipping_status: string | null;
  tracking_url: string | null;
  source: string;
  payment_method: string;
  created_at: string;
  receipt_path: string | null;
  receipt_url?: string;
  order_items: OrderItem[];
};

type CustomerProfile = {
  first_name: string;
  last_name: string;
  cedula: string;
  phone: string;
  city: string;
  address: string;
};

type CheckoutChannel = "web" | "whatsapp";
type AccountSection =
  | "ordenes"
  | "informacion-personal"
  | "direcciones-envio"
  | "tarjetas-guardadas"
  | "cambiar-contrasena"
  | "seguridad-cuenta"
  | "preferencias-comunicacion"
  | "tarjetas-regalo";

const ACCOUNT_SECTIONS: AccountSection[] = [
  "ordenes",
  "informacion-personal",
  "direcciones-envio",
  "tarjetas-guardadas",
  "cambiar-contrasena",
  "seguridad-cuenta",
  "preferencias-comunicacion",
  "tarjetas-regalo",
];

function getAccountSectionFromUrl(): AccountSection {
  if (typeof window === "undefined") return "ordenes";
  const section = new URLSearchParams(window.location.search).get("seccion");
  return ACCOUNT_SECTIONS.find((candidate) => candidate === section) ?? "ordenes";
}

const WHATSAPP = "593990343496";
const RESEND_CONFIRMATION_COOLDOWN_SECONDS = 60;
const ORDER_STATUS_LABELS: Record<string, string> = {
  pendiente: "Pendiente de aprobación",
  aprobado: "Aprobado",
  rechazado: "Rechazado",
};
const SHIPPING_STATUS_LABELS: Record<string, string> = {
  pedido_recibido: "Pedido recibido",
  recogido: "Recogido",
  en_transito: "En tránsito",
  entregado: "Entregado",
};

export default function AccountPage() {
  const [supabase] = useState(() => createClient());
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [cedula, setCedula] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [mode, setMode] = useState<
    "login" | "register" | "forgot" | "confirm"
  >("login");
  const [accountSection, setAccountSection] = useState<AccountSection>(
    getAccountSectionFromUrl
  );
  const [passwordRecovery, setPasswordRecovery] = useState(() => {
    if (typeof window === "undefined") return false;
    return new URLSearchParams(window.location.search).get("actualizar") === "1";
  });
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [checkoutChannel, setCheckoutChannel] = useState<CheckoutChannel | null>(
    () => {
      if (typeof window === "undefined") return null;
      const channel = new URLSearchParams(window.location.search).get("checkout");
      return channel === "web" || channel === "whatsapp" ? channel : null;
    }
  );
  const [cart, setCart] = useState<CartItem[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [orderConfirmation, setOrderConfirmation] = useState<{
    orderNumber: string | null;
    orderId: string;
    items: CartItem[];
    subtotal: number;
    shippingCost: number;
    total: number;
    receiptAttached: boolean;
  } | null>(null);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [userEmail, setUserEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [pendingConfirmationEmail, setPendingConfirmationEmail] = useState("");
  const [resendCooldown, setResendCooldown] = useState(0);

  useEffect(() => {
    if (resendCooldown <= 0) return;

    const timeout = window.setTimeout(
      () => setResendCooldown((remaining) => Math.max(0, remaining - 1)),
      1000
    );
    return () => window.clearTimeout(timeout);
  }, [resendCooldown]);

  const loadOrders = useCallback(async () => {
    const { data, error } = await supabase
      .from("orders")
      .select(
        "id,order_sequence,total,shipping_cost,status,shipping_status,tracking_url,source,payment_method,created_at,receipt_path,order_items(product_name,image_url,quantity,unit_price,subtotal)"
      )
      .order("created_at", { ascending: false });

    if (error) {
      setMessage(`No se pudo cargar el historial. ${getErrorMessage(error)}`);
      return;
    }

    const ordersWithReceipts = await Promise.all(
      (data ?? []).map(async (order) => {
        if (!order.receipt_path) return order;
        const { data: receipt, error: receiptError } = await supabase.storage
          .from("order-receipts")
          .createSignedUrl(order.receipt_path, 3600);

        if (receiptError) {
          setMessage(
            `No se pudo abrir el comprobante del pedido ${order.id.slice(0, 8)}. ${getErrorMessage(receiptError)}`
          );
          return order;
        }
        return { ...order, receipt_url: receipt.signedUrl };
      })
    );
    setOrders(ordersWithReceipts);
  }, [supabase]);

  const loadProfile = useCallback(
    async (userId: string, metadata: Record<string, unknown>) => {
      const { data, error } = await supabase
        .from("customer_profiles")
        .select("first_name,last_name,cedula,phone,city,address")
        .eq("user_id", userId)
        .maybeSingle();

      if (error) {
        setMessage(`No se pudo cargar tu perfil. ${getErrorMessage(error)}`);
        return;
      }

      const profile = (data ?? {
        first_name: String(metadata.first_name ?? ""),
        last_name: String(metadata.last_name ?? ""),
        cedula: String(metadata.cedula ?? ""),
        phone: String(metadata.phone ?? ""),
        city: String(metadata.city ?? ""),
        address: String(metadata.address ?? ""),
      }) as CustomerProfile;

      setFirstName(profile.first_name);
      setLastName(profile.last_name);
      setCedula(profile.cedula);
      setPhone(profile.phone);
      setCity(profile.city);
      setAddress(profile.address);
    },
    [supabase]
  );

  const sendWelcomeEmail = useCallback(
    async (user: User) => {
      if (
        !user.email_confirmed_at ||
        user.user_metadata.welcome_email_pending !== true
      ) {
        return;
      }

      try {
        const { error } = await supabase.functions.invoke("welcome-email");
        if (error) {
          console.error("No se pudo enviar el correo de bienvenida:", error);
          setMessage(
            "Tu cuenta está activa, pero no se pudo enviar el correo de bienvenida."
          );
        }
      } catch (error) {
        console.error("No se pudo enviar el correo de bienvenida:", error);
        setMessage(
          "Tu cuenta está activa, pero no se pudo enviar el correo de bienvenida."
        );
      }
    },
    [supabase]
  );

  const loadUser = useCallback(async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error && error.name !== "AuthSessionMissingError") {
      setMessage(`No se pudo verificar la sesión. ${getErrorMessage(error)}`);
      setLoading(false);
      return;
    }

    if (data.user) {
      setUserEmail(data.user.email ?? "");
      await Promise.all([
        loadOrders(),
        loadProfile(data.user.id, data.user.user_metadata),
      ]);
      void sendWelcomeEmail(data.user);
    }
    setLoading(false);
  }, [supabase, loadOrders, loadProfile, sendWelcomeEmail]);

  useEffect(() => {
    const savedCart = window.localStorage.getItem("jova-cart");
    if (savedCart) {
      try {
        // Restore the cart after hydration because localStorage is browser-only.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setCart(
          // Products on request are arranged over WhatsApp, not bought here.
          (JSON.parse(savedCart) as CartItem[]).filter(
            (item) => item.status !== "Bajo pedido"
          )
        );
      } catch {
        window.localStorage.removeItem("jova-cart");
      }
    }

    // Supabase returns here with the error when an email link has expired.
    const linkError = new URLSearchParams(window.location.hash.slice(1));
    const linkErrorCode =
      linkError.get("error_code") ??
      new URLSearchParams(window.location.search).get("error_code");
    if (linkErrorCode) {
      setMessage(getErrorMessage({ code: linkErrorCode }));
    }

    void loadUser();
  }, [loadUser]);

  const discountCode = useDiscountCode(supabase, userEmail);
  const codePercent = discountCode.discount?.percent ?? 0;

  useEffect(() => {
    let cancelled = false;

    async function updateCartPrices() {
      const [{ data, error }, promotions] = await Promise.all([
        supabase.from("products").select("id,category,price").eq("visible", true),
        loadPromotions(supabase),
      ]);
      if (cancelled) return;
      if (error) {
        console.error("No se pudieron actualizar los precios.", error);
        return;
      }

      // A discount may have started or ended since the cart was saved.
      const currentProducts = applyPromotions(
        data ?? [],
        promotions,
        codePercent
      );
      setCart((current) =>
        current.map((item) => {
          const product = currentProducts.find(({ id }) => id === item.id);
          return product ? { ...item, price: product.price } : item;
        })
      );
    }

    void updateCartPrices();
    return () => {
      cancelled = true;
    };
  }, [supabase, codePercent]);

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setPasswordRecovery(true);
      }
    });

    return () => subscription.unsubscribe();
  }, [supabase]);

  useEffect(() => {
    if (!userEmail || accountSection !== "ordenes") return;

    const refreshVisibleOrders = () => {
      if (document.visibilityState === "visible") {
        void loadOrders();
      }
    };

    const intervalId = window.setInterval(refreshVisibleOrders, 30_000);
    window.addEventListener("focus", refreshVisibleOrders);
    document.addEventListener("visibilitychange", refreshVisibleOrders);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", refreshVisibleOrders);
      document.removeEventListener("visibilitychange", refreshVisibleOrders);
    };
  }, [accountSection, loadOrders, userEmail]);

  useEffect(() => {
    const handleHistoryChange = () => {
      setAccountSection(getAccountSectionFromUrl());
    };
    window.addEventListener("popstate", handleHistoryChange);
    return () => window.removeEventListener("popstate", handleHistoryChange);
  }, []);

  function navigateAccountSection(
    event: React.MouseEvent<HTMLAnchorElement>,
    section: AccountSection
  ) {
    event.preventDefault();
    const url = new URL(window.location.href);
    url.searchParams.set("seccion", section);
    url.hash = "";
    window.history.pushState({}, "", url);
    setAccountSection(section);
    if (section === "ordenes") {
      void loadOrders();
    }
    setMessage("");
    window.scrollTo(0, 0);
  }

  // A password must not contain the customer's own name or email.
  const personalData = [firstName, lastName, (userEmail || email).split("@")[0]];

  async function requestPasswordReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");

    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: getAuthRedirectUrl("/cuenta?actualizar=1"),
    });

    if (error) {
      setMessage(`No se pudo enviar el correo. ${getErrorMessage(error)}`);
    } else {
      setMessage(
        "Si existe una cuenta con ese correo, recibirás un enlace para cambiar la contraseña. Revisa también el correo no deseado."
      );
    }
    setSaving(false);
  }

  async function updatePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const { problem } = checkPassword(newPassword, personalData);
    if (problem) {
      setMessage(problem);
      return;
    }
    if (newPassword !== confirmPassword) {
      setMessage("Las contraseñas no coinciden.");
      return;
    }

    setSaving(true);
    setMessage("");
    const { error } = await supabase.auth.updateUser({ password: newPassword });

    if (error) {
      setMessage(`No se pudo cambiar la contraseña. ${getErrorMessage(error)}`);
      setSaving(false);
      return;
    }

    setPasswordRecovery(false);
    setNewPassword("");
    setConfirmPassword("");
    setMessage("Tu contraseña se actualizó correctamente.");
    if (
      new URLSearchParams(window.location.search).get("volver") === "admin"
    ) {
      window.location.replace("/admin");
      return;
    }
    window.history.replaceState({}, "", "/cuenta");
    await loadUser();
    setSaving(false);
  }

  function showConfirmation(confirmationEmail: string, cooldown: number) {
    setPendingConfirmationEmail(confirmationEmail);
    setResendCooldown(cooldown);
    setMode("confirm");
  }

  async function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode === "register") {
      const { problem } = checkPassword(password, personalData);
      if (problem) {
        setMessage(problem);
        return;
      }
    }
    setSaving(true);
    setMessage("");

    if (mode === "register") {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            first_name: firstName.trim(),
            last_name: lastName.trim(),
            welcome_email_pending: true,
          },
          emailRedirectTo: getAuthRedirectUrl(
            `/cuenta${checkoutChannel ? `?checkout=${checkoutChannel}` : ""}`
          ),
        },
      });

      if (error) {
        const seconds = getRetrySeconds(error);
        if (seconds !== null) {
          // The confirmation email was sent moments ago.
          showConfirmation(email.trim(), seconds);
        } else {
          setMessage(`No se pudo crear la cuenta. ${getErrorMessage(error)}`);
        }
      } else if (data.user?.identities?.length === 0) {
        // Supabase answers this way when the email already has an account.
        setMode("login");
        setMessage(
          "Ya hay una cuenta con ese correo. Inicia sesión o cambia tu contraseña."
        );
      } else if (data.user && !data.session) {
        showConfirmation(
          data.user.email ?? email.trim(),
          RESEND_CONFIRMATION_COOLDOWN_SECONDS
        );
      } else {
        setPendingConfirmationEmail("");
        setUserEmail(data.user?.email ?? email);
        if (data.user) {
          await Promise.all([
            loadOrders(),
            loadProfile(data.user.id, data.user.user_metadata),
          ]);
          void sendWelcomeEmail(data.user);
        }
      }
    } else {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error?.code === "email_not_confirmed") {
        showConfirmation(email.trim(), 0);
      } else if (error) {
        setMessage(getErrorMessage(error));
      } else {
        setUserEmail(data.user.email ?? email);
        await Promise.all([
          loadOrders(),
          loadProfile(data.user.id, data.user.user_metadata),
        ]);
        void sendWelcomeEmail(data.user);
      }
    }

    setSaving(false);
  }

  async function resendConfirmationEmail() {
    if (!pendingConfirmationEmail || resendCooldown > 0) return;

    setSaving(true);
    setMessage("");

    const { error } = await supabase.auth.resend({
      type: "signup",
      email: pendingConfirmationEmail,
      options: {
        emailRedirectTo: getAuthRedirectUrl(
          `/cuenta${checkoutChannel ? `?checkout=${checkoutChannel}` : ""}`
        ),
      },
    });

    setResendCooldown(
      getRetrySeconds(error) ?? RESEND_CONFIRMATION_COOLDOWN_SECONDS
    );
    setMessage(
      error
        ? `No se pudo reenviar el correo. ${getErrorMessage(error)}`
        : "Correo de confirmación reenviado. Revisa tu bandeja de entrada y spam."
    );
    setSaving(false);
  }

  async function saveProfile() {
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) {
      setMessage("Inicia sesión nuevamente para guardar tus datos.");
      return false;
    }

    const profile: CustomerProfile & { user_id: string } = {
      user_id: userData.user.id,
      first_name: firstName.trim(),
      last_name: lastName.trim(),
      cedula: cedula.trim(),
      phone: phone.trim(),
      city: city.trim(),
      address: address.trim(),
    };

    const { error } = await supabase
      .from("customer_profiles")
      .upsert(profile, { onConflict: "user_id" });

    if (error) {
      setMessage(`No se pudieron guardar tus datos. ${getErrorMessage(error)}`);
      return false;
    }
    return true;
  }

  async function saveAccountDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    const saved = await saveProfile();
    if (saved) {
      setMessage("Tu información se guardó correctamente.");
    }
    setSaving(false);
  }

  async function sendPasswordChangeLink() {
    setSaving(true);
    setMessage("");
    const { error } = await supabase.auth.resetPasswordForEmail(userEmail, {
      redirectTo: getAuthRedirectUrl("/cuenta?actualizar=1"),
    });

    if (error) {
      setMessage(`No se pudo enviar el enlace. ${getErrorMessage(error)}`);
    } else {
      setMessage("Te enviamos un enlace para cambiar tu contraseña.");
    }
    setSaving(false);
  }

  async function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!checkoutChannel || cart.length === 0) return;

    setSaving(true);
    setMessage("");

    const whatsappWindow =
      checkoutChannel === "whatsapp"
        ? window.open("about:blank", "_blank")
        : null;

    const profileSaved = await saveProfile();
    if (!profileSaved) {
      whatsappWindow?.close();
      setSaving(false);
      return;
    }

    let receiptPath: string | null = null;
    if (receiptFile) {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      if (userError || !userData.user) {
        whatsappWindow?.close();
        setMessage("Inicia sesión nuevamente para guardar el comprobante.");
        setSaving(false);
        return;
      }

      const extensionByType: Record<string, string> = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/webp": "webp",
      };
      const extension = extensionByType[receiptFile.type];
      if (!extension) {
        whatsappWindow?.close();
        setMessage("El comprobante debe ser JPG, PNG o WebP.");
        setSaving(false);
        return;
      }

      receiptPath = `${userData.user.id}/${crypto.randomUUID()}.${extension}`;
      const { error: uploadError } = await supabase.storage
        .from("order-receipts")
        .upload(receiptPath, receiptFile, {
          contentType: receiptFile.type,
          upsert: false,
        });

      if (uploadError) {
        whatsappWindow?.close();
        setMessage(`No se pudo subir el comprobante. ${getErrorMessage(uploadError)}`);
        setSaving(false);
        return;
      }
    }

    const { data: orderId, error } = await supabase.rpc(
      "place_order_with_receipt",
      {
        p_items: cart.map((item) => ({
          product_id: item.id,
          quantity: item.quantity,
        })),
        p_channel: checkoutChannel,
        p_receipt_path: receiptPath,
        p_discount_code: discountCode.discount?.code ?? null,
      }
    );

    if (error || !orderId) {
      whatsappWindow?.close();
      if (receiptPath) {
        const { error: cleanupError } = await supabase.storage
          .from("order-receipts")
          .remove([receiptPath]);
        if (cleanupError) {
          console.error("No se pudo borrar el comprobante sin uso.", cleanupError);
        }
      }
      setMessage(`No se pudo guardar el pedido. ${getErrorMessage(error)}`);
      setSaving(false);
      return;
    }

    const { data: savedOrder, error: orderNumberError } = await supabase
      .from("orders")
      .select("order_sequence,total,shipping_cost")
      .eq("id", orderId)
      .single();
    const orderNumberLookupError =
      !savedOrder || orderNumberError
        ? "No pudimos mostrar su número ahora; lo verás en tu historial."
        : null;

    const estimatedSubtotal = cart.reduce(
      (sum, item) => sum + Number(item.price) * item.quantity,
      0
    );
    const shippingCost = savedOrder
      ? Number(savedOrder.shipping_cost)
      : getServientregaShippingCost(estimatedSubtotal);
    const total = savedOrder
      ? Number(savedOrder.total)
      : estimatedSubtotal + shippingCost;
    const subtotal = total - shippingCost;
    const orderNumber = savedOrder
      ? formatOrderNumber(savedOrder.order_sequence)
      : null;
    const whatsappMessage = `Hola Jova Store, registré el pedido ${
      orderNumber ?? "confirmado"
    }.

${cart
  .map(
    (item) =>
      `• ${item.name} x${item.quantity} - $${(
        Number(item.price) * item.quantity
      ).toFixed(2)}`
  )
  .join("\n")}

Subtotal: $${subtotal.toFixed(2)}
Envío Servientrega: ${formatShippingCost(shippingCost)}
Total: $${total.toFixed(2)}
Cliente: ${firstName} ${lastName}
Teléfono: ${phone}
Ciudad: ${city}
Dirección: ${address}`;

    setOrderConfirmation({
      orderNumber,
      orderId,
      items: cart,
      subtotal,
      shippingCost,
      total,
      receiptAttached: receiptPath !== null,
    });
    window.localStorage.removeItem("jova-cart");
    discountCode.remove();
    notifyCartChange();
    setCart([]);
    setReceiptFile(null);
    setCheckoutChannel(null);
    window.history.replaceState({}, "", "/cuenta");
    const orderReference = orderNumber ? ` ${orderNumber}` : "";
    const orderSavedMessage =
      `El pedido${orderReference} se guardó y está pendiente de verificación.` +
      (orderNumberLookupError
        ? ` ${orderNumberLookupError}`
        : "");
    setMessage(orderSavedMessage);
    await loadOrders();

    if (checkoutChannel === "whatsapp") {
      const whatsappUrl = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(
        whatsappMessage
      )}`;
      if (whatsappWindow) {
        whatsappWindow.location.href = whatsappUrl;
      } else {
        window.location.assign(whatsappUrl);
      }
      setMessage(`${orderSavedMessage} Continúa por WhatsApp.`);
    }
    setSaving(false);
  }

  const cartSubtotal = cart.reduce(
    (sum, item) => sum + Number(item.price) * item.quantity,
    0
  );
  const cartShippingCost = getServientregaShippingCost(cartSubtotal);
  const cartTotal = cartSubtotal + cartShippingCost;

  const isCheckingOut =
    checkoutChannel !== null && accountSection === "ordenes";

  async function logout() {
    const { error } = await supabase.auth.signOut();
    if (error) {
      setMessage(`No se pudo cerrar sesión. ${getErrorMessage(error)}`);
      return;
    }
    setUserEmail("");
    setOrders([]);
  }

  if (loading) {
    return <main className="account-page">Cargando cuenta...</main>;
  }

  return (
    <main className="account-page">
      <SiteHeader supabase={supabase} />

      <section
        className={`account-content${
          userEmail && !passwordRecovery ? " account-content-dashboard" : ""
        }`}
      >
        {passwordRecovery ? (
          <div className="account-card">
            <p className="eyebrow">
              <span className="brand-black">JOVA</span>{" "}
              <span className="brand-purple">STORE</span>
            </p>
            <h1>Cambia tu contraseña</h1>
            <p className="account-description">
              Elige una contraseña nueva para tu cuenta.
            </p>
            <form className="account-form" onSubmit={updatePassword}>
              <label>
                Nueva contraseña
                <input
                  type="password"
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  autoComplete="new-password"
                  aria-describedby="new-password-strength"
                  required
                />
              </label>
              <PasswordStrength
                id="new-password-strength"
                password={newPassword}
                personalData={personalData}
              />
              <label>
                Confirma la nueva contraseña
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
              </label>
              <button className="account-submit" disabled={saving}>
                {saving ? "Guardando..." : "Guardar nueva contraseña"}
              </button>
            </form>
            {message && <p className="account-message">{message}</p>}
          </div>
        ) : !userEmail && mode === "confirm" ? (
          <div className="account-card">
            <p className="eyebrow">
              <span className="brand-black">JOVA</span>{" "}
              <span className="brand-purple">STORE</span>
            </p>
            <h1>Revisa tu correo</h1>
            <p className="account-description">
              Falta un paso para activar tu cuenta. Enviamos un enlace a{" "}
              <strong>{pendingConfirmationEmail}</strong>.
            </p>
            <ol className="account-steps">
              <li>Abre el correo de Jova Store. Si no lo ves, mira en spam.</li>
              <li>Toca el enlace para confirmar tu cuenta.</li>
              <li>Vuelve aquí e inicia sesión.</li>
            </ol>
            <button
              className="account-submit"
              type="button"
              onClick={() => {
                setMode("login");
                setMessage("");
              }}
            >
              Ya confirmé, iniciar sesión
            </button>
            <button
              className="account-switch"
              type="button"
              disabled={saving || resendCooldown > 0}
              onClick={resendConfirmationEmail}
            >
              {saving
                ? "Enviando correo..."
                : resendCooldown > 0
                  ? `Podrás reenviar el correo en ${resendCooldown}s`
                  : "No me llegó, reenviar correo"}
            </button>
            <button
              className="account-switch"
              type="button"
              onClick={() => {
                setMode("register");
                setMessage("");
              }}
            >
              Escribí mal mi correo
            </button>
            {message && (
              <p className="account-message" role="status">
                {message}
              </p>
            )}
          </div>
        ) : !userEmail ? (
          <div className="account-card">
            <p className="eyebrow">
              <span className="brand-black">JOVA</span>{" "}
              <span className="brand-purple">STORE</span>
            </p>
            <h1>
              {mode === "login"
                ? "Inicia sesión"
                : mode === "register"
                  ? "Crear cuenta"
                  : "Recupera tu contraseña"}
            </h1>
            <p className="account-description">
              {mode === "forgot"
                ? "Te enviaremos un enlace para crear una contraseña nueva."
                : "Guarda tus pedidos y consulta su estado desde tu cuenta."}
            </p>

            <form
              className="account-form"
              onSubmit={mode === "forgot" ? requestPasswordReset : authenticate}
            >
              {mode === "register" && (
                <>
                  <label>
                    Nombre
                    <input
                      value={firstName}
                      onChange={(event) => setFirstName(event.target.value)}
                      autoComplete="given-name"
                      required
                    />
                  </label>
                  <label>
                    Apellido
                    <input
                      value={lastName}
                      onChange={(event) => setLastName(event.target.value)}
                      autoComplete="family-name"
                      required
                    />
                  </label>
                </>
              )}
              <label>
                Correo electrónico
                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  autoComplete="email"
                  required
                />
              </label>
              {mode !== "forgot" && (
                <label>
                  Contraseña
                  <input
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    autoComplete={
                      mode === "login" ? "current-password" : "new-password"
                    }
                    aria-describedby={
                      mode === "register" ? "password-strength" : undefined
                    }
                    required
                  />
                </label>
              )}
              {mode === "register" && (
                <PasswordStrength
                  id="password-strength"
                  password={password}
                  personalData={personalData}
                />
              )}
              <button className="account-submit" disabled={saving}>
                {saving
                  ? "Procesando..."
                  : mode === "login"
                    ? "Iniciar sesión"
                    : mode === "register"
                      ? "Crear cuenta"
                      : "Enviar enlace"}
              </button>
            </form>

            {mode === "login" && (
              <button
                className="account-switch"
                type="button"
                onClick={() => {
                  setMode("forgot");
                  setMessage("");
                }}
              >
                ¿Olvidaste tu contraseña?
              </button>
            )}
            <button
              className="account-switch"
              type="button"
              onClick={() => {
                setMode(mode === "register" ? "login" : "register");
                setMessage("");
              }}
            >
              {mode === "login"
                ? "¿No tienes cuenta? Regístrate"
                : mode === "register"
                  ? "¿Ya tienes cuenta? Inicia sesión"
                  : "Volver a iniciar sesión"}
            </button>
            {message && (
              <p className="account-message" role="status">
                {message}
              </p>
            )}
          </div>
        ) : (
          <div
            className={
              isCheckingOut ? "account-checkout-layout" : "account-dashboard-layout"
            }
          >
            {!isCheckingOut && (
            <aside className="account-sidebar">
              <h2>Administrar cuenta</h2>
              <nav aria-label="Administrar cuenta">
                <a
                  href="?seccion=ordenes"
                  aria-current={accountSection === "ordenes" ? "page" : undefined}
                  onClick={(event) => navigateAccountSection(event, "ordenes")}
                >
                  Historial de compras
                </a>
                <a
                  href="?seccion=informacion-personal"
                  aria-current={
                    accountSection === "informacion-personal" ? "page" : undefined
                  }
                  onClick={(event) =>
                    navigateAccountSection(event, "informacion-personal")
                  }
                >
                  Información personal
                </a>
                <a
                  href="?seccion=direcciones-envio"
                  aria-current={
                    accountSection === "direcciones-envio" ? "page" : undefined
                  }
                  onClick={(event) =>
                    navigateAccountSection(event, "direcciones-envio")
                  }
                >
                  Direcciones de envío
                </a>
                <a
                  href="?seccion=tarjetas-guardadas"
                  aria-current={
                    accountSection === "tarjetas-guardadas" ? "page" : undefined
                  }
                  onClick={(event) =>
                    navigateAccountSection(event, "tarjetas-guardadas")
                  }
                >
                  Tarjetas guardadas
                </a>
                <a
                  href="?seccion=cambiar-contrasena"
                  aria-current={
                    accountSection === "cambiar-contrasena" ? "page" : undefined
                  }
                  onClick={(event) =>
                    navigateAccountSection(event, "cambiar-contrasena")
                  }
                >
                  Cambiar contraseña
                </a>
                <a
                  href="?seccion=seguridad-cuenta"
                  aria-current={
                    accountSection === "seguridad-cuenta" ? "page" : undefined
                  }
                  onClick={(event) =>
                    navigateAccountSection(event, "seguridad-cuenta")
                  }
                >
                  Seguridad de la cuenta
                </a>
                <a
                  href="?seccion=preferencias-comunicacion"
                  aria-current={
                    accountSection === "preferencias-comunicacion"
                      ? "page"
                      : undefined
                  }
                  onClick={(event) =>
                    navigateAccountSection(event, "preferencias-comunicacion")
                  }
                >
                  Preferencias de comunicación
                </a>
                <a
                  className="account-sidebar-emphasis"
                  href="?seccion=tarjetas-regalo"
                  aria-current={
                    accountSection === "tarjetas-regalo" ? "page" : undefined
                  }
                  onClick={(event) =>
                    navigateAccountSection(event, "tarjetas-regalo")
                  }
                >
                  Tarjetas de regalo
                </a>
              </nav>
            </aside>
            )}

            <div className="account-dashboard-main">
            {!isCheckingOut && (
            <div className="account-title-row">
              <div>
                <p className="eyebrow">MI CUENTA</p>
                <h1>Hola, {userEmail}</h1>
              </div>
              <button className="account-logout" onClick={logout}>
                Cerrar sesión
              </button>
            </div>
            )}

            {accountSection === "ordenes" &&
              orderConfirmation &&
              !checkoutChannel && (
              <section className="account-card order-confirmation">
                <p className="eyebrow">PEDIDO CONFIRMADO</p>
                <h2>¡Gracias por tu pedido!</h2>
                <p className="account-description">
                  {orderConfirmation.orderNumber ? (
                    <>
                      Tu número de pedido es{" "}
                      <strong>{orderConfirmation.orderNumber}</strong>.
                    </>
                  ) : (
                    <>
                      El pedido se guardó, pero no se pudo recuperar el número.
                      Referencia interna: {orderConfirmation.orderId}
                    </>
                  )}
                </p>
                <ul className="confirmation-items">
                  {orderConfirmation.items.map((item) => (
                    <li key={item.id}>
                      {item.image_url ? (
                        <img
                          className="checkout-product-image"
                          src={item.image_url}
                          alt={item.name}
                        />
                      ) : null}
                      <span>
                        {item.name} × {item.quantity}
                      </span>
                      <strong>
                        ${(Number(item.price) * item.quantity).toFixed(2)}
                      </strong>
                    </li>
                  ))}
                </ul>
                <div className="checkout-totals">
                  <span>
                    Subtotal: ${orderConfirmation.subtotal.toFixed(2)}
                  </span>
                  <span>
                    Envío Servientrega:{" "}
                    {formatShippingCost(orderConfirmation.shippingCost)}
                  </span>
                  <strong>Total: ${orderConfirmation.total.toFixed(2)}</strong>
                </div>
                {orderConfirmation.receiptAttached ? (
                  <p className="payment-empty">
                    Recibimos tu comprobante. Verificaremos el pago y verás aquí
                    cuando el pedido esté aprobado.
                  </p>
                ) : (
                  <PaymentInstructions
                    supabase={supabase}
                    total={orderConfirmation.total}
                    orderNumber={
                      orderConfirmation.orderNumber ?? orderConfirmation.orderId
                    }
                  />
                )}
              </section>
            )}

            {isCheckingOut ? (
              <>
              <ol className="checkout-steps" aria-label="Pasos de la compra">
                <li className="done">
                  {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
                  <a href="/#carrito">Carrito</a>
                </li>
                <li aria-current="step">Datos y pago</li>
                <li>Confirmación</li>
              </ol>
              <section className="account-card order-checkout">
                <p className="eyebrow">
                  {checkoutChannel === "whatsapp"
                    ? "PEDIDO POR WHATSAPP"
                    : "PEDIDO EN LA TIENDA"}
                </p>
                <h2>Confirma tus datos</h2>
                <p className="account-description">
                  El pedido quedará pendiente hasta que Jova Store lo apruebe.
                </p>
                {cart.length === 0 ? (
                  <p className="account-message">
                    Tu carrito está vacío. Vuelve a la tienda para agregar productos.
                  </p>
                ) : (
                  <form className="account-form" onSubmit={submitOrder}>
                    <CheckoutSection
                      icon="person"
                      title="¿Quién recibe el pedido?"
                      description="Escribe los datos como aparecen en tu cédula."
                    >
                      <div className="checkout-fields">
                        <label>
                          Nombre
                          <input
                            value={firstName}
                            onChange={(event) => setFirstName(event.target.value)}
                            autoComplete="given-name"
                            required
                          />
                        </label>
                        <label>
                          Apellido
                          <input
                            value={lastName}
                            onChange={(event) => setLastName(event.target.value)}
                            autoComplete="family-name"
                            required
                          />
                        </label>
                        <label>
                          Cédula
                          <input
                            value={cedula}
                            onChange={(event) => setCedula(event.target.value)}
                            inputMode="numeric"
                            minLength={10}
                            maxLength={10}
                            placeholder="10 números"
                            pattern="[0-9]{10}"
                            title="Ingresa los 10 dígitos de tu cédula."
                            required
                          />
                        </label>
                        <label>
                          Número de teléfono
                          <input
                            type="tel"
                            value={phone}
                            onChange={(event) => setPhone(event.target.value)}
                            autoComplete="tel"
                            placeholder="099 123 4567"
                            minLength={7}
                            pattern="[0-9+\(\) \-]{7,20}"
                            required
                          />
                        </label>
                      </div>
                    </CheckoutSection>
                    <CheckoutSection
                      icon="place"
                      title="¿Dónde lo entregamos?"
                      description="Enviamos por Servientrega a todo el Ecuador."
                    >
                      <div className="checkout-fields">
                        <label className="checkout-field-wide">
                          Ciudad
                          <input
                            value={city}
                            onChange={(event) => setCity(event.target.value)}
                            autoComplete="address-level2"
                            placeholder="Quito"
                            required
                          />
                        </label>
                        <label className="checkout-field-wide">
                          Dirección de entrega
                          <textarea
                            value={address}
                            onChange={(event) => setAddress(event.target.value)}
                            autoComplete="street-address"
                            aria-describedby="address-hint"
                            rows={3}
                            required
                          />
                          <small id="address-hint">
                            Incluye calles, número de casa y una referencia para
                            encontrarte fácilmente.
                          </small>
                        </label>
                      </div>
                    </CheckoutSection>
                    <CheckoutSection icon="order" title="Resumen del pedido">
                      <ul className="checkout-items">
                        {cart.map((item) => (
                          <li key={item.id}>
                            {item.image_url ? (
                              <img
                                className="checkout-product-image"
                                src={item.image_url}
                                alt={item.name}
                              />
                            ) : null}
                            <span>
                              {item.name} × {item.quantity}
                            </span>
                            <b>
                              ${(Number(item.price) * item.quantity).toFixed(2)}
                            </b>
                          </li>
                        ))}
                      </ul>
                      <DiscountCodeField {...discountCode} />
                      {codePercent > 0 && (
                        <p className="discount-code-note">
                          Los precios ya incluyen tu {codePercent}%. No se suma a
                          otras ofertas.
                        </p>
                      )}
                      <dl className="checkout-totals">
                        <div>
                          <dt>Subtotal</dt>
                          <dd>${cartSubtotal.toFixed(2)}</dd>
                        </div>
                        <div>
                          <dt>Envío Servientrega</dt>
                          <dd>{formatShippingCost(cartShippingCost)}</dd>
                        </div>
                        <div className="checkout-grand-total">
                          <dt>Total</dt>
                          <dd>${cartTotal.toFixed(2)}</dd>
                        </div>
                      </dl>
                    </CheckoutSection>
                    <PaymentInstructions supabase={supabase} total={cartTotal} />
                    <label className="receipt-upload">
                      Adjunta tu comprobante (puedes enviarlo después)
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(event) => {
                          const file = event.target.files?.[0] ?? null;
                          if (
                            file &&
                            !["image/jpeg", "image/png", "image/webp"].includes(
                              file.type
                            )
                          ) {
                            setReceiptFile(null);
                            setMessage("El comprobante debe ser JPG, PNG o WebP.");
                            event.target.value = "";
                            return;
                          }
                          if (file && file.size > 5 * 1024 * 1024) {
                            setReceiptFile(null);
                            setMessage("La foto del comprobante no debe superar 5 MB.");
                            event.target.value = "";
                            return;
                          }
                          setMessage("");
                          setReceiptFile(file);
                        }}
                      />
                      <small>JPG, PNG o WebP. Tamaño máximo: 5 MB.</small>
                      {receiptFile && (
                        <small className="receipt-file-name">
                          Archivo seleccionado: {receiptFile.name}
                        </small>
                      )}
                    </label>
                    <button className="account-submit" disabled={saving}>
                      {saving
                        ? "Guardando pedido..."
                        : checkoutChannel === "whatsapp"
                          ? "Confirmar y continuar por WhatsApp"
                          : "Confirmar pedido"}
                    </button>
                  </form>
                )}
              </section>
              </>
            ) : null}

            {accountSection === "informacion-personal" && (
              <section className="account-card account-settings-card">
              <p className="eyebrow">TU PERFIL</p>
              <h2>Información personal</h2>
              <p className="account-description">{userEmail}</p>
              <form className="account-form" onSubmit={saveAccountDetails}>
                <label>
                  Nombre
                  <input
                    value={firstName}
                    onChange={(event) => setFirstName(event.target.value)}
                    autoComplete="given-name"
                    required
                  />
                </label>
                <label>
                  Apellido
                  <input
                    value={lastName}
                    onChange={(event) => setLastName(event.target.value)}
                    autoComplete="family-name"
                    required
                  />
                </label>
                <label>
                  Cédula
                  <input
                    value={cedula}
                    onChange={(event) => setCedula(event.target.value)}
                    inputMode="numeric"
                    minLength={10}
                    maxLength={10}
                    pattern="[0-9]{10}"
                    title="Ingresa los 10 dígitos de tu cédula."
                    required
                  />
                </label>
                <label>
                  Número de teléfono
                  <input
                    type="tel"
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    autoComplete="tel"
                    minLength={7}
                    pattern="[0-9+\(\) \-]{7,20}"
                    required
                  />
                </label>
                <button className="account-submit" disabled={saving}>
                  {saving ? "Guardando..." : "Guardar información"}
                </button>
              </form>
              </section>
            )}

            {accountSection === "direcciones-envio" && (
              <section className="account-card account-settings-card">
                <p className="eyebrow">ENTREGA</p>
                <h2>Direcciones de envío</h2>
                <form className="account-form" onSubmit={saveAccountDetails}>
                  <label>
                    Ciudad
                    <input
                      value={city}
                      onChange={(event) => setCity(event.target.value)}
                      autoComplete="address-level2"
                      required
                    />
                  </label>
                  <label>
                    Dirección
                    <textarea
                      value={address}
                      onChange={(event) => setAddress(event.target.value)}
                      autoComplete="street-address"
                      rows={3}
                      required
                    />
                  </label>
                  <button className="account-submit" disabled={saving}>
                    {saving ? "Guardando..." : "Guardar dirección"}
                  </button>
                </form>
              </section>
            )}

            {accountSection === "tarjetas-guardadas" && (
              <section className="account-card account-settings-card">
              <h2>Tarjetas guardadas</h2>
              <p className="account-description">
                Por seguridad, Jova Store no almacena datos de tarjetas. El
                método de pago disponible es transferencia.
              </p>
              </section>
            )}

            {accountSection === "cambiar-contrasena" && (
              <section className="account-card account-settings-card">
              <p className="eyebrow">
                SEGURIDAD DE LA CUENTA
              </p>
              <h2>Cambiar contraseña</h2>
              <p className="account-description">
                Te enviaremos un enlace seguro a {userEmail}.
              </p>
              <button
                className="account-submit"
                type="button"
                onClick={sendPasswordChangeLink}
                disabled={saving}
              >
                {saving ? "Enviando..." : "Enviar enlace para cambiar contraseña"}
              </button>
              </section>
            )}

            {accountSection === "seguridad-cuenta" && (
              <section className="account-card account-settings-card">
                <p className="eyebrow">PROTECCIÓN</p>
                <h2>Seguridad de la cuenta</h2>
                <p className="account-description">
                  Tu acceso está protegido por tu contraseña y la verificación
                  segura de Jova Store. Si no reconoces actividad en tu cuenta,
                  cambia tu contraseña.
                </p>
                <button
                  className="account-submit"
                  type="button"
                  onClick={sendPasswordChangeLink}
                  disabled={saving}
                >
                  {saving
                    ? "Enviando..."
                    : "Enviar enlace para cambiar contraseña"}
                </button>
              </section>
            )}

            {accountSection === "preferencias-comunicacion" && (
              <section
                className="account-card account-settings-card"
              >
                <h2>Preferencias de comunicación</h2>
                <p className="account-description">
                  Esta opción estará disponible próximamente.
                </p>
              </section>
            )}
            {accountSection === "tarjetas-regalo" && (
              <section
                className="account-card account-settings-card"
              >
                <h2>Tarjetas de regalo</h2>
                <p className="account-description">
                  Las tarjetas de regalo aún no están disponibles en la tienda.
                </p>
              </section>
            )}

            {message && <p className="account-message account-notice">{message}</p>}

            {accountSection === "ordenes" && (
              <section className="account-orders">
              <h2>Historial de pedidos</h2>
              {orders.length === 0 ? (
                <p className="account-description">Todavía no tienes pedidos.</p>
              ) : (
                orders.map((order) => {
                  const orderItems = order.order_items ?? [];
                  const itemCount = orderItems.reduce(
                    (count, item) => count + item.quantity,
                    0
                  );
                  return (
                    <article className="customer-order" key={order.id}>
                      <div className="customer-order-top">
                        <strong>
                          Pedido realizado el{" "}
                          {new Date(order.created_at).toLocaleDateString(
                            "es-EC",
                            { day: "numeric", month: "short", year: "numeric" }
                          )}
                        </strong>
                        <strong className="customer-order-number">
                          {formatOrderNumber(order.order_sequence)}
                        </strong>
                      </div>
                      <div className={`customer-order-status ${order.status}`}>
                        <span
                          aria-hidden="true"
                          className="customer-order-status-icon"
                        >
                          {order.status === "aprobado"
                            ? "✓"
                            : order.status === "rechazado"
                              ? "×"
                              : "…"}
                        </span>
                        <strong>
                          {ORDER_STATUS_LABELS[order.status] ?? order.status} ·{" "}
                          {itemCount} {itemCount === 1 ? "artículo" : "artículos"}
                        </strong>
                      </div>
                      {order.status === "aprobado" && (
                        <div className="customer-order-shipping">
                          <strong>
                            Envío:{" "}
                            {SHIPPING_STATUS_LABELS[order.shipping_status ?? ""] ??
                              order.shipping_status ??
                              "Pedido recibido"}
                          </strong>
                          {order.tracking_url ? (
                            <a
                              href={order.tracking_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Abrir seguimiento del pedido ${formatOrderNumber(order.order_sequence)}`}
                            >
                              Abrir enlace de rastreo
                            </a>
                          ) : (
                            <span>
                              El enlace de rastreo estará disponible cuando se
                              despache el pedido.
                            </span>
                          )}
                        </div>
                      )}
                      <div className="customer-order-products">
                        {orderItems.map((item, index) =>
                          item.image_url ? (
                            <img
                              key={`${order.id}-${index}`}
                              src={item.image_url}
                              alt={item.product_name}
                              loading="lazy"
                            />
                          ) : (
                            <div
                              className="customer-order-product-placeholder"
                              key={`${order.id}-${index}`}
                              aria-label={item.product_name}
                            >
                              {item.product_name.slice(0, 1)}
                            </div>
                          )
                        )}
                      </div>
                      <details className="customer-order-details">
                        <summary>Detalles del pedido</summary>
                        <p>
                          Canal:{" "}
                          {order.source === "whatsapp" ? "WhatsApp" : "Tienda"}
                        </p>
                        <p>Método de pago: {order.payment_method}</p>
                        <ul>
                          {orderItems.map((item, index) => (
                            <li key={`${order.id}-detail-${index}`}>
                              {item.product_name} × {item.quantity} — $
                              {Number(item.subtotal).toFixed(2)}
                            </li>
                          ))}
                        </ul>
                        <p>
                          Subtotal: $
                          {orderItems
                            .reduce(
                              (sum, item) => sum + Number(item.subtotal),
                              0
                            )
                            .toFixed(2)}
                        </p>
                        <p>
                          Envío Servientrega:{" "}
                          {formatShippingCost(Number(order.shipping_cost))}
                        </p>
                        <strong>Total: ${Number(order.total).toFixed(2)}</strong>
                        {order.receipt_url && (
                          <p>
                            <a
                              href={order.receipt_url}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Ver comprobante adjunto
                            </a>
                          </p>
                        )}
                      </details>
                    </article>
                  );
                })
              )}
              </section>
            )}
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
