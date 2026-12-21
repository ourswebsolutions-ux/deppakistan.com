/** Display names of top-up methods (as stored in payments.method). */
export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  easypaisa: "Easypaisa",
  jazzcash: "JazzCash",
  bank: "Bank transfer",
  binance: "Binance Pay",
  crypto: "Crypto",
};

/** Manual top-up methods a customer can pick, in display order. */
export const MANUAL_METHODS = ["easypaisa", "jazzcash", "bank", "binance"] as const;
export type ManualMethod = (typeof MANUAL_METHODS)[number];

export function paymentMethodLabel(method: string | null | undefined): string {
  if (!method) return "—";
  return PAYMENT_METHOD_LABELS[method] ?? method;
}
