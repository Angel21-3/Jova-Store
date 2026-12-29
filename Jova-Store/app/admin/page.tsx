"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { AnnouncementsAdmin } from "../../components/announcements-admin";
import { RejectOrder } from "../../components/reject-order";
import {
  hasDeliveryDetails,
  OrderCustomerForm,
} from "../../components/order-customer-form";
import { BannersAdmin } from "../../components/banners-admin";
import { SubscribersAdmin } from "../../components/subscribers-admin";
import { QuotesAdmin } from "../../components/quotes-admin";
import { RequestSalesAdmin } from "../../components/request-sales-admin";
import { PromotionsAdmin } from "../../components/promotions-admin";
import { PaymentAccountsAdmin } from "../../components/payment-accounts-admin";
import { createClient } from "../../utils/supabase/client";
import { removePhoto } from "../../utils/banners";
import { getProductCategories, isInCategory } from "../../utils/categories";
import { getErrorMessage, NO_PERMISSION } from "../../utils/error-message";
import { getAuthRedirectUrl } from "../../utils/auth-redirect";
import { formatOrderNumber } from "../../utils/order-number";
import { formatShippingCost } from "../../utils/shipping";
import { getProductImages } from "../../utils/product-images";
import { normalizeText } from "../../utils/text";
import { usePagination } from "../../utils/pagination";
import { Pagination } from "../../components/pagination";
import {
  getProductAvailability,
  getProductStock,
} from "../../utils/inventory";

type Product = {
  id: string;
  name: string;
  price: number | string;
  category: string;
  extra_categories?: string[] | null;
  status: string;
  image_url: string;
  image_urls?: string[] | null;
  visible: boolean;
  stock_quantity?: number;
};

type Category = {
  id: string;
  name: string;
  image_url?: string | null;
};

const ADMIN_SECTIONS = {
  pedidos: {
    label: "Pedidos",
    description: "Consulta las compras y actualiza el seguimiento de cada envío.",
  },
  pagos: {
    label: "Verificar pagos",
    description: "Revisa los comprobantes y aprueba o rechaza cada pago.",
  },
  ventas: {
    label: "Ventas",
    description:
      "Anota lo que vendes bajo pedido o del catálogo, márcalo cuando lo pidas y mira cuánto suma.",
  },
  proformas: {
    label: "Proformas",
    description:
      "Cotiza productos bajo pedido, anota los abonos y descarga la proforma en imagen.",
  },
  productos: {
    label: "Productos",
    description: "Edita, oculta o elimina los productos de la tienda.",
  },
  agregar: {
    label: "Agregar producto",
    description: "Completa los datos y publica el producto en la tienda.",
  },
  categorias: {
    label: "Categorías",
    description: "Organiza el catálogo por franquicia o tipo de producto.",
  },
  descuentos: {
    label: "Descuentos",
    description: "Baja el precio de una categoría, de algunos productos o de toda la tienda.",
  },
  avisos: {
    label: "Barra de avisos",
    description:
      "Lo que dice la barra de arriba de la tienda: envíos, ofertas y novedades.",
  },
  carrusel: {
    label: "Carrusel",
    description: "Fotos de preventas y novedades que salen arriba en el inicio.",
  },
  suscriptores: {
    label: "Suscriptores",
    description: "Correos de clientes que aceptaron recibir ofertas y preventas.",
  },
  cuentas: {
    label: "Cuentas bancarias",
    description: "Datos que ven tus clientes para pagar por transferencia.",
  },
} as const;

type AdminSection = keyof typeof ADMIN_SECTIONS;

function getSectionFromUrl(): AdminSection {
  const section = window.location.hash.slice(1);
  return Object.hasOwn(ADMIN_SECTIONS, section)
    ? (section as AdminSection)
    : "pedidos";
}

// Products of a deleted category are moved here.
const FALLBACK_CATEGORY = "Otros";

const PRODUCTS_PER_PAGE = 12;

type ProductFilter = "all" | "visible" | "hidden" | "sold-out";

const SHIPPING_STATUSES = [
  { value: "pedido_recibido", label: "Pedido recibido" },
  { value: "recogido", label: "Recogido" },
  { value: "en_transito", label: "En tránsito" },
  { value: "entregado", label: "Entregado" },
] as const;

type ShippingStatus = (typeof SHIPPING_STATUSES)[number]["value"];

type Order = {
  id: string;
  order_sequence: number | string;
  total: number;
  shipping_cost: number;
  status: string;
  shipping_status: ShippingStatus;
  tracking_number: string | null;
  tracking_url: string | null;
  shipping_updated_at: string | null;
  source: string;
  payment_method: string;
  first_name: string | null;
  last_name: string | null;
  cedula: string | null;
  phone: string | null;
  city: string | null;
  address: string | null;
  created_at: string;
  receipt_path: string | null;
  rejection_reason: string | null;
  receipt_url?: string;
  order_items: {
    product_name: string;
    quantity: number;
    subtotal: number;
  }[];
};

