/**
 * Services shop seeder — imports the default list of data / call packages,
 * digital services and AI tools (prisma/data/store-items.json).
 *
 *   npm run db:seed:store
 *
 * Safe to run in any environment and as often as you like: an item whose title
 * already exists is left exactly as it is (price, status and all), so admin
 * edits are never overwritten. Prices in the file are in PKR and are converted
 * to the platform currency with DISPLAY_PKR_RATE (PKR per 1 platform unit),
 * rounded to cents; with PLATFORM_CURRENCY=PKR they are used as-is.
 */
import "../scripts/_env";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { toDecimalString } from "@/lib/money";
import { db } from "@/server/db";
import { env } from "@/server/env";
import { STORE_CATEGORIES, STORE_NETWORKS } from "@/types/store";

type Row = {
  title: string;
  category: (typeof STORE_CATEGORIES)[number];
  network: (typeof STORE_NETWORKS)[number];
  description: string;
  specs: Record<string, string> | null;
  iconUrl: string | null;
  pricePkr: number;
};

/** PKR → platform currency, in minor units (1/10,000), rounded to whole cents. */
function convertPkr(pkr: number, currency: string, pkrRate: number): number {
  if (currency === "PKR") return Math.round(pkr * 100) * 100;
  if (!(pkrRate > 0)) throw new Error("Set DISPLAY_PKR_RATE (PKR per 1 platform unit) to import PKR prices.");
  return Math.max(100, Math.round((pkr / pkrRate) * 100) * 100);
}

async function main() {
  const rows = JSON.parse(readFileSync(join(process.cwd(), "prisma", "data", "store-items.json"), "utf8")) as Row[];
  const currency = env().PLATFORM_CURRENCY;
  const rate = Number(process.env.DISPLAY_PKR_RATE ?? "");
  const existing = new Set((await db().storeItem.findMany({ select: { title: true } })).map((i) => i.title.toLowerCase()));
  let created = 0;
  for (const [index, r] of rows.entries()) {
    if (existing.has(r.title.toLowerCase())) continue;
    if (!STORE_CATEGORIES.includes(r.category) || !STORE_NETWORKS.includes(r.network)) throw new Error(`Bad category/network for "${r.title}".`);
    await db().storeItem.create({
      data: {
        title: r.title.slice(0, 160),
        category: r.category,
        network: r.network,
        description: r.description.slice(0, 1000),
        specs: r.specs && Object.keys(r.specs).length ? r.specs : undefined,
        iconUrl: r.iconUrl,
        price: toDecimalString(convertPkr(r.pricePkr, currency, rate)),
        currency,
        sortOrder: (index + 1) * 10,
        isActive: true,
      },
    });
    created++;
  }
  console.log(`✔ Services shop: ${created} added, ${rows.length - created} already present (left unchanged).`);
}

main()
  .catch((error: unknown) => {
    console.error("✖ Seeding failed:", error instanceof Error ? error.message : "unknown error");
    process.exitCode = 1;
  })
  .finally(() => db().$disconnect());
