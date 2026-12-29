"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { CheckoutSection } from "../../components/checkout-section";
import { SiteHeader } from "../../components/site-header";
import { DiscountCodeField } from "../../components/discount-code-field";
import { OrderTotals } from "../../components/order-totals";
import { OrderSuccess } from "../../components/order-success";
import {
  AccountSidebar,
  parseAccountSection,
  type AccountSection,
} from "../../components/account-sidebar";
import { CustomerOrders, type Order } from "../../components/customer-orders";
import { AuthCard, PasswordField } from "../../components/auth-card";
import { PasswordStrength } from "../../components/password-strength";
import { checkPassword } from "../../utils/password-strength";
import { notifyCartChange } from "../../utils/cart";
import { getErrorMessage, getRetrySeconds } from "../../utils/error-message";
import { readSubscribedEmail } from "../../utils/subscribed-email";
import { useDiscountCode } from "../../utils/discount-code";
import { applyPromotions, loadPromotions } from "../../utils/promotions";
import { PaymentInstructions } from "../../components/payment-instructions";
import { createClient } from "../../utils/supabase/client";
import { getAuthRedirectUrl } from "../../utils/auth-redirect";
import { formatOrderNumber } from "../../utils/order-number";
import { orderByWhatsApp } from "../../utils/whatsapp-order";
import {
  formatShippingCost,
  getEstimatedArrival,
  getServientregaShippingCost,
} from "../../utils/shipping";