export default function AdminPage() {
  const [supabase] = useState(() => createClient());
  const knownOrderIds = useRef<Set<string> | null>(null);

  const [authenticated, setAuthenticated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reviewingOrderId, setReviewingOrderId] = useState<string | null>(null);
  const [shippingOrderId, setShippingOrderId] = useState<string | null>(null);
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | "unsupported"
  >("default");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [section, setSection] = useState<AdminSection>("pedidos");
  const [productSearch, setProductSearch] = useState("");
  const [productFilter, setProductFilter] = useState<ProductFilter>("all");
  const [orderReviewMessage, setOrderReviewMessage] = useState<{
    orderId: string;
    text: string;
  } | null>(null);
  const [shippingUpdateMessage, setShippingUpdateMessage] = useState<{
    orderId: string;
    text: string;
  } | null>(null);

  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  // The first one is the main category.
  const [productCategories, setProductCategories] = useState([
    FALLBACK_CATEGORY,
  ]);
  const [status, setStatus] = useState("En stock");
  const [stockQuantity, setStockQuantity] = useState("1");
  const [images, setImages] = useState<File[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [currentImages, setCurrentImages] = useState<string[]>([]);

  const [newCategory, setNewCategory] = useState("");
  const [message, setMessage] = useState("");
  const pendingOrders = orders.filter((order) => order.status === "pendiente");
  const visibleOrders = section === "pagos" ? pendingOrders : orders;
  const ordersToDeliver = orders.filter(
    (order) =>
      order.status === "aprobado" && order.shipping_status !== "entregado"
  );
  const visibleProductCount = products.filter(
    (product) => product.visible
  ).length;
  const soldOutCount = products.filter(
    (product) => getProductAvailability(product) === "Agotado"
  ).length;
  const productQuery = normalizeText(productSearch);
  const filteredProducts = products.filter(
    (product) =>
      normalizeText(
        [product.name, ...getProductCategories(product)].join(" ")
      ).includes(productQuery) &&
      (productFilter === "all" ||
        (productFilter === "visible" && product.visible) ||
        (productFilter === "hidden" && !product.visible) ||
        (productFilter === "sold-out" &&
          getProductAvailability(product) === "Agotado"))
  );
  const productPages = usePagination(
    filteredProducts,
    PRODUCTS_PER_PAGE,
    `${productQuery}|${productFilter}`
  );

  useEffect(() => {
    const syncSection = () => setSection(getSectionFromUrl());

    // The URL hash keeps the open section after a reload.
    syncSection();
    window.addEventListener("popstate", syncSection);
    return () => window.removeEventListener("popstate", syncSection);
  }, []);

  function openSection(nextSection: AdminSection) {
    if (nextSection !== section) {
      window.history.pushState(null, "", `#${nextSection}`);
      setSection(nextSection);
    }
    setMessage("");
    window.scrollTo(0, 0);
  }

  const loadOrders = useCallback(async () => {
    const { data, error } = await supabase
      .from("orders")
      .select(
        "id,order_sequence,total,shipping_cost,status,shipping_status,tracking_number,tracking_url,shipping_updated_at,source,payment_method,first_name,last_name,cedula,phone,city,address,created_at,receipt_path,rejection_reason,order_items(product_name,quantity,subtotal)"
      )
      .order("created_at", { ascending: false });

    if (error) {
      setMessage(`No se pudieron cargar los pedidos. ${getErrorMessage(error)}`);
      return;
    }

    const loadedOrders = data ?? [];
    const previousIds = knownOrderIds.current;
    if (
      previousIds &&
      typeof window !== "undefined" &&
      "Notification" in window &&
      Notification.permission === "granted"
    ) {
      for (const order of loadedOrders) {
        if (order.status !== "pendiente" || previousIds.has(order.id)) continue;
        const notification = new Notification(
          `Nuevo pedido ${formatOrderNumber(order.order_sequence)}`,
          {
            body: `Total: $${Number(order.total).toFixed(2)}. Revisa el comprobante en Administración.`,
            tag: order.id,
          }
        );
        notification.onclick = () => {
          window.focus();
          notification.close();
        };
      }
    }
    knownOrderIds.current = new Set(loadedOrders.map((order) => order.id));

    const ordersWithReceipts = await Promise.all(
      loadedOrders.map(async (order) => {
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

  const loadData = useCallback(async () => {
    const [productsResult, categoriesResult] = await Promise.all([
      supabase
        .from("products")
        .select("*")
        .order("created_at", { ascending: false }),

      supabase
        .from("categories")
        .select("*")
        .order("name", { ascending: true }),
    ]);

    if (productsResult.data) {
      setProducts(productsResult.data);
    }

    if (categoriesResult.data) {
      setCategories(categoriesResult.data);
    }

    await loadOrders();
  }, [loadOrders, supabase]);

  const checkUser = useCallback(async () => {
    const { data, error } = await supabase.auth.getUser();

    setNotificationPermission(
      "Notification" in window ? Notification.permission : "unsupported"
    );

    if (error && error.name !== "AuthSessionMissingError") {
      setMessage(`No se pudo verificar la sesión. ${getErrorMessage(error)}`);
    } else if (data.user?.app_metadata.role === "admin") {
      setEmail(data.user.email ?? "");
      setAuthenticated(true);
      await loadData();
    } else if (data.user) {
      setMessage("Esta cuenta no tiene permisos de administrador.");
    }

    setLoading(false);
  }, [loadData, supabase]);

  useEffect(() => {
    // Load the existing Supabase session when the admin screen mounts.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void checkUser();
  }, [checkUser]);

  useEffect(() => {
    if (!authenticated) return;
    const timer = window.setInterval(() => {
      void loadOrders();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [authenticated, loadOrders]);

  async function enableBrowserNotifications() {
    if (!("Notification" in window)) {
      setNotificationPermission("unsupported");
      setMessage("Este navegador no admite notificaciones.");
      return;
    }

    const permission = await Notification.requestPermission();
    setNotificationPermission(permission);
    if (permission === "granted") {
      setMessage("Avisos activados. Te notificaremos cuando llegue un pedido.");
      new Notification("Avisos de Jova Store activados", {
        body: "Recibirás un aviso mientras Administración esté abierta.",
      });
    } else {
      setMessage(
        "No se activaron los avisos. Permite las notificaciones de este sitio en la configuración del navegador."
      );
    }
  }

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("Ingresando...");

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      setMessage(getErrorMessage(error));
      return;
    }

    if (data.user.app_metadata.role !== "admin") {
      await supabase.auth.signOut();
      setMessage("Esta cuenta no tiene permisos de administrador.");
      return;
    }

    setAuthenticated(true);
    setMessage("");
    await loadData();
  }

  async function sendPasswordResetLink() {
    const resetEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(resetEmail)) {
      setMessage(
        "Escribe el correo completo del administrador, por ejemplo nombre@dominio.com."
      );
      return;
    }

    setSaving(true);
    setMessage("");
    const { error } = await supabase.auth.resetPasswordForEmail(resetEmail, {
      redirectTo: getAuthRedirectUrl(
        "/cuenta?actualizar=1&volver=admin"
      ),
    });

    if (error) {
      setMessage(`No se pudo enviar el enlace. ${getErrorMessage(error)}`);
    } else {
      setMessage(
        "Si el correo está registrado, recibirás un enlace para cambiar la contraseña. Revisa también el correo no deseado."
      );
    }
    setSaving(false);
  }

  /** Approves the order, or rejects it when there is a reason. */
  async function reviewOrder(orderId: string, rejectionReason?: string) {
    const decision = rejectionReason ? "rechazado" : "aprobado";
    setReviewingOrderId(orderId);
    setOrderReviewMessage(null);
    setMessage("");
    try {
      const {
        data: { session },
        error: refreshError,
      } = await supabase.auth.refreshSession();

      if (refreshError) throw refreshError;
      if (!session || session.user.app_metadata.role !== "admin") {
        throw new Error(
          "La sesión no tiene permisos de administrador. Cierra sesión y vuelve a ingresar."
        );
      }

      const { error } = rejectionReason
        ? await supabase.rpc("reject_order", {
            p_order_id: orderId,
            p_reason: rejectionReason,
          })
        : await supabase.rpc("review_order", {
            p_order_id: orderId,
            p_decision: decision,
          });

      if (error) {
        setOrderReviewMessage({
          orderId,
          text: `No se pudo actualizar el pedido. ${getErrorMessage(error)}`,
        });
        return;
      }

      const { data: updatedOrder, error: verifyError } = await supabase
        .from("orders")
        .select("status")
        .eq("id", orderId)
        .single();

      if (verifyError) throw verifyError;
      if (updatedOrder.status !== decision) {
        throw new Error(
          `El pedido sigue con estado "${updatedOrder.status}" en la base de datos.`
        );
      }

      const decisionMessage =
        decision === "aprobado"
          ? "Pedido aprobado. Avisamos al cliente por correo."
          : "Pedido rechazado y unidades devueltas al inventario. Avisamos al cliente por correo.";
      setOrderReviewMessage({
        orderId,
        text: decisionMessage,
      });
      await loadData();
    } catch (error) {
      setOrderReviewMessage({
        orderId,
        text: `No se pudo actualizar el pedido. ${getErrorMessage(error)}`,
      });
    } finally {
      setReviewingOrderId(null);
    }
  }

  async function updateOrderShipping(
    order: Order,
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    setShippingUpdateMessage(null);

    const formData = new FormData(event.currentTarget);
    const selectedStatus = SHIPPING_STATUSES.find(
      (option) => option.value === formData.get("shipping_status")
    );
    if (!selectedStatus) {
      setShippingUpdateMessage({
        orderId: order.id,
        text: "Selecciona un estado de envío válido.",
      });
      return;
    }

    const getFormValue = (name: string) => {
      const value = formData.get(name);
      return typeof value === "string" ? value.trim() : "";
    };
    const trackingNumber = getFormValue("tracking_number");
    let trackingUrl = getFormValue("tracking_url");

    if (selectedStatus.value !== "pedido_recibido" && !trackingUrl) {
      setShippingUpdateMessage({
        orderId: order.id,
        text: "Ingresa el enlace HTTPS de rastreo para ese estado.",
      });
      return;
    }

    if (trackingNumber.length > 100 || trackingUrl.length > 2048) {
      setShippingUpdateMessage({
        orderId: order.id,
        text: "El número de guía o el enlace es demasiado largo.",
      });
      return;
    }

    if (trackingUrl) {
      try {
        const parsedUrl = new URL(trackingUrl);
        if (parsedUrl.protocol !== "https:" || !parsedUrl.hostname) {
          throw new Error("URL no válida");
        }
        trackingUrl = parsedUrl.href;
      } catch {
        setShippingUpdateMessage({
          orderId: order.id,
          text: "Ingresa un enlace de rastreo HTTPS válido.",
        });
        return;
      }
    }

    if (
      order.shipping_status === selectedStatus.value &&
      (order.tracking_number ?? "") === trackingNumber &&
      (order.tracking_url ?? "") === trackingUrl
    ) {
      setShippingUpdateMessage({
        orderId: order.id,
        text: "No hay cambios para guardar.",
      });
      return;
    }

    setShippingOrderId(order.id);
    try {
      const {
        data: { session },
        error: refreshError,
      } = await supabase.auth.refreshSession();

      if (refreshError) throw refreshError;
      if (!session || session.user.app_metadata.role !== "admin") {
        throw new Error(
          "La sesión no tiene permisos de administrador. Cierra sesión y vuelve a ingresar."
        );
      }

      const { error } = await supabase.rpc("update_order_shipping", {
        p_order_id: order.id,
        p_shipping_status: selectedStatus.value,
        p_tracking_number: trackingNumber || null,
        p_tracking_url: trackingUrl || null,
      });
      if (error) throw error;

      const { data: updatedOrder, error: verifyError } = await supabase
        .from("orders")
        .select("shipping_status,tracking_number,tracking_url")
        .eq("id", order.id)
        .single();

      if (verifyError) throw verifyError;
      const expectedTrackingNumber =
        trackingNumber || order.tracking_number || "";
      if (
        updatedOrder.shipping_status !== selectedStatus.value ||
        (updatedOrder.tracking_number ?? "") !== expectedTrackingNumber ||
        (updatedOrder.tracking_url ?? "") !== trackingUrl
      ) {
        throw new Error("No se pudieron verificar los datos del seguimiento.");
      }

      setShippingUpdateMessage({
        orderId: order.id,
        text: "Seguimiento guardado.",
      });
      await loadOrders();
    } catch (error) {
      setShippingUpdateMessage({
        orderId: order.id,
        text: `No se pudo actualizar el seguimiento. ${getErrorMessage(error)}`,
      });
    } finally {
      setShippingOrderId(null);
    }
  }

  async function logout() {
    await supabase.auth.signOut();
    setAuthenticated(false);
  }

  async function addCategory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const cleanName = newCategory.trim();

    if (!cleanName) {
      return;
    }

    const { error } = await supabase
      .from("categories")
      .insert({ name: cleanName });

    if (error) {
      setMessage("Esa categoría ya existe.");
      return;
    }

    // An unfinished new product takes the category that was just created.
    if (!editingId && productCategories.join() === FALLBACK_CATEGORY) {
      setProductCategories([cleanName]);
    }
    setNewCategory("");
    setMessage("Categoría creada correctamente.");
    await loadData();
  }

  /** Without a file, the category shows its newest product again. */
  async function saveCategoryPhoto(item: Category, file: File | null) {
    setSaving(true);
    setMessage(file ? "Subiendo foto..." : "Quitando foto...");

    let photoUrl: string | null = null;
    try {
      if (file) photoUrl = (await uploadImage(file, 600)).publicUrl;

      // Row-level security hides a blocked update, so check the returned rows.
      const { data, error } = await supabase
        .from("categories")
        .update({ image_url: photoUrl })
        .eq("id", item.id)
        .select("id");
      if (error) throw error;
      if (!data?.length) throw new Error(NO_PERMISSION);
    } catch (error) {
      console.error(error);
      if (photoUrl) await removePhoto(supabase, photoUrl);
      setMessage(
        `No se pudo guardar la foto. ${getErrorMessage(error)}`
      );
      setSaving(false);
      return;
    }

    if (item.image_url) await removePhoto(supabase, item.image_url);
    setMessage(
      file
        ? `Foto de ${item.name} guardada.`
        : `${item.name} vuelve a usar la foto de su último producto.`
    );
    await loadData();
    setSaving(false);
  }

  async function deleteCategory(item: Category) {
    const count = products.filter((product) =>
      isInCategory(product, item.name)
    ).length;
    const confirmed = window.confirm(
      count > 0
        ? `¿Eliminar ${item.name}? Sus ${count} productos conservan sus otras categorías. Los que solo tienen esta pasan a ${FALLBACK_CATEGORY}.`
        : `¿Eliminar la categoría ${item.name}?`
    );
    if (!confirmed) return;

    setMessage("");
    const { error } = await supabase.rpc("delete_category", {
      p_category_id: String(item.id),
    });
    if (error) {
      setMessage(`No se pudo eliminar la categoría. ${getErrorMessage(error)}`);
      return;
    }

    if (item.image_url) await removePhoto(supabase, item.image_url);
    setProductCategories((current) => {
      const remaining = current.filter((name) => name !== item.name);
      return remaining.length > 0 ? remaining : [FALLBACK_CATEGORY];
    });
    setMessage(`Categoría ${item.name} eliminada.`);
    await loadData();
  }

  async function compressImage(
    file: File,
    maximumSize: number
  ): Promise<Blob> {
    const bitmap = await createImageBitmap(file);

    const scale = Math.min(
      maximumSize / bitmap.width,
      maximumSize / bitmap.height,
      1
    );

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);

    const context = canvas.getContext("2d");

    if (!context) {
      throw new Error("No se pudo procesar la fotografía.");
    }

    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error("No se pudo convertir la fotografía."));
          }
        },
        "image/webp",
        0.82
      );
    });
  }

  async function uploadImage(file: File, maximumSize = 1200) {
    const compressedImage = await compressImage(file, maximumSize);

    const imageName = `${crypto.randomUUID()}.webp`;

    const { error } = await supabase.storage
      .from("product-images")
      .upload(imageName, compressedImage, {
        contentType: "image/webp",
      });

    if (error) {
      throw error;
    }

    const { data } = supabase.storage
      .from("product-images")
      .getPublicUrl(imageName);

    return {
      imageName,
      publicUrl: data.publicUrl,
    };
  }

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!editingId && images.length === 0) {
      setMessage("Debes seleccionar una fotografía.");
      return;
    }

    if (productCategories.length === 0) {
      setMessage("Marca al menos una categoría.");
      return;
    }
    const [category, ...extraCategories] = productCategories;

    setSaving(true);
    setMessage(
      editingId ? "Guardando cambios..." : "Publicando producto..."
    );

    const newImageNames: string[] = [];

    try {
      const uploadedImages: Awaited<ReturnType<typeof uploadImage>>[] = [];
      for (const image of images) {
        const uploadedImage = await uploadImage(image);
        newImageNames.push(uploadedImage.imageName);
        uploadedImages.push(uploadedImage);
      }
      const finalImageUrls = [
        ...(editingId ? currentImages : []),
        ...uploadedImages.map((image) => image.publicUrl),
      ];

      if (editingId) {
        const { error } = await supabase
          .from("products")
          .update({
            name,
            price: Number(price),
            category,
            extra_categories: extraCategories,
            status,
            image_url: finalImageUrls[0],
            image_urls: finalImageUrls,
            stock_quantity: Math.max(0, Number(stockQuantity)),
          })
          .eq("id", editingId);

        if (error) {
          throw error;
        }

        setMessage("Producto editado correctamente.");
      } else {
        const { error } = await supabase
          .from("products")
          .insert({
            name,
            price: Number(price),
            category,
            extra_categories: extraCategories,
            status,
            image_url: finalImageUrls[0],
            image_urls: finalImageUrls,
            visible: true,
            stock_quantity: Math.max(0, Number(stockQuantity)),
          });

        if (error) {
          throw error;
        }

        setMessage("Producto publicado correctamente.");
      }

      resetForm();
      window.history.replaceState(null, "", "#productos");
      setSection("productos");
      window.scrollTo(0, 0);
      await loadData();
    } catch (error) {
      console.error(error);
      if (newImageNames.length > 0) {
        const { error: cleanupError } = await supabase.storage
          .from("product-images")
          .remove(newImageNames);
        if (cleanupError) {
          console.error("No se pudieron limpiar las fotos cargadas:", cleanupError);
        }
      }

      setMessage(`No se pudo guardar. ${getErrorMessage(error)}`);
    } finally {
      setSaving(false);
    }
  }

  function editProduct(product: Product) {
    setEditingId(product.id);
    setName(product.name);
    setPrice(String(product.price));
    setProductCategories(getProductCategories(product));
    setStatus(product.status);
    setStockQuantity(String(getProductStock(product)));
    setCurrentImages(getProductImages(product));
    setImages([]);
    openSection("agregar");
  }

  function resetForm() {
    setEditingId(null);
    setName("");
    setPrice("");
    setProductCategories([FALLBACK_CATEGORY]);
    setStatus("En stock");
    setStockQuantity("1");
    setCurrentImages([]);
    setImages([]);

    const fileInput = document.getElementById("product-images") as
      | HTMLInputElement
      | null;

    if (fileInput) {
      fileInput.value = "";
    }
  }

  async function toggleVisibility(product: Product) {
    const newVisibility = !product.visible;

    const { error } = await supabase
      .from("products")
      .update({ visible: newVisibility })
      .eq("id", product.id);

    if (error) {
      setMessage("No se pudo cambiar la visibilidad.");
      return;
    }

    setMessage(
      newVisibility
        ? "El producto volvió a mostrarse."
        : "El producto fue ocultado de la tienda."
    );

    await loadData();
  }

  async function removeStorageImage(imageUrl: string) {
    const imagePath = imageUrl.split("/product-images/")[1];

    if (imagePath) {
      await supabase.storage
        .from("product-images")
        .remove([decodeURIComponent(imagePath)]);
    }
  }

  async function deleteProduct(product: Product) {
    const confirmed = window.confirm(
      `¿Seguro que quieres eliminar ${product.name}?`
    );

    if (!confirmed) {
      return;
    }

    const { error } = await supabase
      .from("products")
      .delete()
      .eq("id", product.id);

    if (error) {
      setMessage("No se pudo eliminar el producto.");
      return;
    }

    for (const imageUrl of new Set(getProductImages(product))) {
      await removeStorageImage(imageUrl);
    }

    setMessage("Producto eliminado definitivamente.");
    await loadData();
  }

  if (loading) {
    return <main style={styles.center}>Cargando...</main>;
  }

  if (!authenticated) {
    return (
      <main style={styles.center}>
        <form style={styles.loginCard} onSubmit={login}>
          <div style={styles.loginBrand}>
            <img
              src="/jova-logo.png"
              alt="Jova Store"
              style={styles.logo}
            />

            <strong style={styles.brandText}>
              JOVA <span style={styles.purple}>STORE</span>
            </strong>
          </div>

          <h1 style={styles.title}>Administración</h1>

          <p style={styles.description}>
            Ingresa con tu usuario de administrador.
          </p>

          <label style={styles.field}>
            Correo
            <input
              style={styles.input}
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>

          <label style={styles.field}>
            Contraseña
            <input
              style={styles.input}
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>

          <button style={styles.primaryButton} type="submit">
            Iniciar sesión
          </button>

          <button
            style={styles.cancelButton}
            type="button"
            onClick={() => void sendPasswordResetLink()}
            disabled={saving}
          >
            ¿Olvidaste la contraseña?
          </button>

          {message && <p style={styles.message}>{message}</p>}
        </form>
      </main>
    );
  }

  return (
    <main style={styles.admin}>
      <header style={styles.topbar}>
        {/* Full reload avoids relying on Vinext's Link client transition for this static destination. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" style={styles.loginBrand}>
          <img
            src="/jova-wordmark.webp"
            alt="Jova Store"
            width={498}
            height={300}
            style={styles.wordmark}
          />
        </a>

        <div style={styles.headerButtons}>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" style={styles.storeButton}>
            Ver tienda
          </a>

          <button
            style={styles.storeButton}
            onClick={() => void sendPasswordResetLink()}
            disabled={saving}
          >
            Cambiar contraseña
          </button>

          <button style={styles.logoutButton} onClick={logout}>
            Cerrar sesión
          </button>
        </div>
      </header>

      <div className="admin-shell">
        <nav className="admin-nav" aria-label="Secciones de administración">
          {(Object.keys(ADMIN_SECTIONS) as AdminSection[]).map((key) => (
            <button
              type="button"
              key={key}
              aria-current={section === key ? "page" : undefined}
              onClick={() => openSection(key)}
            >
              {key === "agregar" && editingId
                ? "Editar producto"
                : ADMIN_SECTIONS[key].label}
              {key === "pagos" && pendingOrders.length > 0 && (
                <span>{pendingOrders.length}</span>
              )}
            </button>
          ))}
        </nav>

        <div className="admin-panel">
          <header className="admin-panel-header">
            <h1>
              {section === "agregar" && editingId
                ? "Editar producto"
                : ADMIN_SECTIONS[section].label}
            </h1>
            <p>{ADMIN_SECTIONS[section].description}</p>
          </header>

          {message && (
            <p className="admin-message" role="status">
              {message}
            </p>
          )}

          {section === "pedidos" && (
            <div className="admin-summary">
              <button type="button" onClick={() => openSection("pagos")}>
                <strong>{pendingOrders.length}</strong>
                Pagos por verificar
              </button>
              <div>
                <strong>{ordersToDeliver.length}</strong>
                Envíos por entregar
              </div>
              <button
                type="button"
                onClick={() => {
                  setProductFilter("visible");
                  openSection("productos");
                }}
              >
                <strong>{visibleProductCount}</strong>
                Productos visibles
              </button>
              <button
                type="button"
                onClick={() => {
                  setProductFilter("sold-out");
                  openSection("productos");
                }}
              >
                <strong>{soldOutCount}</strong>
                Productos agotados
              </button>
            </div>
          )}

          {/* Stays mounted so an unfinished product survives switching sections. */}
          <div hidden={section !== "agregar"}>
          <form
            id="product-form"
            className="admin-product-form"
            style={styles.formCard}
            onSubmit={saveProduct}
          >
            {currentImages.length > 0 && (
              <div style={styles.imagePreviews}>
                {currentImages.map((imageUrl, index) => (
                  <img
                    key={imageUrl}
                    src={imageUrl}
                    alt={`Fotografía ${index + 1} actual`}
                    style={styles.previewImage}
                  />
                ))}
              </div>
            )}

            <label style={styles.field}>
              {editingId ? "Agregar fotografías (opcional)" : "Fotografías"}

              <input
                id="product-images"
                style={styles.input}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                onChange={(event) =>
                  setImages(Array.from(event.target.files ?? []))
                }
              />
              {images.length > 0 && (
                <small>
                  {images.length} fotografía{images.length === 1 ? "" : "s"}{" "}
                  seleccionada{images.length === 1 ? "" : "s"} para agregar.
                </small>
              )}
            </label>

            <label style={styles.field}>
              Nombre del producto
              <input
                style={styles.input}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Ejemplo: Satoru Gojo"
                required
              />
            </label>

            <label style={styles.field}>
              Precio
              <input
                style={styles.input}
                type="number"
                min="0"
                step="0.01"
                value={price}
                onChange={(event) => setPrice(event.target.value)}
                placeholder="25.00"
                required
              />
            </label>

            <fieldset className="admin-category-picker">
              <legend>Categorías</legend>
              <p>
                Marca todas las que quieras. La primera que marques es la
                principal: sale en la tarjeta del producto.
              </p>
              <div>
                {/* Includes categories that are only saved in the product. */}
                {[
                  ...new Set([
                    ...categories.map((item) => item.name),
                    ...productCategories,
                  ]),
                ].map((name) => (
                  <label key={name}>
                    <input
                      type="checkbox"
                      checked={productCategories.includes(name)}
                      onChange={(event) =>
                        setProductCategories((current) =>
                          event.target.checked
                            ? [...current, name]
                            : current.filter((item) => item !== name)
                        )
                      }
                    />
                    {name}
                    {productCategories[0] === name && <small>Principal</small>}
                  </label>
                ))}
              </div>
            </fieldset>

            <label style={styles.field}>
              Disponibilidad
              <select
                style={styles.input}
                value={status}
                onChange={(event) => setStatus(event.target.value)}
              >
                <option>En stock</option>
                <option>Bajo pedido</option>
              </select>
            </label>

            <label style={styles.field}>
              Unidades disponibles
              <input
                style={styles.input}
                type="number"
                min="0"
                step="1"
                value={stockQuantity}
                onChange={(event) =>
                  setStockQuantity(event.target.value)
                }
                required
              />
            </label>

            <button
              style={styles.primaryButton}
              type="submit"
              disabled={saving}
            >
              {saving
                ? "Guardando..."
                : editingId
                  ? "Guardar cambios"
                  : "Publicar producto"}
            </button>

            {editingId && (
              <button
                style={styles.cancelButton}
                type="button"
                onClick={() => {
                  resetForm();
                  openSection("productos");
                }}
              >
                Cancelar edición
              </button>
            )}

          </form>
          </div>

          {section === "categorias" && (
          <form style={styles.categoryCard} onSubmit={addCategory}>
            <h2 style={styles.subtitle}>Crear categoría</h2>

            <label style={styles.field}>
              Nombre
              <input
                style={styles.input}
                value={newCategory}
                onChange={(event) =>
                  setNewCategory(event.target.value)
                }
                placeholder="Ejemplo: Pokémon"
                required
              />
            </label>

            <button style={styles.categoryButton} type="submit">
              Agregar categoría
            </button>

            <p className="admin-category-help">
              Si no subes una foto, la tienda usa la del último producto de la
              categoría. Mejor una foto cuadrada de 600 × 600 px, con un solo
              personaje en el centro.
            </p>

            <ul className="admin-category-list">
              {categories.map((item) => {
                const categoryProducts = products.filter((product) =>
                  isInCategory(product, item.name)
                );
                const count = categoryProducts.length;
                const photo =
                  item.image_url ||
                  categoryProducts.find(
                    (product) => product.visible && product.image_url
                  )?.image_url;

                return (
                  <li key={item.id}>
                    <div className="category-photo" aria-hidden="true">
                      {photo ? <img src={photo} alt="" /> : item.name.charAt(0)}
                    </div>
                    <span>
                      <strong>{item.name}</strong>
                      <small>
                        {count} {count === 1 ? "producto" : "productos"}
                        {" · "}
                        {item.image_url ? "foto propia" : "foto automática"}
                      </small>
                    </span>
                    <label className="admin-category-upload">
                      {item.image_url ? "Cambiar foto" : "Subir foto"}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        aria-label={`Foto de ${item.name}`}
                        disabled={saving}
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          event.target.value = "";
                          if (file) void saveCategoryPhoto(item, file);
                        }}
                      />
                    </label>
                    {item.image_url && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void saveCategoryPhoto(item, null)}
                        aria-label={`Quitar la foto de ${item.name}`}
                      >
                        Quitar foto
                      </button>
                    )}
                    {item.name !== FALLBACK_CATEGORY && (
                      <button
                        type="button"
                        onClick={() => void deleteCategory(item)}
                        aria-label={`Eliminar categoría ${item.name}`}
                      >
                        Eliminar
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </form>
          )}

          {section === "descuentos" && (
            <PromotionsAdmin
              supabase={supabase}
              products={products}
              categories={categories}
              uploadImage={(file) => uploadImage(file, 1920)}
            />
          )}

          {section === "ventas" && (
            <RequestSalesAdmin
              supabase={supabase}
              products={products}
              onStockChange={loadData}
            />
          )}

          {section === "proformas" && (
            <QuotesAdmin supabase={supabase} products={products} />
          )}

          {section === "avisos" && (
            <AnnouncementsAdmin
              supabase={supabase}
              products={products}
              categories={categories}
            />
          )}

          {section === "carrusel" && (
            <BannersAdmin
              supabase={supabase}
              products={products}
              categories={categories}
              uploadImage={(file) => uploadImage(file, 1920)}
            />
          )}

          {section === "suscriptores" && (
            <SubscribersAdmin supabase={supabase} />
          )}

          {section === "cuentas" && (
            <PaymentAccountsAdmin supabase={supabase} />
          )}

        {section === "productos" && (
        <section style={styles.productsSection}>
          <div className="admin-product-tools">
            <input
              type="search"
              value={productSearch}
              onChange={(event) => setProductSearch(event.target.value)}
              placeholder="Buscar por nombre o categoría..."
              aria-label="Buscar en tus productos"
            />
            <select
              value={productFilter}
              onChange={(event) =>
                setProductFilter(event.target.value as ProductFilter)
              }
              aria-label="Filtrar productos"
            >
              <option value="all">Todos</option>
              <option value="visible">Visibles</option>
              <option value="hidden">Ocultos</option>
              <option value="sold-out">Agotados</option>
            </select>
            <button
              type="button"
              onClick={() => {
                resetForm();
                openSection("agregar");
              }}
            >
              Agregar producto
            </button>
          </div>
          <p className="admin-count" role="status">
            {filteredProducts.length} de {products.length} productos
          </p>

          <div style={styles.productGrid}>
            {productPages.pageItems.map((product) => (
              <article
                style={{
                  ...styles.productCard,
                  opacity: product.visible ? 1 : 0.58,
                }}
                key={product.id}
              >
                <div style={styles.imageContainer}>
                  <img
                    src={product.image_url}
                    alt={product.name}
                    loading="lazy"
                    decoding="async"
                    style={styles.productImage}
                  />

                  <span
                    style={{
                      ...styles.visibilityBadge,
                      background: product.visible
                        ? "#138a56"
                        : "#666",
                    }}
                  >
                    {product.visible ? "Visible" : "Oculto"}
                  </span>
                </div>

                <div style={styles.productInformation}>
                  <small style={styles.productCategory}>
                    {getProductCategories(product).join(" · ")}
                  </small>

                  <h3 style={styles.productName}>
                    {product.name}
                  </h3>

                  <strong style={styles.price}>
                    ${Number(product.price).toFixed(2)}
                  </strong>

                  <p>{getProductAvailability(product)}</p>
                  <p style={{ marginTop: "6px", fontWeight: 800 }}>
                    Unidades: {getProductStock(product)}
                  </p>

                  <div style={styles.actionGrid}>
                    <button
                      style={styles.editButton}
                      onClick={() => editProduct(product)}
                    >
                      Editar
                    </button>

                    <button
                      style={styles.hideButton}
                      onClick={() => toggleVisibility(product)}
                    >
                      {product.visible ? "Ocultar" : "Mostrar"}
                    </button>
                  </div>

                  <button
                    style={styles.deleteButton}
                    onClick={() => deleteProduct(product)}
                  >
                    Eliminar definitivamente
                  </button>
                </div>
              </article>
            ))}
          </div>

          <Pagination
            page={productPages.page}
            pageCount={productPages.pageCount}
            onChange={(page) => {
              productPages.setPage(page);
              document
                .querySelector(".admin-product-tools")
                ?.scrollIntoView();
            }}
          />

          {filteredProducts.length === 0 && (
            <p style={styles.empty}>
              {products.length === 0
                ? "Todavía no has publicado productos."
                : "Ningún producto coincide con tu búsqueda."}
            </p>
          )}
        </section>
        )}

        {(section === "pedidos" || section === "pagos") && (
        <section className="admin-orders-section">
          <div style={styles.notificationSettings}>
            <button
              style={styles.notificationButton}
              onClick={() => void enableBrowserNotifications()}
              disabled={
                notificationPermission === "unsupported" ||
                notificationPermission === "denied"
              }
            >
              {notificationPermission === "granted"
                ? "Avisos del navegador activados"
                : notificationPermission === "denied"
                  ? "Permite los avisos en tu navegador"
                  : notificationPermission === "unsupported"
                    ? "Este navegador no admite avisos"
                    : "Activar avisos gratuitos"}
            </button>
            <small>
              La página de Administración debe permanecer abierta para detectar
              nuevos pedidos.
            </small>
          </div>

          {visibleOrders.length === 0 ? (
            <p style={styles.empty}>
              {section === "pagos"
                ? "No hay pagos por verificar."
                : "Todavía no hay pedidos."}
            </p>
          ) : (
            <div className="admin-orders-list">
              {visibleOrders.map((order) => (
                <article className="admin-order-card" key={order.id}>
                  <header className="admin-order-header">
                    <div>
                      <p className="admin-order-eyebrow">PEDIDO</p>
                      <h3 className="admin-order-number">
                        {formatOrderNumber(order.order_sequence)}
                      </h3>
                      <p className="admin-order-meta">
                        <time dateTime={order.created_at}>
                          {new Date(order.created_at).toLocaleString("es-EC")}
                        </time>
                        <span aria-hidden="true">·</span>
                        {order.source === "whatsapp" ? "WhatsApp" : "Tienda"}
                      </p>
                    </div>
                    <span
                      className={`admin-order-status ${order.status}`}
                      role="status"
                    >
                      {order.status === "pendiente"
                        ? "Pendiente de verificar pago"
                        : order.status === "aprobado"
                          ? "Aprobado"
                          : order.status === "rechazado"
                            ? "Rechazado"
                            : order.status}
                    </span>
                  </header>

                  <div className="admin-order-body">
                    <section className="admin-order-customer">
                      <h4>Datos del cliente</h4>
                      <dl className="admin-order-details">
                        <div>
                          <dt>Nombre</dt>
                          <dd>
                            {[order.first_name, order.last_name]
                              .filter(Boolean)
                              .join(" ") || "No registrado"}
                          </dd>
                        </div>
                        <div>
                          <dt>Teléfono</dt>
                          <dd>{order.phone || "No registrado"}</dd>
                        </div>
                        <div>
                          <dt>Cédula</dt>
                          <dd>{order.cedula || "No registrada"}</dd>
                        </div>
                        <div className="admin-order-address">
                          <dt>Dirección de entrega</dt>
                          <dd>
                            {[order.city, order.address]
                              .filter(Boolean)
                              .join(" — ") || "No registrada"}
                          </dd>
                        </div>
                      </dl>
                    </section>

                    <section className="admin-order-products">
                      <h4>Productos</h4>
                      {order.order_items?.length ? (
                        <ul>
                          {order.order_items.map((item, index) => (
                            <li key={`${order.id}-${index}`}>
                              <span>
                                <strong>{item.product_name}</strong>
                                <small>
                                  {item.quantity}{" "}
                                  {item.quantity === 1 ? "unidad" : "unidades"}
                                </small>
                              </span>
                              <strong>${Number(item.subtotal).toFixed(2)}</strong>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="admin-order-empty">
                          No se registraron productos para este pedido.
                        </p>
                      )}
                    </section>
                  </div>

                  {order.source === "whatsapp" &&
                    (order.status === "pendiente" ||
                      order.status === "aprobado") && (
                      <OrderCustomerForm
                        supabase={supabase}
                        order={order}
                        onSaved={loadOrders}
                      />
                    )}

                  <div className="admin-order-footer">
                    <div className="admin-order-summary">
                      <div>
                        <span>Método de pago</span>
                        <strong>{order.payment_method || "No registrado"}</strong>
                      </div>
                      <div>
                        <span>Envío Servientrega</span>
                        <strong>
                          {formatShippingCost(Number(order.shipping_cost))}
                        </strong>
                      </div>
                      <div className="admin-order-total">
                        <span>Total del pedido</span>
                        <strong>${Number(order.total).toFixed(2)}</strong>
                      </div>
                    </div>

                    <div className="admin-order-review">
                      {order.status === "pendiente" && (
                        <h4 className="admin-order-review-title">
                          Verificación del pago
                        </h4>
                      )}
                      {order.status === "pendiente" && (
                        <p className="admin-order-warning">
                          Verifica el depósito en tu banco antes de aprobar. La
                          foto del comprobante no confirma el pago.
                        </p>
                      )}
                      <div className="admin-order-actions">
                        {order.receipt_url ? (
                          <a
                            className="admin-receipt-link"
                            href={order.receipt_url}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Ver foto del comprobante
                          </a>
                        ) : (
                          <span className="admin-receipt-missing">
                            {order.source === "whatsapp"
                              ? "El comprobante llega por WhatsApp"
                              : "No se adjuntó comprobante"}
                          </span>
                        )}
                        {order.status === "pendiente" && (
                          <>
                            <button
                              className="admin-approve-button"
                              disabled={reviewingOrderId !== null || saving}
                              onClick={() => {
                                if (
                                  window.confirm(
                                    hasDeliveryDetails(order)
                                      ? "Confirma que verificaste la transferencia en tu banco. ¿Aprobar este pedido?"
                                      : "Este pedido todavía no tiene los datos de envío. ¿Ya verificaste la transferencia y quieres aprobarlo así?"
                                  )
                                ) {
                                  void reviewOrder(order.id);
                                }
                              }}
                            >
                              {reviewingOrderId === order.id
                                ? "Guardando..."
                                : "Confirmar pago y aprobar"}
                            </button>
                            <RejectOrder
                              disabled={reviewingOrderId !== null || saving}
                              saving={reviewingOrderId === order.id}
                              onReject={(reason) =>
                                void reviewOrder(order.id, reason)
                              }
                            />
                          </>
                        )}
                      </div>
                      {order.rejection_reason && (
                        <p className="admin-reject-reason">
                          <strong>Motivo del rechazo:</strong>{" "}
                          {order.rejection_reason}
                        </p>
                      )}
                      {orderReviewMessage?.orderId === order.id && (
                        <p style={styles.message} role="status">
                          {orderReviewMessage.text}
                        </p>
                      )}
                    </div>
                  </div>
                  {order.status === "aprobado" && (
                    <form
                      className="admin-shipping-form"
                      onSubmit={(event) => {
                        void updateOrderShipping(order, event);
                      }}
                    >
                      <h4>Seguimiento del envío</h4>
                      <div className="admin-shipping-sections">
                        <section className="admin-shipping-section">
                          <h5>Estado del envío</h5>
                          <label>
                            Estado
                            <select
                              name="shipping_status"
                              defaultValue={order.shipping_status}
                              disabled={shippingOrderId !== null}
                            >
                              {SHIPPING_STATUSES.map((option) => (
                                <option key={option.value} value={option.value}>
                                  {option.label}
                                </option>
                              ))}
                            </select>
                          </label>
                        </section>

                        <section className="admin-shipping-section">
                          <h5>Datos de rastreo</h5>
                          <div className="admin-shipping-fields">
                            <label>
                              Número de guía (opcional)
                              <input
                                name="tracking_number"
                                type="text"
                                maxLength={100}
                                defaultValue={order.tracking_number ?? ""}
                                placeholder="Ej. 1234567890"
                                disabled={shippingOrderId !== null}
                              />
                            </label>
                            <label>
                              Enlace HTTPS de rastreo
                              <input
                                name="tracking_url"
                                type="url"
                                maxLength={2048}
                                defaultValue={order.tracking_url ?? ""}
                                placeholder="https://..."
                                disabled={shippingOrderId !== null}
                              />
                            </label>
                          </div>
                        </section>
                      </div>
                      <p className="admin-shipping-help">
                        Para marcarlo como recogido, en tránsito o entregado,
                        ingresa el enlace HTTPS de rastreo. El cliente podrá
                        abrirlo desde el historial de pedidos.
                      </p>
                      <button
                        className="admin-shipping-button"
                        type="submit"
                        disabled={
                          shippingOrderId !== null ||
                          reviewingOrderId !== null ||
                          saving
                        }
                      >
                        {shippingOrderId === order.id
                          ? "Guardando..."
                          : "Guardar seguimiento"}
                      </button>
                      {shippingUpdateMessage?.orderId === order.id && (
                        <p style={styles.message} role="status">
                          {shippingUpdateMessage.text}
                        </p>
                      )}
                    </form>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
        )}
        </div>
      </div>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  center: {
    minHeight: "100vh",
    display: "grid",
    placeItems: "center",
    padding: "20px",
    background: "var(--cream)",
  },
  admin: {
    minHeight: "100vh",
    background: "var(--cream)",
  },
  topbar: {
    minHeight: "76px",
    padding: "10px max(25px, calc((100vw - 1200px) / 2))",
    background: "white",
    borderBottom: "1px solid var(--line)",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "20px",
    flexWrap: "wrap",
  },
  loginBrand: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    textDecoration: "none",
    color: "var(--ink)",
  },
  logo: {
    width: "52px",
    height: "52px",
    borderRadius: "50%",
    objectFit: "cover",
  },
  wordmark: {
    width: "auto",
    height: "68px",
  },
  brandText: {
    fontSize: "22px",
    fontWeight: 900,
  },
  purple: {
    color: "var(--purple)",
  },
  headerButtons: {
    display: "flex",
    flexWrap: "wrap",
    gap: "10px",
  },
  storeButton: {
    padding: "12px 17px",
    border: "2px solid var(--ink)",
    borderRadius: "9px",
    background: "var(--lavender)",
    color: "var(--ink)",
    fontWeight: 800,
    textDecoration: "none",
  },
  logoutButton: {
    padding: "12px 17px",
    border: "2px solid var(--ink)",
    borderRadius: "9px",
    background: "var(--ink)",
    color: "white",
    fontWeight: 800,
    cursor: "pointer",
  },
  loginCard: {
    width: "100%",
    maxWidth: "430px",
    padding: "35px",
    background: "white",
    border: "2px solid var(--ink)",
    borderRadius: "18px",
    boxShadow: "8px 8px 0 var(--ink)",
  },
  formCard: {
    padding: "25px",
    background: "white",
    border: "2px solid var(--ink)",
    borderRadius: "16px",
    boxShadow: "7px 7px 0 var(--ink)",
  },
  categoryCard: {
    maxWidth: "720px",
    padding: "25px",
    background: "white",
    border: "1px solid var(--line)",
    borderRadius: "16px",
  },
  title: {
    margin: "0 0 10px",
    fontSize: "38px",
  },
  subtitle: {
    margin: "0 0 22px",
    fontSize: "25px",
  },
  description: {
    margin: "0 0 20px",
    color: "var(--muted)",
    lineHeight: 1.6,
  },
  field: {
    display: "grid",
    gap: "7px",
    marginBottom: "17px",
    fontWeight: 700,
  },
  input: {
    width: "100%",
    padding: "12px",
    border: "1px solid #bbb",
    borderRadius: "8px",
    fontSize: "15px",
    background: "white",
  },
  primaryButton: {
    width: "100%",
    padding: "14px",
    border: "2px solid var(--ink)",
    borderRadius: "9px",
    background: "var(--lavender)",
    color: "var(--ink)",
    fontSize: "16px",
    fontWeight: 800,
    cursor: "pointer",
  },
  cancelButton: {
    width: "100%",
    marginTop: "10px",
    padding: "12px",
    border: "1px solid #aaa",
    borderRadius: "9px",
    background: "white",
    fontWeight: 800,
    cursor: "pointer",
  },
  categoryButton: {
    width: "100%",
    padding: "12px",
    border: 0,
    borderRadius: "9px",
    background: "var(--purple)",
    color: "white",
    fontWeight: 800,
    cursor: "pointer",
  },
  previewImage: {
    width: "110px",
    height: "110px",
    objectFit: "contain",
    background: "#f3f1ed",
    borderRadius: "10px",
  },
  imagePreviews: {
    display: "flex",
    flexWrap: "wrap",
    gap: "8px",
  },
  message: {
    marginTop: "15px",
    color: "var(--purple)",
    fontWeight: 700,
    textAlign: "center",
  },
  productsSection: {
    minWidth: 0,
  },
  notificationSettings: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "10px",
    marginBottom: "16px",
  },
  notificationButton: {
    padding: "10px 14px",
    border: "1px solid var(--purple)",
    borderRadius: "8px",
    background: "white",
    color: "var(--purple)",
    fontWeight: 800,
    cursor: "pointer",
  },
  productGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))",
    gap: "18px",
  },
  productCard: {
    overflow: "hidden",
    background: "white",
    border: "1px solid var(--line)",
    borderRadius: "14px",
    transition: "opacity 0.2s",
  },
  imageContainer: {
    position: "relative",
  },
  productImage: {
    width: "100%",
    display: "block",
    height: "200px",
    padding: "8px",
    objectFit: "contain",
    background: "white",
    borderBottom: "1px solid var(--line)",
  },
  visibilityBadge: {
    position: "absolute",
    top: "12px",
    left: "12px",
    padding: "7px 10px",
    borderRadius: "7px",
    color: "white",
    fontSize: "12px",
    fontWeight: 800,
  },
  productInformation: {
    padding: "17px",
  },
  productCategory: {
    color: "var(--purple)",
    fontWeight: 800,
    textTransform: "uppercase",
  },
  productName: {
    minHeight: "44px",
    margin: "8px 0",
  },
  price: {
    fontSize: "22px",
  },
  actionGrid: {
    marginTop: "14px",
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: "8px",
  },
  editButton: {
    padding: "10px",
    border: "2px solid var(--ink)",
    borderRadius: "8px",
    background: "var(--lavender)",
    fontWeight: 800,
    cursor: "pointer",
  },
  hideButton: {
    padding: "10px",
    border: "2px solid var(--ink)",
    borderRadius: "8px",
    background: "white",
    fontWeight: 800,
    cursor: "pointer",
  },
  deleteButton: {
    width: "100%",
    marginTop: "9px",
    padding: "10px",
    border: 0,
    borderRadius: "8px",
    background: "var(--purple-dark)",
    color: "white",
    fontWeight: 800,
    cursor: "pointer",
  },
  empty: {
    padding: "40px",
    textAlign: "center",
    background: "white",
    borderRadius: "14px",
    color: "var(--muted)",
  },
};