/** Services shop DTOs shared by server and client. Amounts are integer minor units (lib/money). */

export const STORE_CATEGORIES = ["DATA_PACKAGE", "CALL_PACKAGE", "DIGITAL_SERVICE", "AI_TOOL"] as const;
export type StoreCategory = (typeof STORE_CATEGORIES)[number];

export const STORE_NETWORKS = ["JAZZ", "ZONG", "UFONE", "TELENOR", "OTHER"] as const;
export type StoreNetwork = (typeof STORE_NETWORKS)[number];

/** Package details shown as chips; every field optional. */
export type StoreSpecs = {
  volume?: string;
  minutes?: string;
  otherMins?: string;
  sms?: string;
  validity?: string;
};

export type StoreItemView = {
  id: number;
  title: string;
  category: StoreCategory;
  network: StoreNetwork;
  description: string;
  specs: StoreSpecs;
  iconUrl: string | null;
  price: number;
  currency: string;
};

export type StoreOrderStatusView = "pending" | "delivered" | "rejected";

export type StoreOrderView = {
  id: string;
  /** Public reference the customer gives support, e.g. "SV-7K3F9Q2A". */
  reference: string;
  title: string;
  category: StoreCategory;
  network: StoreNetwork;
  iconUrl: string | null;
  price: number;
  currency: string;
  deliverTo: string;
  note: string;
  status: StoreOrderStatusView;
  /** Delivery details or the rejection reason, written by an administrator. */
  adminNote: string;
  createdAt: string;
  reviewedAt: string | null;
};

export type StorePurchaseResult =
  | { ok: true; orderId: string; reference: string }
  | {
      ok: false;
      code: "INVALID" | "UNAVAILABLE" | "PRICE_CHANGED" | "INSUFFICIENT_FUNDS" | "RATE_LIMITED" | "NOT_ALLOWED" | "ERROR";
      message: string;
      /** The current price when it changed since the customer looked. */
      price?: number;
    };

/** Packages are activated on a Pakistani mobile number; everything else is delivered to an email or WhatsApp number. */
export function needsMobileNumber(category: StoreCategory): boolean {
  return category === "DATA_PACKAGE" || category === "CALL_PACKAGE";
}

/** 03XXXXXXXXX (also accepts +92 / 92 prefixes and spaces/dashes). Returns the 03… form or null. */
export function normalizePkMobile(value: string): string | null {
  let digits = value.replace(/[\s-]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  if (/^92 ?3\d{9}$/.test(digits)) digits = `0${digits.slice(2)}`;
  return /^03\d{9}$/.test(digits) ? digits : null;
}

/** An email address or a phone number (7–15 digits, optional +). */
export function normalizeContact(value: string): string | null {
  const v = value.trim();
  if (/^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/.test(v) && v.length <= 120) return v.toLowerCase();
  const phone = v.replace(/[\s-]/g, "");
  return /^\+?\d{7,15}$/.test(phone) ? phone : null;
}
