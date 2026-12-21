"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import { Badge } from "@/components/ui/Badge";
import type { StoreNetwork, StoreOrderStatusView, StoreSpecs } from "@/types/store";
import { useT } from "@/i18n/client";

export const NETWORK_LABEL: Record<StoreNetwork, string> = { JAZZ: "Jazz", ZONG: "Zong", UFONE: "Ufone", TELENOR: "Telenor", OTHER: "Other" };

/** Brand-ish tile colours for the network fallback icon. */
const NETWORK_COLOR: Record<StoreNetwork, string> = {
  JAZZ: "#d71920",
  ZONG: "#7ab929",
  UFONE: "#f47b20",
  TELENOR: "#1aa7e8",
  OTHER: "#3a3a3e",
};

/** The service's own icon, or a coloured network / initials tile when there is none (or it fails to load). */
export function StoreIcon({ item, size = 40, className }: { item: { title: string; network: StoreNetwork; iconUrl: string | null }; size?: number; className?: string }) {
  const [broken, setBroken] = useState(false);
  const style = { width: size, height: size };
  if (item.iconUrl && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- admin-set icon, may be an external URL
      <img
        src={item.iconUrl}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        onError={() => setBroken(true)}
        style={style}
        className={cn("shrink-0 rounded-xl border border-line bg-white object-cover", className)}
      />
    );
  }
  const label = item.network !== "OTHER" ? NETWORK_LABEL[item.network] : item.title;
  const initials = label
    .replace(/[^A-Za-z0-9 ]/g, " ")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <span
      aria-hidden="true"
      style={{ ...style, background: NETWORK_COLOR[item.network], fontSize: Math.round(size * 0.36) }}
      className={cn("flex shrink-0 items-center justify-center rounded-xl font-extrabold text-white", className)}
    >
      {initials || "•"}
    </span>
  );
}

/** "200GB · 20,000 min · …" as small chips (only the fields that are set). */
export function SpecChips({ specs, className }: { specs: StoreSpecs; className?: string }) {
  const t = useT();
  const rows = (
    [
      ["volume", t("store.spec.volume")],
      ["minutes", t("store.spec.minutes")],
      ["otherMins", t("store.spec.otherMins")],
      ["sms", t("store.spec.sms")],
      ["validity", t("store.spec.validity")],
    ] as const
  ).filter(([k]) => specs[k]);
  if (rows.length === 0) return null;
  return (
    <ul className={cn("flex flex-wrap gap-1.5", className)}>
      {rows.map(([k, label]) => (
        <li key={k} className="rounded-md border border-line bg-surface px-2 py-1 text-xs">
          <span className="text-fg-muted">{label}</span> <bdi className="font-semibold tabular-nums">{specs[k]}</bdi>
        </li>
      ))}
    </ul>
  );
}

/** Processing / Delivered / Refunded. */
export function StoreStatusBadge({ status, label }: { status: StoreOrderStatusView; label: string }) {
  return <Badge tone={status === "delivered" ? "success" : status === "rejected" ? "neutral" : "soft"}>{label}</Badge>;
}