type CartItem = {
  id: string;
  name: string;
  image_url?: string;
  price: number | string;
  original_price?: number;
  /** Price with the store's offers, without the customer's code. */
  offer_price?: number;
  status: string;
  stock_quantity?: number;
  quantity: number;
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
function getAccountSectionFromUrl(): AccountSection {
  if (typeof window === "undefined") return "ordenes";
  return parseAccountSection(
    new URLSearchParams(window.location.search).get("seccion")
  );
}

const WHATSAPP = "593990343496";
const RESEND_CONFIRMATION_COOLDOWN_SECONDS = 60;

export default function AccountPage() {
  const [supabase] = useState(() => createClient());
  const [subscribedEmail] = useState(readSubscribedEmail);
  const [email, setEmail] = useState(subscribedEmail);
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [cedula, setCedula] = useState("");
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [mode, setMode] = useState<
    "login" | "register" | "forgot" | "confirm"
  >(() => {
    if (typeof window === "undefined") return "login";
    const params = new URLSearchParams(window.location.search);
    return params.get("crear") === "1" ? "register" : "login";
  });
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
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user.id;
    if (!userId) return;

    const { data, error } = await supabase
      .from("orders")
      .select(
        "id,order_sequence,total,shipping_cost,status,shipping_status,tracking_url,source,payment_method,created_at,receipt_path,rejection_reason,order_items(product_name,image_url,quantity,unit_price,subtotal)"
      )
      // Administrators can read every order; here they only see their own.
      .eq("user_id", userId)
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
        supabase
          .from("products")
          .select("id,category,extra_categories,price")
          .eq("visible", true),
        loadPromotions(supabase),
      ]);
      if (cancelled) return;
      if (error) {
        console.error("No se pudieron actualizar los precios.", error);
        return;
      }

      // A discount may have started or ended since the cart was saved.
      const offers = applyPromotions(data ?? [], promotions);
      const currentProducts = applyPromotions(
        data ?? [],
        promotions,
        codePercent
      );
      setCart((current) =>
        current.map((item) => {
          const product = currentProducts.find(({ id }) => id === item.id);
          if (!product) return item;
          const offer = offers.find(({ id }) => id === item.id);
          return {
            ...item,
            price: product.price,
            original_price: product.original_price,
            offer_price: Number(offer?.price ?? product.price),
          };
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

  async function submitWhatsAppOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (cart.length === 0) return;

    setSaving(true);
    setMessage("");
    const error = await orderByWhatsApp(supabase, cart, discountCode);
    if (error) {
      setMessage(error);
      setSaving(false);
      return;
    }
    setCart([]);
  }

  async function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (cart.length === 0) return;
    if (!receiptFile) {
      setMessage("Adjunta la foto del comprobante para confirmar tu pedido.");
      return;
    }

    setSaving(true);
    setMessage("");

    const profileSaved = await saveProfile();
    if (!profileSaved) {
      setSaving(false);
      return;
    }

    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) {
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
      setMessage("El comprobante debe ser JPG, PNG o WebP.");
      setSaving(false);
      return;
    }

    const receiptPath = `${userData.user.id}/${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await supabase.storage
      .from("order-receipts")
      .upload(receiptPath, receiptFile, {
        contentType: receiptFile.type,
        upsert: false,
      });

    if (uploadError) {
      setMessage(`No se pudo subir el comprobante. ${getErrorMessage(uploadError)}`);
      setSaving(false);
      return;
    }

    const { data: orderId, error } = await supabase.rpc(
      "place_order_with_receipt",
      {
        p_items: cart.map((item) => ({
          product_id: item.id,
          quantity: item.quantity,
        })),
        p_channel: "web",
        p_receipt_path: receiptPath,
        p_discount_code: discountCode.discount?.code ?? null,
      }
    );

    if (error || !orderId) {
      const { error: cleanupError } = await supabase.storage
        .from("order-receipts")
        .remove([receiptPath]);
      if (cleanupError) {
        console.error("No se pudo borrar el comprobante sin uso.", cleanupError);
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

    setOrderConfirmation({
      orderNumber,
      orderId,
      items: cart,
      subtotal,
      shippingCost,
      total,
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
    setSaving(false);
  }

  const cartSubtotal = cart.reduce(
    (sum, item) => sum + Number(item.price) * item.quantity,
    0
  );
  const cartUnits = cart.reduce((total, item) => total + item.quantity, 0);
  const cartShippingCost = getServientregaShippingCost(cartSubtotal);
  const cartTotal = cartSubtotal + cartShippingCost;
  const cartRegularPrice = cart.reduce(
    (sum, item) =>
      sum + Number(item.original_price ?? item.price) * item.quantity,
    0
  );
  const cartOfferPrice = cart.reduce(
    (sum, item) => sum + (item.offer_price ?? Number(item.price)) * item.quantity,
    0
  );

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
          <AuthCard
            title="Cambia tu contraseña"
            description="Elige una contraseña nueva para tu cuenta."
            message={message}
          >
            <form className="account-form" onSubmit={updatePassword}>
              <PasswordField
                label="Nueva contraseña"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                autoComplete="new-password"
                aria-describedby="new-password-strength"
                required
              />
              <PasswordStrength
                id="new-password-strength"
                password={newPassword}
                personalData={personalData}
              />
              <PasswordField
                label="Repite la nueva contraseña"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                autoComplete="new-password"
                minLength={8}
                required
              />
              <button className="account-submit" disabled={saving}>
                {saving ? "Guardando..." : "Guardar nueva contraseña"}
              </button>
            </form>
          </AuthCard>
        ) : !userEmail && mode === "confirm" ? (
          <AuthCard
            title="Revisa tu correo"
            description={
              <>
                Falta un paso para activar tu cuenta. Enviamos un enlace a{" "}
                <strong>{pendingConfirmationEmail}</strong>.
              </>
            }
            message={message}
          >
            <ol className="account-steps">
              <li>Abre el correo de Jova Store. Si no lo ves, mira en spam.</li>
              <li>Toca el enlace para confirmar tu cuenta.</li>
              {pendingConfirmationEmail.toLowerCase() ===
                subscribedEmail.toLowerCase() && (
                <li>Al confirmarla, te llega tu código de 10% en otro correo.</li>
              )}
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
          </AuthCard>
        ) : !userEmail ? (
          <AuthCard
            title={
              mode === "login"
                ? "¡Hola de nuevo!"
                : mode === "register"
                  ? "Crea tu cuenta"
                  : "Recupera tu contraseña"
            }
            description={
              mode === "login"
                ? checkoutChannel === "whatsapp"
                  ? "Inicia sesión para crear tu pedido y enviarlo por WhatsApp."
                  : "Inicia sesión para ver tus pedidos."
                : mode === "register"
                  ? subscribedEmail
                    ? (
                        <>
                          ¡Ya casi! Crea tu cuenta con{" "}
                          <strong>{subscribedEmail}</strong> y confírmala. Después te
                          enviamos tu código de 10%.
                        </>
                      )
                    : "Es gratis y toma menos de un minuto."
                  : "Escribe tu correo y te enviaremos un enlace para crear una contraseña nueva."
            }
            message={message}
          >

            <form
              className="account-form"
              onSubmit={mode === "forgot" ? requestPasswordReset : authenticate}
            >
              {mode === "register" && (
                <div className="auth-names">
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
                </div>
              )}
              <label>
                Correo electrónico
                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  autoComplete="email"
                  placeholder="tucorreo@gmail.com"
                  required
                />
              </label>
              {mode !== "forgot" && (
                <PasswordField
                  key={mode}
                  label="Contraseña"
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
              )}
              {mode === "register" && (
                <PasswordStrength
                  id="password-strength"
                  password={password}
                  personalData={personalData}
                />
              )}
              {mode === "login" && (
                <button
                  className="auth-forgot"
                  type="button"
                  onClick={() => {
                    setMode("forgot");
                    setMessage("");
                  }}
                >
                  ¿Olvidaste tu contraseña?
                </button>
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

            <p className="auth-alternative">
              {mode === "login"
                ? "¿Aún no tienes cuenta?"
                : mode === "register"
                  ? "¿Ya tienes cuenta?"
                  : "¿Ya la recordaste?"}
              <button
                type="button"
                onClick={() => {
                  setMode(mode === "login" ? "register" : "login");
                  setMessage("");
                }}
              >
                {mode === "login" ? "Crear cuenta" : "Iniciar sesión"}
              </button>
            </p>
          </AuthCard>
        ) : (
          <div
            className={
              isCheckingOut ? "account-checkout-layout" : "account-dashboard-layout"
            }
          >
            {!isCheckingOut && (
              <AccountSidebar
                name={`${firstName} ${lastName}`.trim()}
                email={userEmail}
                current={accountSection}
                onNavigate={navigateAccountSection}
                onLogout={logout}
              />
            )}

            <div className="account-dashboard-main">
            {!isCheckingOut && (
              <div className="account-title-row">
                <h1>{firstName ? `Hola, ${firstName.split(" ")[0]}` : "Mi cuenta"}</h1>
                {accountSection === "ordenes" && orders.length > 0 && (
                  <p>Aquí puedes ver cómo va cada pedido.</p>
                )}
              </div>
            )}

            {accountSection === "ordenes" &&
              orderConfirmation &&
              !checkoutChannel && (
              <section className="account-card order-confirmation">
                <OrderSuccess key={orderConfirmation.orderId} />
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
                <p className="payment-empty">
                  Recibimos tu comprobante. Verificaremos el pago y verás aquí
                  cuando el pedido esté aprobado.
                </p>
              </section>
            )}

            {isCheckingOut ? (
              <>
              <ol className="checkout-steps" aria-label="Pasos de la compra">
                <li className="done">
                  {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
                  <a href="/#carrito">Carrito</a>
                </li>
                <li aria-current="step">
                  {checkoutChannel === "whatsapp" ? "Tu pedido" : "Datos y pago"}
                </li>
                <li>
                  {checkoutChannel === "whatsapp" ? "WhatsApp" : "Confirmación"}
                </li>
              </ol>
              <section className="account-card order-checkout">
                <p className="eyebrow">
                  {checkoutChannel === "whatsapp"
                    ? "PEDIDO POR WHATSAPP"
                    : "PEDIDO EN LA TIENDA"}
                </p>
                <h2>
                  {checkoutChannel === "whatsapp"
                    ? "Revisa tu pedido"
                    : "Confirma tus datos"}
                </h2>
                <p className="account-description">
                  {checkoutChannel === "whatsapp"
                    ? "Creamos tu pedido y abrimos el chat. Ahí nos envías tus datos de envío y el comprobante."
                    : "El pedido quedará pendiente hasta que Jova Store lo apruebe."}
                </p>
                {cart.length === 0 ? (
                  <p className="account-message">
                    Tu carrito está vacío. Vuelve a la tienda para agregar productos.
                  </p>
                ) : (
                  <form
                    className="account-form"
                    onSubmit={
                      checkoutChannel === "whatsapp"
                        ? submitWhatsAppOrder
                        : submitOrder
                    }
                  >
                    {checkoutChannel === "web" && (
                    <>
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
                    </>
                    )}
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
                              {item.original_price && (
                                <del>
                                  $
                                  {(item.original_price * item.quantity).toFixed(2)}
                                </del>
                              )}
                              ${(Number(item.price) * item.quantity).toFixed(2)}
                            </b>
                          </li>
                        ))}
                      </ul>
                      <DiscountCodeField {...discountCode} />
                      <OrderTotals
                        regularPrice={cartRegularPrice}
                        offerPrice={cartOfferPrice}
                        subtotal={cartSubtotal}
                        codePercent={codePercent}
                        shippingCost={cartShippingCost}
                      />
                    </CheckoutSection>
                    {checkoutChannel === "web" && (
                    <>
                    <PaymentInstructions supabase={supabase} total={cartTotal} />
                    <div className="checkout-arrival">
                      <strong>
                        Llegaría más o menos el {getEstimatedArrival()}
                      </strong>
                      <span>
                        {cartUnits === 1 ? "1 artículo" : `${cartUnits} artículos`}
                      </span>
                      <div>
                        {cart.map(
                          (item) =>
                            item.image_url && (
                              <img
                                key={item.id}
                                src={item.image_url}
                                alt={item.name}
                              />
                            )
                        )}
                      </div>
                      <small>
                        Es una fecha estimada, no asegurada. Puede variar según tu
                        ciudad y Servientrega.
                      </small>
                    </div>
                    <label className="receipt-upload">
                      Adjunta la foto de tu comprobante (obligatorio)
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        required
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
                    </>
                    )}
                    <button className="account-submit" disabled={saving}>
                      {saving
                        ? "Creando pedido..."
                        : checkoutChannel === "whatsapp"
                          ? "Crear pedido y abrir WhatsApp"
                          : "Confirmar pedido"}
                    </button>
                    <small className="terms-notice">
                      Al hacer tu pedido aceptas los{" "}
                      <a href="/terminos" target="_blank">
                        términos y condiciones
                      </a>
                      .
                    </small>
                  </form>
                )}
              </section>
              </>
            ) : null}

            {accountSection === "informacion-personal" && (
              <section className="account-card account-settings-card">
              <h2>Mis datos</h2>
              <p className="account-description">
                Los usamos para llenar tus próximos pedidos por ti.
              </p>
              <form className="account-form" onSubmit={saveAccountDetails}>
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
                </div>
                <button className="account-submit" disabled={saving}>
                  {saving ? "Guardando..." : "Guardar información"}
                </button>
              </form>
              </section>
            )}

            {accountSection === "direcciones-envio" && (
              <section className="account-card account-settings-card">
                <h2>Dirección de envío</h2>
                <p className="account-description">
                  Aquí enviaremos tus Funkos por Servientrega.
                </p>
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

            {accountSection === "cambiar-contrasena" && (
              <section className="account-card account-settings-card">
              <h2>Cambiar contraseña</h2>
              <p className="account-description">
                Enviaremos un enlace a <strong>{userEmail}</strong>. Ábrelo en este
                mismo navegador para elegir tu contraseña nueva.
              </p>
              <button
                className="account-submit"
                type="button"
                onClick={sendPasswordChangeLink}
                disabled={saving}
              >
                {saving ? "Enviando..." : "Enviarme el enlace"}
              </button>
              </section>
            )}

            {message && (
              <p className="account-message account-notice" role="status">
                {message}
              </p>
            )}

            {accountSection === "ordenes" && (
              <section className="account-orders" aria-label="Mis pedidos">
                <CustomerOrders orders={orders} whatsapp={WHATSAPP} />
              </section>
            )}
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
