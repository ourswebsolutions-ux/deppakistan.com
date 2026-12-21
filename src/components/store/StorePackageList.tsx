"use client";

import { useState } from "react";
import { Money } from "@/components/currency/DisplayCurrency";
import { PricePill } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/States";
import { cn } from "@/lib/cn";
import type { Viewer } from "@/types/account";
import { STORE_NETWORKS, type StoreItemView, type StoreNetwork } from "@/types/store";
import { useT } from "@/i18n/client";
import { StorePurchaseDialog } from "./StoreCatalog";
import { NETWORK_LABEL, SpecChips, StoreIcon } from "./StoreVisuals";

/**
 * Compact package list for the marketplace sidebar tabs (internet / call
 * packages): network filter chips, then one row per package; a row opens the
 * same order dialog as the services shop.
 */
export function StorePackageList({ items, viewer }: { items: StoreItemView[]; viewer: Viewer }) {
  const t = useT();
  const networks = STORE_NETWORKS.filter((n) => items.some((i) => i.network === n));
  const [network, setNetwork] = useState<StoreNetwork | "ALL">("ALL");
  const [selected, setSelected] = useState<StoreItemView | null>(null);
  const shown = network === "ALL" ? items : items.filter((i) => i.network === network);

  if (items.length === 0) {
    return <EmptyState compact icon="box" title={t("store.emptyTitle")} description={t("store.emptyBody")} />;
  }

  const chips: { value: StoreNetwork | "ALL"; label: string }[] = [
    { value: "ALL", label: t("store.tabAll") },
    ...networks.map((n) => ({ value: n, label: NETWORK_LABEL[n] })),
  ];

  return (
    <>
      {networks.length > 1 && (
        <div className="-mx-1 mb-2.5 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {chips.map((c) => {
            const on = c.value === network;
            return (
              <button
                key={c.value}
                type="button"
                aria-pressed={on}
                onClick={() => setNetwork(c.value)}
                className={cn(
                  "shrink-0 rounded-full border px-3 py-1 text-[13px] font-semibold whitespace-nowrap transition-colors",
                  on ? "border-primary bg-primary text-white" : "border-line bg-surface-muted text-fg-muted hover:text-fg",
                )}
              >
                {c.label}
              </button>
            );
          })}
        </div>
      )}
      <ul className="space-y-1.5">
        {shown.map((i) => (
          <li key={i.id}>
            <button
              type="button"
              onClick={() => setSelected(i)}
              className="flex w-full items-center gap-2.5 rounded-xl border border-line px-2 py-2 text-start transition-colors hover:border-primary-tint-border hover:bg-primary-tint/40"
            >
              <StoreIcon item={i} size={36} />
              <span className="min-w-0 flex-1">
                <span dir="auto" className="line-clamp-2 block text-[15px] leading-snug font-medium text-fg rtl:text-right">
                  {i.title}
                </span>
                <SpecChips specs={i.specs} className="mt-1" />
              </span>
              <PricePill size="sm" className="min-w-[64px] shrink-0 justify-center">
                <Money amount={i.price} currency={i.currency} />
              </PricePill>
            </button>
          </li>
        ))}
      </ul>
      <StorePurchaseDialog item={selected} viewer={viewer} onClose={() => setSelected(null)} />
    </>
  );
}
