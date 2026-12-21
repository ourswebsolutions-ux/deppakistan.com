"use server";

import { z } from "zod";
import { getCurrentUser } from "@/server/auth/session";
import { purchaseStoreItem } from "@/server/services/store.service";
import type { StorePurchaseResult } from "@/types/store";

/**
 * Services shop purchase. The buyer comes from the session (never the
 * client); the item, its price and the wallet are re-checked on the server.
 * The client's price only confirms what the customer agreed to.
 */

const schema = z.object({
  itemId: z.number().int().positive().max(2_147_483_647),
  /** The price the customer saw (minor units). */
  price: z.number().int().positive().max(1_000_000_000_000),
  deliverTo: z.string().max(120),
  note: z.string().max(300).optional(),
  /** Generated once per purchase dialog so double submits can't double charge. */
  idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{16,64}$/),
});

export async function purchaseStoreItemAction(input: unknown): Promise<StorePurchaseResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, code: "NOT_ALLOWED", message: "Please log in to continue." };
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "INVALID", message: "Invalid request." };
  try {
    return await purchaseStoreItem(user.id, parsed.data);
  } catch (error) {
    console.error("[store] purchase failed:", error instanceof Error ? error.message : "unknown error");
    return { ok: false, code: "ERROR", message: "Something went wrong. Please try again — you won't be charged twice." };
  }
}
