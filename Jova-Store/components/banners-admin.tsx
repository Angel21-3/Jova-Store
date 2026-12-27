"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import {
  type Banner,
  BANNER_COLUMNS,
  removePhoto,
  type UploadPhoto,
} from "../utils/banners";
import { TargetSelect } from "./target-select";
import { getErrorMessage, NO_PERMISSION } from "../utils/error-message";

type BannersAdminProps = {
  supabase: SupabaseClient;
  products: { id: string; name: string }[];
  categories: { id: string; name: string }[];
  uploadImage: UploadPhoto;
};

export function BannersAdmin({
  supabase,
  products,
  categories,
  uploadImage,
}: BannersAdminProps) {
  const [banners, setBanners] = useState<Banner[]>([]);
  const [editing, setEditing] = useState<Banner | null>(null);
  const [formVersion, setFormVersion] = useState(0);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  const loadAll = useCallback(async () => {
    const { data, error } = await supabase
      .from("banners")
      .select(BANNER_COLUMNS)
      .order("created_at", { ascending: false });

    if (error) {
      console.error(error);
      setMessage(`No se pudo cargar el carrusel. ${getErrorMessage(error)}`);
      return;
    }
    setBanners((data ?? []) as Banner[]);
  }, [supabase]);

  useEffect(() => {
    // Load the saved photos when the section opens.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAll();
  }, [loadAll]);

  function openForm(banner: Banner | null) {
    setEditing(banner);
    // A new key resets the uncontrolled fields.
    setFormVersion((version) => version + 1);
  }

  async function saveBanner(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (field: string) => String(form.get(field) ?? "").trim();
    const photo = form.get("photo");
    const newPhoto = photo instanceof File && photo.size > 0 ? photo : null;

    setSaving(true);
    setMessage("");
    let uploadedUrl: string | null = null;

    try {
      let imageUrl = editing?.image_url ?? "";
      if (newPhoto) {
        uploadedUrl = (await uploadImage(newPhoto)).publicUrl;
        imageUrl = uploadedUrl;
      }

      const values = {
        title: read("title"),
        subtitle: read("subtitle") || null,
        button_label: read("button_label") || null,
        target: read("target"),
        image_url: imageUrl,
      };
      const table = supabase.from("banners");
      const { data, error } = await (editing
        ? table.update(values).eq("id", editing.id).select("id")
        : table.insert(values).select("id"));
      if (error || !data?.length) {
        throw error ?? new Error(NO_PERMISSION);
      }
    } catch (error) {
      if (uploadedUrl) await removePhoto(supabase, uploadedUrl);
      setMessage(
        `No se pudo guardar la foto. ${
          getErrorMessage(error)
        }`
      );
      setSaving(false);
      return;
    }

    if (editing && newPhoto) {
      await removePhoto(supabase, editing.image_url);
    }
    setSaving(false);
    openForm(null);
    setMessage("Listo. La foto ya sale en el carrusel del inicio.");
    await loadAll();
  }

  async function toggleActive(banner: Banner) {
    const { data, error } = await supabase
      .from("banners")
      .update({ active: !banner.active })
      .eq("id", banner.id)
      .select("id");

    if (error || !data?.length) {
      setMessage(
        `No se pudo cambiar la foto. ${getErrorMessage(error, NO_PERMISSION)}`
      );
      return;
    }
    setMessage(
      banner.active ? "Foto oculta del carrusel." : "Foto visible en el carrusel."
    );
    await loadAll();
  }

  async function deleteBanner(banner: Banner) {
    if (!window.confirm(`¿Eliminar "${banner.title}" del carrusel?`)) return;

    const { data, error } = await supabase
      .from("banners")
      .delete()
      .eq("id", banner.id)
      .select("id");

    if (error || !data?.length) {
      setMessage(
        `No se pudo eliminar la foto. ${getErrorMessage(error, NO_PERMISSION)}`
      );
      return;
    }
    await removePhoto(supabase, banner.image_url);
    if (editing?.id === banner.id) openForm(null);
    setMessage("Foto eliminada del carrusel.");
    await loadAll();
  }

  return (
    <div className="admin-accounts">
      {message && (
        <p className="admin-message" role="status">
          {message}
        </p>
      )}

      {banners.length > 0 && (
        <ul className="admin-promo-list">
          {banners.map((banner) => (
            <li key={banner.id}>
              <img src={banner.image_url} alt="" />
              <div className="admin-promo-info">
                <strong>{banner.title}</strong>
                <span>{banner.active ? "Visible" : "Oculta"}</span>
              </div>
              <div className="admin-account-actions">
                <button type="button" onClick={() => void toggleActive(banner)}>
                  {banner.active ? "Ocultar" : "Mostrar"}
                </button>
                <button type="button" onClick={() => openForm(banner)}>
                  Editar
                </button>
                <button type="button" onClick={() => void deleteBanner(banner)}>
                  Eliminar
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <form
        className="account-form admin-account-form"
        key={formVersion}
        onSubmit={saveBanner}
      >
        <h2>{editing ? "Editar foto" : "Agregar foto"}</h2>
        <label>
          {editing ? "Cambiar la foto (opcional)" : "Foto"}
          <input type="file" name="photo" accept="image/*" required={!editing} />
        </label>
        <p className="admin-promo-example">
          La foto sale completa, al lado de las letras. Medida recomendada:{" "}
          <strong>1200 × 900 px</strong>, en JPG, PNG o WebP. Con un PNG sin
          fondo, las figuras quedan sobre el color de la tienda.
        </p>
        <label>
          Título
          <input
            name="title"
            defaultValue={editing?.title}
            placeholder="Ejemplo: Preventa Spider-Man"
            minLength={2}
            maxLength={80}
            required
          />
        </label>
        <label>
          Texto corto (opcional)
          <input
            name="subtitle"
            defaultValue={editing?.subtitle ?? ""}
            placeholder="Ejemplo: Sepáralo antes de que llegue"
            maxLength={160}
          />
        </label>
        <label>
          Texto del botón
          <input
            name="button_label"
            defaultValue={editing?.button_label ?? "Consultar por WhatsApp"}
            maxLength={30}
          />
        </label>
        <TargetSelect
          categories={categories}
          products={products}
          defaultValue={editing?.target ?? "whatsapp"}
        />
        <button className="account-submit" disabled={saving}>
          {saving ? "Guardando..." : "Guardar foto"}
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
