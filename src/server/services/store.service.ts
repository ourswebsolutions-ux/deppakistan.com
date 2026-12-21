import "server-only";
import { randomInt } from "node:crypto";
import { toDecimalString, toMinor } from "@/lib/money";
import { hitRateLimit, RATE_LIMITS } from "@/server/auth/rate-limit";
import { db, isUniqueViolation, type Prisma } from "@/server/db";
import {
  needsMobileNumber,
  normalizeContact,
  normalizePkMobile,
  STORE_NETWORKS,
  type StoreCategory,
  type StoreItemView,
  type StoreNetwork,
  type StoreOrderView,
  type StorePurchaseResult,
  type StoreSpecs,
} from "@/types/store";
import { getSetting } from "./settings.service";
import { applyInTx, WalletError } from "./wallet.service";

/**
 * Services shop — the customer side.
 *
 * Data / call packages, digital services and AI tools are sold at a fixed,
 * admin-set price, paid from the wallet and delivered MANUALLY: an
 * administrator activates it on the number / email the customer gave, then
 * marks the order delivered (or rejects it, which refunds the charge). Nothing
 * here talks to the SMS provider.
 *
 * One database transaction (same design as Ready Made):
 *   1. locks the item row and re-checks it is on sale at the agreed price;
 *   2. creates the order (unique per user + idempotency key);
 *   3. debits the wallet through the ledger (unique reference "store:<id>:charge").
 * Any failure rolls all of it back. The amount always comes from the item.
 */

const REFERENCE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"; // no 0/O, 1/I/L

function newReference(): string {
  let s = "SV-";
  for (let i = 0; i < 8; i++) s += REFERENCE_ALPHABET[randomInt(REFERENCE_ALPHABET.length)];
  return s;
}

const SPEC_KEYS = ["volume", "minutes", "otherMins", "sms", "validity"] as const;

/** Reads the stored specs JSON defensively (only known string fields). */
export function readSpecs(value: Prisma.JsonValue | null): StoreSpecs {
  const out: StoreSpecs = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const k of SPEC_KEYS) {
    const v = (value as Record<string, unknown>)[k];
    if (typeof v === "string" && v.trim()) out[k] = v.trim().slice(0, 60);
  }
  return out;
}

export function toNetwork(value: string): StoreNetwork {
  return (STORE_NETWORKS as readonly string[]).includes(value) ? (value as StoreNetwork) : "OTHER";
}

type ItemRecord = {
  id: number;
  title: string;
  category: StoreCategory;
  network: string;
  description: string;
  specs: Prisma.JsonValue | null;
  iconUrl: string | null;
  price: { toString(): string };
  currency: string;
};

const toItemView = (i: ItemRecord): StoreItemView => ({
  id: i.id,
  title: i.title,
  category: i.category,
  network: toNetwork(i.network),
  description: i.description,
  specs: readSpecs(i.specs),
  iconUrl: i.iconUrl,
  price: toMinor(i.price),
  currency: i.currency,
});

