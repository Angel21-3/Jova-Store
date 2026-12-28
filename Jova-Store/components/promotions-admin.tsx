"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import { removePhoto, type UploadPhoto } from "../utils/banners";
import {
  getSalePrice,
  isPromotionExpired,
  type Promotion,
  promotionIncludes,
} from "../utils/promotions";
import { normalizeText } from "../utils/text";
import { TargetSelect } from "./target-select";
import { getErrorMessage, NO_PERMISSION } from "../utils/error-message";

type PromotionsAdminProps = {
  supabase: SupabaseClient;
  products: {
    id: string;
    name: string;
    category: string;
    extra_categories?: string[] | null;
    price: number | string;
  }[];
  categories: { id: string; name: string }[];
  uploadImage: UploadPhoto;
};

const WHOLE_STORE = "tienda";
const CHOSEN_PRODUCTS = "productos";

function getScope(promotion: Promotion | null) {
  if (promotion?.category) return `categoria:${promotion.category}`;
  if (promotion?.product_ids) return CHOSEN_PRODUCTS;
  return promotion ? WHOLE_STORE : "";
}

export function PromotionsAdmin({
  supabase,
  products,
  categories,
  uploadImage,
}: PromotionsAdminProps) {
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [editing, setEditing] = useState<Promotion | null>(null);
  const [formVersion, setFormVersion] = useState(0);
  const [scope, setScope] = useState("");
  const [percent, setPercent] = useState("");
  const [chosenIds, setChosenIds] = useState<string[]>([]);
  const [productSearch, setProductSearch] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const loadAll = useCallback(async () => {
    const { data, error } = await supabase
      .from("promotions")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      console.error(error);
      setMessage(`No se pudieron cargar los descuentos. ${getErrorMessage(error)}`);
      return;
    }
    setPromotions((data ?? []) as Promotion[]);
  }, [supabase]);

  useEffect(() => {
    // Load the saved discounts when the section opens.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAll();
  }, [loadAll]);

  const scopeValues = {
    category: scope.startsWith("categoria:")
      ? scope.slice("categoria:".length)
      : null,
    product_ids: scope === CHOSEN_PRODUCTS ? chosenIds : null,
  };
  const reached = scope
    ? products.filter((product) => promotionIncludes(scopeValues, product))
    : [];
  const example = reached[0];
  const percentNumber = Number(percent);
  const validPercent =
    Number.isInteger(percentNumber) &&
    percentNumber >= 1 &&
    percentNumber <= 90;

  function openForm(promotion: Promotion | null) {
    setEditing(promotion);
    setScope(getScope(promotion));
    setPercent(promotion ? String(promotion.percent) : "");
    setChosenIds(promotion?.product_ids ?? []);
    setProductSearch("");
    // A new key resets the uncontrolled fields.
    setFormVersion((version) => version + 1);
  }

  async function savePromotion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (scope === CHOSEN_PRODUCTS && chosenIds.length === 0) {
      setMessage("Elige al menos un producto para el descuento.");
      return;
    }

    const form = new FormData(event.currentTarget);
    const read = (field: string) => String(form.get(field) ?? "").trim();
    const photo = form.get("photo");
    const newPhoto = photo instanceof File && photo.size > 0 ? photo : null;
    const previousUrl = editing?.image_url ?? null;
    let imageUrl = form.get("remove_photo") === "on" ? null : previousUrl;

    setSaving(true);
    setMessage("");
    if (newPhoto) {
      try {
        imageUrl = (await uploadImage(newPhoto)).publicUrl;
      } catch (error) {
        setMessage(
          `No se pudo subir la foto. ${
            getErrorMessage(error)
          }`
        );
        setSaving(false);
        return;
      }
    }

    const values = {
      ...scopeValues,
      ...(imageUrl !== previousUrl && { image_url: imageUrl }),
      title: read("title"),
      percent: percentNumber,
      ends_on: read("ends_on") || null,
      show_in_carousel: form.get("show_in_carousel") === "on",
      button_label: read("button_label") || null,
      target: read("target"),
    };

    const table = supabase.from("promotions");
    const { data, error } = await (editing
      ? table.update(values).eq("id", editing.id).select("id")
      : table.insert(values).select("id"));
    setSaving(false);

    if (error || !data?.length) {
      if (newPhoto && imageUrl) await removePhoto(supabase, imageUrl);
      setMessage(
        `No se pudo guardar el descuento. ${getErrorMessage(error, NO_PERMISSION)}`
      );
      return;
    }

    if (previousUrl && previousUrl !== imageUrl) {
      await removePhoto(supabase, previousUrl);
    }
    openForm(null);
    setMessage("Descuento guardado.");
    await loadAll();
  }

  async function toggleActive(promotion: Promotion) {
    const { data, error } = await supabase
      .from("promotions")
      .update({ active: !promotion.active })
      .eq("id", promotion.id)
      .select("id");

    if (error || !data?.length) {
      setMessage(
        `No se pudo cambiar el descuento. ${getErrorMessage(error, NO_PERMISSION)}`
      );
      return;
    }
    setMessage(
      promotion.active
        ? "Descuento pausado. Los productos vuelven a su precio normal."
        : "Descuento activado."
    );
    await loadAll();
  }

  async function deletePromotion(promotion: Promotion) {
    if (!window.confirm(`¿Eliminar el descuento "${promotion.title}"?`)) return;

    const { data, error } = await supabase
      .from("promotions")
      .delete()
      .eq("id", promotion.id)
      .select("id");

    if (error || !data?.length) {
      setMessage(
        `No se pudo eliminar el descuento. ${getErrorMessage(error, NO_PERMISSION)}`
      );
      return;
    }
    if (promotion.image_url) await removePhoto(supabase, promotion.image_url);
    if (editing?.id === promotion.id) openForm(null);
    setMessage("Descuento eliminado. Los productos vuelven a su precio normal.");
    await loadAll();
  }

  function describeScope(promotion: Promotion) {
    if (promotion.category) return promotion.category;
    if (promotion.product_ids) {
      const count = promotion.product_ids.length;
      return count === 1 ? "1 producto elegido" : `${count} productos elegidos`;
    }
    return "Toda la tienda";
  }

  const searchQuery = normalizeText(productSearch);

  return (
    <div className="admin-accounts">
      {message && (
        <p className="admin-message" role="status">
          {message}
        </p>
      )}

      {promotions.length > 0 && (
        <ul className="admin-promo-list">
          {promotions.map((promotion) => {
            const expired = isPromotionExpired(promotion);
            let state = "Activo";
            if (expired) state = "Terminado";
            else if (!promotion.active) state = "Pausado";

            return (
              <li key={promotion.id}>
                <b className="admin-promo-percent">-{promotion.percent}%</b>
                <div className="admin-promo-info">
                  <strong>{promotion.title}</strong>
                  <span>
                    {describeScope(promotion)} · {state}
                    {promotion.ends_on &&
                      ` · Hasta el ${promotion.ends_on
                        .split("-")
                        .reverse()
                        .join("/")}`}
                  </span>
                </div>
                <div className="admin-account-actions">
                  <button
                    type="button"
                    onClick={() => void toggleActive(promotion)}
                  >
                    {promotion.active ? "Pausar" : "Activar"}
                  </button>
                  <button type="button" onClick={() => openForm(promotion)}>
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => void deletePromotion(promotion)}
                  >
                    Eliminar
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <form
        className="account-form admin-account-form"
        key={formVersion}
        onSubmit={savePromotion}
      >
        <h2>{editing ? "Editar descuento" : "Crear descuento"}</h2>
        <label>
          Título del descuento
          <input
            name="title"
            defaultValue={editing?.title}
            placeholder="Ejemplo: Semana Marvel"
            minLength={2}
            maxLength={80}
            required
          />
        </label>
        <label>
          Descuento (%)
          <input
            type="number"
            min={1}
            max={90}
            step={1}
            value={percent}
            onChange={(event) => setPercent(event.target.value)}
            placeholder="15"
            required
          />
        </label>
        <label>
          ¿A qué se aplica?
          <select
            value={scope}
            onChange={(event) => setScope(event.target.value)}
            required
          >
            <option value="" disabled>
              Elige una opción
            </option>
            <optgroup label="Solo una categoría">
              {categories.map((category) => (
                <option key={category.id} value={`categoria:${category.name}`}>
                  {category.name}
                </option>
              ))}
            </optgroup>
            <option value={CHOSEN_PRODUCTS}>Productos que yo elija</option>
            <option value={WHOLE_STORE}>Toda la tienda</option>
          </select>
        </label>

        {scope === CHOSEN_PRODUCTS && (
          <fieldset className="admin-product-picker">
            <legend>Productos con descuento ({chosenIds.length})</legend>
            <input
              type="search"
              value={productSearch}
              onChange={(event) => setProductSearch(event.target.value)}
              placeholder="Buscar producto"
              aria-label="Buscar producto"
            />
            <div>
              {products
                .filter((product) =>
                  normalizeText(product.name).includes(searchQuery)
                )
                .map((product) => (
                  <label className="admin-check" key={product.id}>
                    <input
                      type="checkbox"
                      checked={chosenIds.includes(product.id)}
                      onChange={(event) =>
                        setChosenIds((current) =>
                          event.target.checked
                            ? [...current, product.id]
                            : current.filter((id) => id !== product.id)
                        )
                      }
                    />
                    {product.name}
                  </label>
                ))}
            </div>
          </fieldset>
        )}

        {scope && scope !== CHOSEN_PRODUCTS && reached.length === 0 && (
          <p className="admin-promo-example">
            Todavía no hay productos en esta categoría.
          </p>
        )}
        {example && validPercent && (
          <p className="admin-promo-example">
            Se aplica a {reached.length}{" "}
            {reached.length === 1 ? "producto" : "productos"}. Ejemplo:{" "}
            {example.name} pasa de <del>${Number(example.price).toFixed(2)}</del>{" "}
            a{" "}
            <strong>
              ${getSalePrice(example.price, percentNumber).toFixed(2)}
            </strong>
            .
          </p>
        )}

        <label>
          Último día (opcional)
          <input
            type="date"
            name="ends_on"
            defaultValue={editing?.ends_on ?? ""}
          />
        </label>
        <label className="admin-check">
          <input
            type="checkbox"
            name="show_in_carousel"
            defaultChecked={editing?.show_in_carousel ?? true}
          />
          Mostrar en el carrusel del inicio
        </label>
        <label>
          {editing?.image_url
            ? "Cambiar la foto del carrusel (opcional)"
            : "Foto para el carrusel (opcional)"}
          <input type="file" name="photo" accept="image/*" />
        </label>
        <p className="admin-promo-example">
          La foto sale completa, al lado de las letras. Medida recomendada:{" "}
          <strong>1200 × 900 px</strong>, en JPG, PNG o WebP. Con un PNG sin
          fondo, las figuras quedan sobre el color de la tienda.
          Si no subes foto, salen los productos con descuento.
        </p>
        {editing?.image_url && (
          <label className="admin-check">
            <input type="checkbox" name="remove_photo" />
            Quitar la foto actual
          </label>
        )}
        <label>
          Texto del botón
          <input
            name="button_label"
            defaultValue={editing?.button_label ?? "Ver las ofertas"}
            maxLength={30}
          />
        </label>
        <TargetSelect
          categories={categories}
          products={products}
          defaultValue={editing?.target ?? "ofertas"}
        />

        <button className="account-submit" disabled={saving}>
          {saving ? "Guardando..." : "Guardar descuento"}
        </button>
        {editing && (
          <button
            type="button"
            className="account-switch"
            onClick={() => openForm(null)}
          >
            Cancelar edición
          </button>
        )}
      </form>
    </div>
  );
}
