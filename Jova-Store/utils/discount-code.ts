import type { SupabaseClient } from "@supabase/supabase-js";
import { useCallback, useEffect, useState } from "react";

const CODE_KEY = "jova-discount-code";

function saveCode(code: string | null) {
  try {
    if (code) window.localStorage.setItem(CODE_KEY, code);
    else window.localStorage.removeItem(CODE_KEY);
  } catch {
    // Without storage, the customer types the code again at checkout.
  }
}

function readCode() {
  try {
    return window.localStorage.getItem(CODE_KEY);
  } catch {
    return null;
  }
}

/**
 * The one discount code of this cart, shared by the store and the checkout.
 * It is checked again when `userEmail` changes, because some codes are only
 * valid for a customer's first purchase.
 */
export function useDiscountCode(supabase: SupabaseClient, userEmail = "") {
  const [discount, setDiscount] = useState<{
    code: string;
    percent: number;
  } | null>(null);
  const [checking, setChecking] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const apply = useCallback(
    async (value: string) => {
      const code = value.trim().toUpperCase();
      if (!code) return;

      setChecking(true);
      setErrorMessage("");
      const { data, error } = await supabase.rpc("check_discount_code", {
        p_code: code,
      });
      setChecking(false);

      if (error) {
        setDiscount(null);
        // P0001 is a rejection written for the customer in the database.
        if (error.code === "P0001") {
          saveCode(null);
          setErrorMessage(error.message);
        } else {
          console.error("No se pudo revisar el código.", error);
          setErrorMessage("No pudimos revisar el código. Inténtalo de nuevo.");
        }
        return;
      }
      saveCode(code);
      setDiscount({ code, percent: Number(data) });
    },
    [supabase]
  );

  const remove = useCallback(() => {
    saveCode(null);
    setDiscount(null);
    setErrorMessage("");
  }, []);

  useEffect(() => {
    const savedCode = readCode();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (savedCode) void apply(savedCode);
  }, [apply, userEmail]);

  return { discount, checking, errorMessage, apply, remove };
}
