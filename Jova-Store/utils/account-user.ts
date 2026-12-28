import type { SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useState } from "react";

export type AccountUser = { email: string; name: string };

/** Customer with an open session; undefined while it is being checked. */
export function useAccountUser(supabase: SupabaseClient) {
  const [accountUser, setAccountUser] = useState<AccountUser | null>();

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
      setAccountUser({
        email: user.email ?? "",
        name: firstName || user.email?.split("@")[0] || "Mi cuenta",
      });
    });

    return () => subscription.unsubscribe();
  }, [supabase]);

  return accountUser;
}
