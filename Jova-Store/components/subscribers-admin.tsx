"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useCallback, useEffect, useState } from "react";
import { getErrorMessage, NO_PERMISSION } from "../utils/error-message";

type Subscriber = {
  email: string;
  created_at: string;
  code: string;
  code_sent_at: string | null;
};

const PAGE_SIZE = 1000;

export function SubscribersAdmin({ supabase }: { supabase: SupabaseClient }) {
  const [subscribers, setSubscribers] = useState<Subscriber[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  const loadAll = useCallback(async () => {
    const loaded: Subscriber[] = [];

    // Supabase returns at most 1000 rows per request.
    for (;;) {
      const { data, error } = await supabase
        .from("newsletter_subscribers")
        .select("email,created_at,code,code_sent_at")
        .order("created_at", { ascending: false })
        .order("email")
        .range(loaded.length, loaded.length + PAGE_SIZE - 1);

      if (error) {
        console.error(error);
        setMessage(`No se pudieron cargar los suscriptores. ${getErrorMessage(error)}`);
        break;
      }
      loaded.push(...(data ?? []));
      if ((data?.length ?? 0) < PAGE_SIZE) break;
    }

    setSubscribers(loaded);
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    // Load the list when the section opens.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAll();
  }, [loadAll]);

  function downloadList() {
    const rows = subscribers.map(({ email, created_at }) => {
      // Quotes and the apostrophe keep spreadsheets from running a formula.
      const safeEmail = /^[=+\-@]/.test(email) ? `'${email}` : email;
      return `"${safeEmail.replaceAll('"', '""')}",${created_at.slice(0, 10)}`;
    });
    const file = new Blob([["EMAIL,FECHA", ...rows].join("\r\n")], {
      type: "text/csv",
    });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = "suscriptores-jova-store.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function deleteSubscriber(email: string) {
    if (!window.confirm(`¿Quitar ${email} de la lista?`)) return;

    const { data, error } = await supabase
      .from("newsletter_subscribers")
      .delete()
      .eq("email", email)
      .select("email");

    if (error || !data?.length) {
      setMessage(
        `No se pudo quitar el correo. ${getErrorMessage(error, NO_PERMISSION)}`
      );
      return;
    }
    setMessage("Correo quitado de la lista. Quítalo también en Brevo.");
    await loadAll();
  }

  return (
    <div className="admin-accounts">
      {message && (
        <p className="admin-message" role="status">
          {message}
        </p>
      )}

      {subscribers.length > 0 ? (
        <>
          <div className="admin-subscriber-tools">
            <button type="button" onClick={downloadList}>
              Descargar lista ({subscribers.length})
            </button>
          </div>
          <ul className="admin-promo-list">
            {subscribers.map((subscriber) => (
              <li key={subscriber.email}>
                <div className="admin-promo-info">
                  <strong>{subscriber.email}</strong>
                  <span>
                    Desde el{" "}
                    {new Date(subscriber.created_at).toLocaleDateString("es-EC")}
                    {" · "}
                    {subscriber.code}
                    {!subscriber.code_sent_at && " (código aún no enviado: falta que confirme su cuenta)"}
                  </span>
                </div>
                <button
                  type="button"
                  className="admin-remove"
                  onClick={() => void deleteSubscriber(subscriber.email)}
                >
                  Quitar
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        !loading && !message && <p>Todavía no hay correos suscritos.</p>
      )}
    </div>
  );
}
