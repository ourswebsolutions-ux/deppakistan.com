import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { AdminActor } from "@/server/admin/guard";
import { createStoreItem, deliverStoreOrder, listStoreOrdersAdmin, rejectStoreOrder, setStoreItemActive, updateStoreItem, type StoreItemInput } from "@/server/admin/store";
import { db } from "@/server/db";
import { getStoreOrder, listStoreItems, purchaseStoreItem } from "@/server/services/store.service";
import { creditWallet, getBalance } from "@/server/services/wallet.service";
import { normalizeContact, normalizePkMobile } from "@/types/store";
import { createUser, resetDatabase, USD } from "./helpers";

const key = () => `k${Math.random().toString(36).slice(2)}${Date.now()}`.padEnd(20, "0");

async function admin(): Promise<AdminActor> {
  const u = await createUser();
  await db().user.update({ where: { id: u.id }, data: { role: "ADMIN" } });
  return { id: u.id, email: u.email, name: u.name, sessionId: "test" };
}

async function buyer(balance: number) {
  const u = await createUser();
  if (balance > 0) await creditWallet({ userId: u.id, amount: USD(balance), type: "DEPOSIT", reference: `test:${u.id}:fund` });
  return u;
}

const item = (over: Partial<StoreItemInput> = {}): StoreItemInput => ({
  title: "Jazz We5 Fantastic",
  category: "DATA_PACKAGE",
  network: "JAZZ",
  description: "Monthly bundle",
  specs: { volume: "200GB", minutes: "20,000", validity: "30 Days" },
  iconUrl: "",
  price: "4.82",
  sortOrder: "10",
  isActive: true,
  ...over,
});

async function setup() {
  const a = await admin();
  expect(await createStoreItem(a, item())).toMatchObject({ ok: true });
  expect(await createStoreItem(a, item({ title: "ChatGPT Plus", category: "AI_TOOL", network: "OTHER", specs: {}, price: "8.93", sortOrder: "20" }))).toMatchObject({ ok: true });
  const [pkg, ai] = await db().storeItem.findMany({ orderBy: { id: "asc" } });
  return { a, pkg, ai };
}

beforeEach(resetDatabase);
afterAll(() => db().$disconnect());

describe("delivery targets", () => {
  it("normalizes Pakistani mobiles and email / WhatsApp contacts", () => {
    expect(normalizePkMobile("0300 1234567")).toBe("03001234567");
    expect(normalizePkMobile("+92 300-1234567")).toBe("03001234567");
    expect(normalizePkMobile("923001234567")).toBe("03001234567");
    expect(normalizePkMobile("0421234567")).toBeNull();
    expect(normalizeContact(" You@Example.com ")).toBe("you@example.com");
    expect(normalizeContact("+92 300 1234567")).toBe("+923001234567");
    expect(normalizeContact("hello")).toBeNull();
  });
});

describe("catalog", () => {
  it("lists only items on sale, in sort order, with specs", async () => {
    const { a, ai } = await setup();
    expect((await listStoreItems()).map((i) => i.title)).toEqual(["Jazz We5 Fantastic", "ChatGPT Plus"]);
    await setStoreItemActive(a, ai.id, false);
    const items = await listStoreItems();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ category: "DATA_PACKAGE", network: "JAZZ", price: USD(4.82), specs: { volume: "200GB", validity: "30 Days" } });
  });

  it("validates admin input", async () => {
    const a = await admin();
    expect(await createStoreItem(a, item({ price: "0" }))).toMatchObject({ ok: false });
    expect(await createStoreItem(a, item({ category: "OTHER" }))).toMatchObject({ ok: false });
    expect(await createStoreItem(a, item({ iconUrl: "javascript:alert(1)" }))).toMatchObject({ ok: false });
    expect(await db().storeItem.count()).toBe(0);
  });
});

