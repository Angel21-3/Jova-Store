"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { type FormEvent, useCallback, useEffect, useState } from "react";
import {
  type Announcement,
  ANNOUNCEMENT_ICONS,
  type AnnouncementIcon,
} from "../utils/announcements";
import { getErrorMessage, NO_PERMISSION } from "../utils/error-message";
import { AnnouncementBar } from "./announcement-bar";
import { TargetSelect } from "./target-select";

type AnnouncementsAdminProps = {
  supabase: SupabaseClient;
  products: { id: string; name: string }[];
  categories: { id: string; name: string }[];
};

const NO_BUTTON = "ninguno";
const OWN_LINK = "enlace";

const EMPTY_FORM = {
  icon: "camion" as AnnouncementIcon,
  text: "",
  detail: "",
  moreText: "",
  buttonLabel: "Escríbenos",
  target: "whatsapp",
  link: "",
};

function toForm(announcement: Announcement): typeof EMPTY_FORM {
  const isLink = announcement.target.startsWith("https://");
  return {
    icon: announcement.icon,
    text: announcement.text,
    detail: announcement.detail ?? "",
    moreText: announcement.more_text ?? "",
    buttonLabel: announcement.button_label ?? "",
    target: !announcement.button_label
      ? NO_BUTTON
      : isLink
        ? OWN_LINK
        : announcement.target,
    link: isLink ? announcement.target : "",
  };
}

function toValues(form: typeof EMPTY_FORM) {
  const hasButton = form.target !== NO_BUTTON;
  return {
    icon: form.icon,
    text: form.text.trim(),
    detail: form.detail.trim() || null,
    more_text: form.moreText.trim() || null,
    button_label: hasButton ? form.buttonLabel.trim() || null : null,
    target: !hasButton
      ? "catalogo"
      : form.target === OWN_LINK
        ? form.link.trim()
        : form.target,
  };
}

