import { normalizeText } from "./text";

export type PaymentAccount = {
  id: string;
  bank_name: string;
  account_type: string;
  account_number: string;
  holder_name: string;
  holder_document: string;
  swift_code: string | null;
};

export const PAYMENT_ACCOUNT_COLUMNS =
  "id,bank_name,account_type,account_number,holder_name,holder_document,swift_code";

/** CSS modifier that gives each known bank its own header colour. */
export function getBankTheme(bankName: string) {
  const name = normalizeText(bankName);
  if (name.includes("pichincha")) return "pichincha";
  if (name.includes("guayaquil")) return "guayaquil";
  return "default";
}