describe("buying", () => {
  it("charges the wallet once and records the order (idempotent)", async () => {
    const { pkg } = await setup();
    const u = await buyer(10);
    const k = key();
    const r = await purchaseStoreItem(u.id, { itemId: pkg.id, price: USD(4.82), deliverTo: "0300 1234567", idempotencyKey: k });
    expect(r).toMatchObject({ ok: true });
    const again = await purchaseStoreItem(u.id, { itemId: pkg.id, price: USD(4.82), deliverTo: "03001234567", idempotencyKey: k });
    expect(again).toEqual(r);
    expect((await getBalance(u.id)).balance).toBe(USD(5.18));
    expect(await db().transaction.count({ where: { type: "PURCHASE" } })).toBe(1);
    if (!r.ok) return;
    expect(await getStoreOrder(u.id, r.orderId)).toMatchObject({ status: "pending", deliverTo: "03001234567", title: "Jazz We5 Fantastic", price: USD(4.82) });
    // Someone else's id is not found.
    const other = await createUser();
    expect(await getStoreOrder(other.id, r.orderId)).toBeNull();
  });

  it("refuses bad targets, hidden items, changed prices and missing funds without charging", async () => {
    const { a, pkg, ai } = await setup();
    const u = await buyer(5);
    expect(await purchaseStoreItem(u.id, { itemId: pkg.id, price: USD(4.82), deliverTo: "me@example.com", idempotencyKey: key() })).toMatchObject({ ok: false, code: "INVALID" });
    expect(await purchaseStoreItem(u.id, { itemId: ai.id, price: USD(8.93), deliverTo: "nope", idempotencyKey: key() })).toMatchObject({ ok: false, code: "INVALID" });
    expect(await purchaseStoreItem(u.id, { itemId: ai.id, price: USD(8.93), deliverTo: "me@example.com", idempotencyKey: key() })).toMatchObject({ ok: false, code: "INSUFFICIENT_FUNDS" });
    expect(await purchaseStoreItem(u.id, { itemId: pkg.id, price: USD(1), deliverTo: "03001234567", idempotencyKey: key() })).toMatchObject({ ok: false, code: "PRICE_CHANGED", price: USD(4.82) });
    await updateStoreItem(a, pkg.id, item({ isActive: false }));
    expect(await purchaseStoreItem(u.id, { itemId: pkg.id, price: USD(4.82), deliverTo: "03001234567", idempotencyKey: key() })).toMatchObject({ ok: false, code: "UNAVAILABLE" });
    expect((await getBalance(u.id)).balance).toBe(USD(5));
    expect(await db().storeOrder.count()).toBe(0);
  });
});

describe("admin review", () => {
  it("delivers with a message for the customer, once", async () => {
    const { a, ai } = await setup();
    const u = await buyer(10);
    const r = await purchaseStoreItem(u.id, { itemId: ai.id, price: USD(8.93), deliverTo: "me@example.com", idempotencyKey: key() });
    if (!r.ok) throw new Error("purchase failed");
    expect(await deliverStoreOrder(a, r.orderId, "Login sent to your email")).toMatchObject({ ok: true });
    expect(await deliverStoreOrder(a, r.orderId, "")).toMatchObject({ ok: false });
    expect(await rejectStoreOrder(a, r.orderId, "too late")).toMatchObject({ ok: false });
    expect(await getStoreOrder(u.id, r.orderId)).toMatchObject({ status: "delivered", adminNote: "Login sent to your email" });
    expect((await getBalance(u.id)).balance).toBe(USD(1.07));
  });

  it("rejects with exactly one refund, even when clicked twice at once", async () => {
    const { a, pkg } = await setup();
    const u = await buyer(10);
    const r = await purchaseStoreItem(u.id, { itemId: pkg.id, price: USD(4.82), deliverTo: "03001234567", idempotencyKey: key() });
    if (!r.ok) throw new Error("purchase failed");
    expect(await rejectStoreOrder(a, r.orderId, "")).toMatchObject({ ok: false });
    const results = await Promise.all([rejectStoreOrder(a, r.orderId, "Out of stock"), rejectStoreOrder(a, r.orderId, "Out of stock")]);
    expect(results.filter((x) => x.ok)).toHaveLength(1);
    expect((await getBalance(u.id)).balance).toBe(USD(10));
    expect(await db().transaction.count({ where: { type: "REFUND" } })).toBe(1);
    expect(await getStoreOrder(u.id, r.orderId)).toMatchObject({ status: "rejected", adminNote: "Out of stock" });
    expect((await listStoreOrdersAdmin({ status: "REJECTED" }))[0]).toMatchObject({ email: u.email });
  });

  it("keeps paid orders immutable in the database", async () => {
    const { pkg } = await setup();
    const u = await buyer(10);
    const r = await purchaseStoreItem(u.id, { itemId: pkg.id, price: USD(4.82), deliverTo: "03001234567", idempotencyKey: key() });
    if (!r.ok) throw new Error("purchase failed");
    await expect(db().storeOrder.update({ where: { id: r.orderId }, data: { price: "0.01" } })).rejects.toThrow();
    await expect(db().storeOrder.delete({ where: { id: r.orderId } })).rejects.toThrow();
    // Deleting the item keeps the order and its snapshot.
    await db().storeItem.delete({ where: { id: pkg.id } });
    expect(await getStoreOrder(u.id, r.orderId)).toMatchObject({ title: "Jazz We5 Fantastic", price: USD(4.82) });
  });
});
