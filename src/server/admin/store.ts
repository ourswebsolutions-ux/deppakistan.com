import "server-only";
import { formatMoney, parseAmount, toDecimalString, toMinor } from "@/lib/money";
import { db, Prisma } from "@/server/db";
import { platformCurrency } from "@/server/services/currency";
import { readSpecs, toNetwork, toOrderView } from "@/server/services/store.service";
import { applyInTx } from "@/server/services/wallet.service";
import { STORE_CATEGORIES, STORE_NETWORKS, type StoreCategory, type StoreItemView, type StoreOrderView, type StoreSpecs } from "@/types/store";
import { audit, auditInTx } from "./audit";
import type { AdminActor } from "./guard";
import type { AdminResult } from "./users";

/**
 * Services shop — admin side: the catalog (create / edit / enable / delete)
 * and the order queue (deliver / reject with refund). Every change is audited.
 * A rejection refunds the exact charge through the ledger with the unique
 * reference "store:<id>:refund", in the same transaction as the status change,
 * so double clicks and parallel admins end with ONE refund.
 */

/** Upper bound for an admin-entered price, in units of the platform currency. */
const MAX_PRICE_UNITS = 100_000;

export type StoreItemInput = {
  title: string;
  category: string;
  network: string;
  description: string;
  specs: StoreSpecs;
  iconUrl: string;
  price: string;
  sortOrder: string;
  isActive: boolean;
};

export type StoreItemRow = StoreItemView & { isActive: boolean; sortOrder: number; orders: number; updatedAt: string };

export async function listStoreItemsAdmin(): Promise<StoreItemRow[]> {
  const rows = await db().storeItem.findMany({
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
    include: { _count: { select: { orders: true } } },
  });
  return rows.map((i) => ({
    id: i.id,
    title: i.title,
    category: i.category,
    network: toNetwork(i.network),
    description: i.description,
    specs: readSpecs(i.specs),
    iconUrl: i.iconUrl,
    price: toMinor(i.price),
    currency: i.currency,
    isActive: i.isActive,
    sortOrder: i.sortOrder,
    orders: i._count.orders,
    updatedAt: i.updatedAt.toISOString(),
  }));
}

export async function getStoreItemAdmin(id: number): Promise<StoreItemRow | null> {
  return (await listStoreItemsAdmin()).find((i) => i.id === id) ?? null;
}

type Checked = { ok: false; message: string } | { ok: true; data: Omit<Prisma.StoreItemCreateInput, "currency"> };

function check(input: StoreItemInput): Checked {
  const title = input.title.trim();
  if (title.length < 2 || title.length > 160) return { ok: false, message: "Enter a title (2–160 characters)." };
  if (!(STORE_CATEGORIES as readonly string[]).includes(input.category)) return { ok: false, message: "Choose a category." };
  if (!(STORE_NETWORKS as readonly string[]).includes(input.network)) return { ok: false, message: "Choose a network (or Other)." };
  const description = input.description.trim();
  if (description.length > 1000) return { ok: false, message: "The description can be at most 1000 characters." };
  const iconUrl = input.iconUrl.trim();
  if (iconUrl && !/^(\/[A-Za-z0-9/_.-]{1,300}|https:\/\/[^\s"'<>]{4,490})$/.test(iconUrl)) {
    return { ok: false, message: "The icon must be a site path like /services/icons/netflix.jpg or an https:// image URL." };
  }
  const price = parseAmount(input.price.trim().replace(",", "."));
  if (price === null || price <= 0) return { ok: false, message: "Enter a positive price like 4.82 (up to 4 decimals)." };
  if (price > MAX_PRICE_UNITS * 10_000) return { ok: false, message: `The price can be at most ${MAX_PRICE_UNITS.toLocaleString("en-US")}.` };
  const sortText = input.sortOrder.trim() || "0";
  if (!/^\d{1,4}$/.test(sortText)) return { ok: false, message: "Sort order must be a whole number from 0 to 9999." };
  const specs: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.specs)) {
    const s = (v ?? "").trim();
    if (s.length > 60) return { ok: false, message: "Each package detail can be at most 60 characters." };
    if (s) specs[k] = s;
  }
  return {
    ok: true,
    data: {
      title,
      category: input.category as StoreCategory,
      network: input.network,
      description,
      specs: Object.keys(specs).length ? specs : undefined,
      iconUrl: iconUrl || null,
      price: toDecimalString(price),
      sortOrder: Number(sortText),
      isActive: input.isActive,
    },
  };
}

export async function createStoreItem(actor: AdminActor, input: StoreItemInput): Promise<AdminResult> {
  const c = check(input);
  if (!c.ok) return c;
  const item = await db().storeItem.create({ data: { ...c.data, currency: platformCurrency().code } });
  await audit(actor, "store.item_created", { type: "store_item", id: String(item.id) }, true, { title: item.title, price: item.price.toString() }, `Created service "${item.title}"`);
  return { ok: true, message: `Service added: ${item.title}.` };
}