export function AnnouncementsAdmin({
  supabase,
  products,
  categories,
}: AnnouncementsAdminProps) {
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const hasButton = form.target !== NO_BUTTON;

  const loadAll = useCallback(async () => {
    const { data, error } = await supabase
      .from("announcements")
      .select("*")
      .order("created_at");

    if (error) {
      setMessage(`No se pudieron cargar los avisos. ${getErrorMessage(error)}`);
      return;
    }
    setAnnouncements((data ?? []) as Announcement[]);
  }, [supabase]);

  useEffect(() => {
    // Load the saved messages when the section opens.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAll();
  }, [loadAll]);

  function update(values: Partial<typeof EMPTY_FORM>) {
    setForm((current) => ({ ...current, ...values }));
  }

  function openForm(announcement: Announcement | null) {
    setEditingId(announcement?.id ?? null);
    setForm(announcement ? toForm(announcement) : EMPTY_FORM);
  }

  async function saveAnnouncement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setMessage("");

    const table = supabase.from("announcements");
    const values = toValues(form);
    // Row-level security hides a blocked change, so check the returned rows.
    const { data, error } = await (editingId
      ? table.update(values).eq("id", editingId).select("id")
      : table.insert(values).select("id"));
    setSaving(false);

    if (error || !data?.length) {
      setMessage(
        `No se pudo guardar el aviso. ${getErrorMessage(error, NO_PERMISSION)}`
      );
      return;
    }
    setMessage(
      editingId ? "Aviso guardado." : "Listo. El aviso ya sale arriba en la tienda."
    );
    openForm(null);
    await loadAll();
  }

  async function toggleActive(announcement: Announcement) {
    const { data, error } = await supabase
      .from("announcements")
      .update({ active: !announcement.active })
      .eq("id", announcement.id)
      .select("id");

    if (error || !data?.length) {
      setMessage(
        `No se pudo cambiar el aviso. ${getErrorMessage(error, NO_PERMISSION)}`
      );
      return;
    }
    setMessage(announcement.active ? "Aviso oculto." : "Aviso visible en la tienda.");
    await loadAll();
  }

  async function deleteAnnouncement(announcement: Announcement) {
    if (!window.confirm(`¿Eliminar el aviso "${announcement.text}"?`)) return;

    const { data, error } = await supabase
      .from("announcements")
      .delete()
      .eq("id", announcement.id)
      .select("id");

    if (error || !data?.length) {
      setMessage(
        `No se pudo eliminar el aviso. ${getErrorMessage(error, NO_PERMISSION)}`
      );
      return;
    }
    if (editingId === announcement.id) openForm(null);
    setMessage("Aviso eliminado.");
    await loadAll();
  }

  return (
    <div className="admin-accounts">
      {message && (
        <p className="admin-message" role="status">
          {message}
        </p>
      )}

      {announcements.length > 0 && (
        <ul className="admin-promo-list">
          {announcements.map((announcement) => (
            <li key={announcement.id}>
              <div className="admin-promo-info">
                <strong>{announcement.text}</strong>
                <span>
                  {announcement.active ? "Visible" : "Oculto"}
                  {announcement.button_label &&
                    ` · Botón: ${announcement.button_label}`}
                </span>
              </div>
              <div className="admin-account-actions">
                <button
                  type="button"
                  onClick={() => void toggleActive(announcement)}
                >
                  {announcement.active ? "Ocultar" : "Mostrar"}
                </button>
                <button type="button" onClick={() => openForm(announcement)}>
                  Editar
                </button>
                <button
                  type="button"
                  onClick={() => void deleteAnnouncement(announcement)}
                >
                  Eliminar
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <form className="account-form admin-account-form" onSubmit={saveAnnouncement}>
        <h2>{editingId ? "Editar aviso" : "Agregar aviso"}</h2>
        <div className="announcement-preview">
          <span>Así se verá:</span>
          <div inert>
            <AnnouncementBar
              announcements={[
                {
                  id: "vista-previa",
                  active: true,
                  ...toValues(form),
                  text: form.text.trim() || "Escribe tu aviso",
                },
              ]}
            />
          </div>
        </div>
        <label>
          Texto principal
          <input
            value={form.text}
            onChange={(event) => update({ text: event.target.value })}
            placeholder="Ejemplo: Envío gratis en pedidos desde $99"
            minLength={2}
            maxLength={80}
            required
          />
        </label>
        <label>
          Texto pequeño (opcional)
          <input
            value={form.detail}
            onChange={(event) => update({ detail: event.target.value })}
            placeholder="Ejemplo: Servientrega $7 en pedidos menores"
            maxLength={100}
          />
        </label>
        <label>
          Texto de “Ver más” (opcional)
          <textarea
            value={form.moreText}
            onChange={(event) => update({ moreText: event.target.value })}
            placeholder="Ejemplo: Enviamos por Servientrega a todo el Ecuador."
            maxLength={300}
            rows={3}
          />
          <small>
            Se abre cuando el cliente toca “Ver más”. {form.moreText.length} de
            300 letras.
          </small>
        </label>
        <label>
          Dibujo
          <select
            value={form.icon}
            onChange={(event) =>
              update({ icon: event.target.value as AnnouncementIcon })
            }
          >
            {Object.entries(ANNOUNCEMENT_ICONS).map(([icon, label]) => (
              <option key={icon} value={icon}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <TargetSelect
          products={products}
          categories={categories}
          value={form.target}
          onChange={(target) => update({ target })}
        >
          <option value={NO_BUTTON}>Sin botón</option>
          <option value={OWN_LINK}>Otro enlace (Instagram, TikTok...)</option>
        </TargetSelect>
        {form.target === OWN_LINK && (
          <label>
            Enlace
            <input
              type="url"
              value={form.link}
              onChange={(event) => update({ link: event.target.value })}
              placeholder="https://..."
              pattern="https://.+"
              title="El enlace debe empezar con https://"
              maxLength={500}
              required
            />
          </label>
        )}
        {hasButton && (
          <label>
            Texto del botón
            <input
              value={form.buttonLabel}
              onChange={(event) => update({ buttonLabel: event.target.value })}
              placeholder="Ejemplo: Ver productos"
              maxLength={30}
              required
            />
          </label>
        )}
        <p className="admin-promo-example">
          Aquí cambias solo lo que dice la barra. El envío se sigue cobrando
          igual: <strong>$7, y gratis desde $99</strong>.
        </p>
        <button className="account-submit" disabled={saving}>
          {saving ? "Guardando..." : "Guardar aviso"}
        </button>
        {editingId && (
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