/** Everything on sale, in the admin's order. */
export async function listStoreItems(): Promise<StoreItemView[]> {
  const rows = await db().storeItem.findMany({ where: { isActive: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
  return rows.map(toItemView);
}

type OrderRecord = {
  id: string;
  reference: string;
  title: string;
  category: StoreCategory;
  network: string;
  price: { toString(): string };
  currency: string;
  deliverTo: string;
  note: string;
  status: "PENDING" | "DELIVERED" | "REJECTED";
  adminNote: string;
  createdAt: Date;
  reviewedAt: Date | null;
  item: { iconUrl: string | null } | null;
};

export const toOrderView = (o: OrderRecord): StoreOrderView => ({
  id: o.id,
  reference: o.reference,
  title: o.title,
  category: o.category,
  network: toNetwork(o.network),
  iconUrl: o.item?.iconUrl ?? null,
  price: toMinor(o.price),
  currency: o.currency,
  deliverTo: o.deliverTo,
  note: o.note,
  status: o.status === "DELIVERED" ? "delivered" : o.status === "REJECTED" ? "rejected" : "pending",
  adminNote: o.adminNote,
  createdAt: o.createdAt.toISOString(),
  reviewedAt: o.reviewedAt?.toISOString() ?? null,
});

const orderInclude = { item: { select: { iconUrl: true } } } as const;

/** One of the user's own orders. Anyone else's id is simply not found. */
export async function getStoreOrder(userId: string, orderId: string): Promise<StoreOrderView | null> {
  const o = await db().storeOrder.findFirst({ where: { id: orderId, userId }, include: orderInclude });
  return o ? toOrderView(o) : null;
}

export async function listStoreOrders(userId: string, limit = 10): Promise<StoreOrderView[]> {
  const rows = await db().storeOrder.findMany({
    where: { userId },
    include: orderInclude,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit,
  });
  return rows.map(toOrderView);
}

/* ---------------------------------------------------------------- buying -- */

class NotOnSale extends Error {}
class PriceChanged extends Error {
  constructor(public readonly price: number) {
    super("price changed");
  }
}

const UNAVAILABLE: StorePurchaseResult = { ok: false, code: "UNAVAILABLE", message: "This service is no longer available. You have not been charged." };

export async function purchaseStoreItem(
  userId: string,
  input: { itemId: number; price: number; deliverTo: string; note?: string; idempotencyKey: string },
): Promise<StorePurchaseResult> {
  // A resubmitted request (double click, retry after a lost response) returns the order it already created.
  const existing = await db().storeOrder.findUnique({
    where: { userId_idempotencyKey: { userId, idempotencyKey: input.idempotencyKey } },
    select: { id: true, reference: true },
  });
  if (existing) return { ok: true, orderId: existing.id, reference: existing.reference };

  const maintenance = await getSetting("maintenance");
  if (maintenance.enabled) {
    return { ok: false, code: "UNAVAILABLE", message: maintenance.message || "We're doing maintenance. Purchases are paused for a short while." };
  }

  const item = await db().storeItem.findFirst({ where: { id: input.itemId, isActive: true }, select: { category: true } });
  if (!item) return UNAVAILABLE;
  const deliverTo = needsMobileNumber(item.category) ? normalizePkMobile(input.deliverTo) : normalizeContact(input.deliverTo);
  if (!deliverTo) {
    return needsMobileNumber(item.category)
      ? { ok: false, code: "INVALID", message: "Enter the mobile number to activate the package on, e.g. 03001234567." }
      : { ok: false, code: "INVALID", message: "Enter the email or WhatsApp number we should deliver to." };
  }
  const note = (input.note ?? "").trim().slice(0, 300);

  const limit = await hitRateLimit(`purchase:user:${userId}`, RATE_LIMITS.purchasePerUser);
  if (!limit.allowed) return { ok: false, code: "RATE_LIMITED", message: "Too many requests. Please wait a moment." };

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const order = await db().$transaction(async (tx) => {
        // Lock the item: a concurrent admin disable/reprice waits for this purchase (or vice versa).
        const locked = await tx.$queryRaw<{ id: number }[]>`SELECT id FROM store_items WHERE id = ${input.itemId} FOR UPDATE`;
        if (!locked[0]) throw new NotOnSale();
        const current = await tx.storeItem.findFirst({ where: { id: input.itemId, isActive: true } });
        if (!current) throw new NotOnSale();
        const price = toMinor(current.price);
        if (price !== input.price) throw new PriceChanged(price);

        const created = await tx.storeOrder.create({
          data: {
            reference: newReference(),
            userId,
            itemId: current.id,
            title: current.title,
            category: current.category,
            network: current.network,
            price: toDecimalString(price),
            currency: current.currency,
            deliverTo,
            note,
            idempotencyKey: input.idempotencyKey,
          },
        });
        await applyInTx(
          tx,
          {
            userId,
            amount: price,
            type: "PURCHASE",
            reference: `store:${created.id}:charge`,
            description: `Service: ${current.title} (${created.reference})`,
            metadata: { storeOrderId: created.id, itemId: current.id },
          },
          -1,
        );
        return created;
      });
      return { ok: true, orderId: order.id, reference: order.reference };
    } catch (error) {
      if (error instanceof NotOnSale) return UNAVAILABLE;
      if (error instanceof PriceChanged) {
        return { ok: false, code: "PRICE_CHANGED", message: "The price has changed. Please review the new price.", price: error.price };
      }
      if (error instanceof WalletError && error.code === "INSUFFICIENT_FUNDS") {
        return { ok: false, code: "INSUFFICIENT_FUNDS", message: "Not enough balance. Please top up your balance." };
      }
      if (isUniqueViolation(error)) {
        const winner = await db().storeOrder.findUnique({
          where: { userId_idempotencyKey: { userId, idempotencyKey: input.idempotencyKey } },
          select: { id: true, reference: true },
        });
        if (winner) return { ok: true, orderId: winner.id, reference: winner.reference };
        continue; // a reference collision (rare): try again with a new reference
      }
      throw error;
    }
  }
  throw new Error("Could not allocate an order reference.");
}