export async function updateStoreItem(actor: AdminActor, id: number, input: StoreItemInput): Promise<AdminResult> {
  const before = await db().storeItem.findUnique({ where: { id } });
  if (!before) return { ok: false, message: "Service not found." };
  const c = check(input);
  if (!c.ok) return c;
  const after = await db().storeItem.update({ where: { id }, data: { ...c.data, specs: c.data.specs ?? Prisma.DbNull } });
  await audit(
    actor,
    "store.item_updated",
    { type: "store_item", id: String(id) },
    true,
    { before: { title: before.title, price: before.price.toString(), isActive: before.isActive }, after: { title: after.title, price: after.price.toString(), isActive: after.isActive } },
    `Updated service "${after.title}"`,
  );
  return { ok: true, message: `Saved: ${after.title}.` };
}

export async function setStoreItemActive(actor: AdminActor, id: number, active: boolean): Promise<AdminResult> {
  const item = await db().storeItem.findUnique({ where: { id }, select: { title: true } });
  if (!item) return { ok: false, message: "Service not found." };
  await db().storeItem.update({ where: { id }, data: { isActive: active } });
  await audit(actor, active ? "store.item_enabled" : "store.item_disabled", { type: "store_item", id: String(id) }, true, undefined, `${active ? "Enabled" : "Disabled"} service "${item.title}"`);
  return { ok: true, message: `${item.title} is now ${active ? "on sale" : "hidden"}.` };
}

/** Deleting keeps every order (they hold a snapshot); only the link to the item is cleared. */
export async function deleteStoreItem(actor: AdminActor, id: number): Promise<AdminResult> {
  const item = await db().storeItem.findUnique({ where: { id }, select: { title: true } });
  if (!item) return { ok: false, message: "Service not found." };
  await db().storeItem.delete({ where: { id } });
  await audit(actor, "store.item_deleted", { type: "store_item", id: String(id) }, true, { title: item.title }, `Deleted service "${item.title}"`);
  return { ok: true, message: `Deleted: ${item.title}.` };
}

/* ---------------------------------------------------------------- orders -- */

export type StoreOrderRow = StoreOrderView & { userId: string; email: string };

export async function listStoreOrdersAdmin(filter: { status?: "PENDING" | "DELIVERED" | "REJECTED" } = {}): Promise<StoreOrderRow[]> {
  const rows = await db().storeOrder.findMany({
    where: filter.status ? { status: filter.status } : {},
    include: { item: { select: { iconUrl: true } }, user: { select: { email: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 200,
  });
  return rows.map((o) => ({ ...toOrderView(o), userId: o.userId, email: o.user.email }));
}

export async function countPendingStoreOrders(): Promise<number> {
  return db().storeOrder.count({ where: { status: "PENDING" } });
}

class NotPending extends Error {}

export async function deliverStoreOrder(actor: AdminActor, orderId: string, note: string): Promise<AdminResult> {
  const adminNote = note.trim().slice(0, 500);
  try {
    const order = await db().$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ status: string }[]>`SELECT status FROM store_orders WHERE id = ${orderId} FOR UPDATE`;
      if (!locked[0]) return null;
      if (locked[0].status !== "PENDING") throw new NotPending();
      const o = await tx.storeOrder.update({
        where: { id: orderId },
        data: { status: "DELIVERED", adminNote, reviewedBy: actor.id, reviewedAt: new Date() },
      });
      await auditInTx(tx, actor, {
        action: "store.order_delivered",
        target: { type: "store_order", id: o.id },
        success: true,
        metadata: { reference: o.reference, note: adminNote },
        description: `Delivered ${o.reference} (${o.title})`,
      });
      return o;
    });
    if (!order) return { ok: false, message: "Order not found." };
    return { ok: true, message: `${order.reference} marked as delivered.` };
  } catch (error) {
    if (error instanceof NotPending) return { ok: false, message: "This order was already handled." };
    throw error;
  }
}

export async function rejectStoreOrder(actor: AdminActor, orderId: string, reason: string): Promise<AdminResult> {
  const adminNote = reason.trim().slice(0, 500);
  if (adminNote.length < 3) return { ok: false, message: "Enter a reason for the customer (at least 3 characters)." };
  try {
    const order = await db().$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ status: string }[]>`SELECT status FROM store_orders WHERE id = ${orderId} FOR UPDATE`;
      if (!locked[0]) return null;
      if (locked[0].status !== "PENDING") throw new NotPending();
      const o = await tx.storeOrder.update({
        where: { id: orderId },
        data: { status: "REJECTED", adminNote, reviewedBy: actor.id, reviewedAt: new Date() },
      });
      await applyInTx(
        tx,
        {
          userId: o.userId,
          amount: toMinor(o.price),
          type: "REFUND",
          reference: `store:${o.id}:refund`,
          description: `Refund: ${o.title} (${o.reference})`,
          metadata: { storeOrderId: o.id },
        },
        1,
      );
      await auditInTx(tx, actor, {
        action: "store.order_rejected",
        target: { type: "store_order", id: o.id },
        success: true,
        metadata: { reference: o.reference, reason: adminNote, refunded: o.price.toString() },
        description: `Rejected and refunded ${o.reference} (${o.title})`,
      });
      return o;
    });
    if (!order) return { ok: false, message: "Order not found." };
    return { ok: true, message: `${order.reference} rejected. ${formatMoney(toMinor(order.price), order.currency)} refunded to the customer.` };
  } catch (error) {
    if (error instanceof NotPending) return { ok: false, message: "This order was already handled." };
    throw error;
  }
}
