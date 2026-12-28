import type { SupabaseClient } from "@supabase/supabase-js";

export const ANNOUNCEMENT_ICONS = {
  camion: "Camión de envío",
  regalo: "Regalo",
  descuento: "Descuento",
  estrella: "Estrella",
  aviso: "Aviso",
} as const;

export type AnnouncementIcon = keyof typeof ANNOUNCEMENT_ICONS;

export type Announcement = {
  id: string;
  icon: AnnouncementIcon;
  text: string;
  detail: string | null;
  /** Without a label there is no button. */
  button_label: string | null;
  target: string;
  active: boolean;
};

export const ANNOUNCEMENT_COLUMNS =
  "id,icon,text,detail,button_label,target,active";

export async function loadAnnouncements(supabase: SupabaseClient) {
  const { data, error } = await supabase
    .from("announcements")
    .select(ANNOUNCEMENT_COLUMNS)
    .eq("active", true)
    .order("created_at");

  if (error) {
    // The store works without the bar.
    console.error("No se pudo cargar la barra de avisos.", error);
    return [];
  }
  return (data ?? []) as Announcement[];
}
