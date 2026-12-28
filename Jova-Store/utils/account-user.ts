import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState } from "react";

export type AccountUser = { email: string; name: string };

/** Customer with an open session; undefined while it is being checked. */
export function useAccountUser(supabase: SupabaseClient) {
  const [accountUser, setAccountUser] = useState<
    (AccountUser & { id: string }) | null
  >();
  const userId = accountUser?.id;

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user;
      if (!user) {
        setAccountUser(null);
        return;
      }

      const firstName =
        typeof user.user_metadata.first_name === "string"
          ? user.user_metadata.first_name.trim()
          : "";
      setAccountUser((current) =>
        // The session is announced again on every return to the tab.
        current?.id === user.id && current.email === user.email
          ? current
          : {
              id: user.id,
              email: user.email ?? "",
              name: firstName || user.email?.split("@")[0] || "Mi cuenta",
            }
      );
    });

    return () => subscription.unsubscribe();
  }, [supabase]);

  // The name saved in "Mis datos" is the current one.
  useEffect(() => {
    if (!userId) return;

    let cancelled = false;
    void supabase
      .from("customer_profiles")
      .select("first_name")
      .eq("user_id", userId)
      .maybeSingle()
      .then(({ data }) => {
        const name = data?.first_name?.trim();
        if (cancelled || !name) return;
        setAccountUser((current) =>
          current?.id === userId ? { ...current, name } : current
        );
      });
    return () => {
      cancelled = true;
    };
  }, [supabase, userId]);

  return accountUser;
}
