"use client";

import { usePathname, useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { ChargeRows, Money } from "@/components/currency/DisplayCurrency";
import { Alert } from "@/components/ui/Alert";
import { PricePill } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { EmptyState } from "@/components/ui/States";
import { cn } from "@/lib/cn";
import { formatPrice } from "@/lib/format";
import { purchaseStoreItemAction } from "@/server/actions/store";
import type { Viewer } from "@/types/account";
import { needsMobileNumber, normalizeContact, normalizePkMobile, STORE_CATEGORIES, type StoreCategory, type StoreItemView, type StorePurchaseResult } from "@/types/store";
import { useT } from "@/i18n/client";
import { NETWORK_LABEL, SpecChips, StoreIcon } from "./StoreVisuals";

function newKey(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

type Tab = "ALL" | StoreCategory;

/** Category chips + the services as cards; Buy opens the order dialog. */
export function StoreCatalog({ items, viewer, initialTab }: { items: StoreItemView[]; viewer: Viewer; initialTab?: string }) {
  const t = useT();
  const present = STORE_CATEGORIES.filter((c) => items.some((i) => i.category === c));
  const [tab, setTab] = useState<Tab>(present.includes(initialTab as StoreCategory) ? (initialTab as StoreCategory) : "ALL");
  const [selected, setSelected] = useState<StoreItemView | null>(null);
  const shown = tab === "ALL" ? items : items.filter((i) => i.category === tab);
  const tabs: { value: Tab; label: string; count: number }[] = [
    { value: "ALL", label: t("store.tabAll"), count: items.length },
    ...present.map((c) => ({ value: c as Tab, label: t(`store.cat.${c}`), count: items.filter((i) => i.category === c).length })),
  ];

  return (
    <>
      <div role="tablist" aria-label={t("store.category")} className="-mx-1 mb-5 flex gap-2 overflow-x-auto px-1 pb-1">
        {tabs.map((x) => {
          const on = x.value === tab;
          return (
            <button
              key={x.value}
              role="tab"
              type="button"
              aria-selected={on}
              onClick={() => setTab(x.value)}
              className={cn(
                "inline-flex shrink-0 items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold whitespace-nowrap transition-colors",
                on ? "border-primary bg-primary text-white" : "border-line bg-surface-muted text-fg-muted hover:border-primary-tint-border hover:text-fg",
              )}
            >
              {x.label}
              <span className={cn("rounded-full px-1.5 text-xs tabular-nums", on ? "bg-white/20" : "bg-surface text-fg-subtle")}>{x.count}</span>
            </button>
          );
        })}
      </div>

      {shown.length === 0 ? (
        <EmptyState icon="box" title={t("store.emptyTitle")} description={t("store.emptyBody")} />
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((i) => (
            <li key={i.id} className="flex flex-col gap-3 rounded-xl border border-line bg-surface-muted/60 p-4 transition-colors hover:border-primary-tint-border">
              <div className="flex items-start gap-3">
                <StoreIcon item={i} size={44} />
                <div className="min-w-0 flex-1">
                  <p dir="auto" className="line-clamp-2 text-[16px] leading-snug font-semibold rtl:text-right">
                    {i.title}
                  </p>
                  <p className="mt-0.5 text-[13px] text-fg-muted">
                    {t(`store.cat.${i.category}`)}
                    {i.network !== "OTHER" && <> · {NETWORK_LABEL[i.network]}</>}
                  </p>
                </div>
              </div>
              <SpecChips specs={i.specs} />
              {i.description && (
                <p dir="auto" className="line-clamp-3 text-[13px] leading-relaxed whitespace-pre-line text-fg-muted">
                  {i.description}
                </p>
              )}
              <div className="mt-auto flex items-center justify-between gap-3 pt-1">
                <PricePill>
                  <Money amount={i.price} currency={i.currency} />
                </PricePill>
                <Button size="sm" onClick={() => setSelected(i)}>
                  {t("store.buy")}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <StorePurchaseDialog item={selected} viewer={viewer} onClose={() => setSelected(null)} />
    </>
  );
}

/**
 * Order step: where to activate it, then pay. The server re-checks the item,
 * the price, the delivery target and the balance, and charges atomically.
 */
export function StorePurchaseDialog({ item, viewer, onClose }: { item: StoreItemView | null; viewer: Viewer; onClose: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const t = useT();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<StorePurchaseResult | null>(null);
  const [price, setPrice] = useState<number | null>(null);
  const [deliverTo, setDeliverTo] = useState("");
  const [note, setNote] = useState("");
  const [touched, setTouched] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [leaving, setLeaving] = useState(false);
  // One key per purchase attempt (see ReadyMadeOffers): retries can't create a second paid order.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const key = useMemo(() => (item ? newKey() : ""), [item, attempt]);

  const agreedPrice = price ?? item?.price ?? 0;
  const currency = item?.currency ?? "USD";
  const balance = viewer.signedIn ? viewer.balance : 0;
  const insufficient = viewer.signedIn && item !== null && balance < agreedPrice;
  const busy = pending || leaving;
  const mobile = item ? needsMobileNumber(item.category) : false;
  const targetOk = mobile ? normalizePkMobile(deliverTo) !== null : normalizeContact(deliverTo) !== null;
  const changed = result && !result.ok && result.code === "PRICE_CHANGED" ? result.price : undefined;

  function close() {
    if (busy) return;
    setResult(null);
    setPrice(null);
    setDeliverTo("");
    setNote("");
    setTouched(false);
    onClose();
  }

  function confirm() {
    if (!item) return;
    setTouched(true);
    if (!targetOk) return;
    setResult(null);
    startTransition(async () => {
      let r: StorePurchaseResult;
      try {
        r = await purchaseStoreItemAction({ itemId: item.id, price: agreedPrice, deliverTo, note: note.trim() || undefined, idempotencyKey: key });
      } catch {
        setResult({ ok: false, code: "ERROR", message: t("store.lostResponse") });
        return;
      }
      if (r.ok) {
        setLeaving(true);
        router.push(`/services/orders/${r.orderId}?ordered=1`);
        router.refresh();
        return;
      }
      setResult(r);
      if (r.code !== "ERROR") setAttempt((n) => n + 1);
    });
  }

  const next = `/login?next=${encodeURIComponent(pathname)}`;

  return (
    <Modal
      open={item !== null}
      onClose={close}
      title={t("store.confirmTitle")}
      footer={
        viewer.signedIn ? (
          <>
            <Button variant="muted" onClick={close} disabled={busy}>
              {t("common.cancel")}
            </Button>
            <Button
              onClick={confirm}
              loading={busy}
              disabled={busy || insufficient || changed !== undefined || (result !== null && !result.ok && result.code === "UNAVAILABLE")}
            >
              {t("store.payFor", { price: formatPrice(agreedPrice, currency) })}
            </Button>
          </>
        ) : (
          <>
            <ButtonLink href={next} variant="outline">
              {t("nav.login")}
            </ButtonLink>
            <ButtonLink href={`/register?next=${encodeURIComponent(pathname)}`}>{t("rm.createAccount")}</ButtonLink>
          </>
        )
      }
    >
      {item && (
        <div className="space-y-4">
          <div className="flex items-start gap-3">
            <StoreIcon item={item} size={40} />
            <div className="min-w-0">
              <p dir="auto" className="font-semibold">
                {item.title}
              </p>
              <p className="text-[13px] text-fg-muted">
                {t(`store.cat.${item.category}`)}
                {item.network !== "OTHER" && <> · {NETWORK_LABEL[item.network]}</>}
              </p>
            </div>
          </div>
          <SpecChips specs={item.specs} />

          {viewer.signedIn && (
            <div className="space-y-3">
              {mobile ? (
                <Field
                  label={t("store.mobileLabel")}
                  required
                  error={touched && !targetOk ? t("store.mobileError") : undefined}
                  hint={t("store.mobileHint", { network: NETWORK_LABEL[item.network] === "Other" ? "" : NETWORK_LABEL[item.network] })}
                >
                  {(p) => (
                    <Input
                      {...p}
                      value={deliverTo}
                      onChange={(e) => setDeliverTo(e.target.value)}
                      onBlur={() => setTouched(true)}
                      inputMode="tel"
                      autoComplete="tel"
                      maxLength={16}
                      placeholder="03001234567"
                      className="font-mono"
                      dir="ltr"
                    />
                  )}
                </Field>
              ) : (
                <Field label={t("store.contactLabel")} required error={touched && !targetOk ? t("store.contactError") : undefined} hint={t("store.contactHint")}>
                  {(p) => (
                    <Input
                      {...p}
                      value={deliverTo}
                      onChange={(e) => setDeliverTo(e.target.value)}
                      onBlur={() => setTouched(true)}
                      autoComplete="email"
                      maxLength={120}
                      placeholder="you@example.com / 03001234567"
                      dir="ltr"
                    />
                  )}
                </Field>
              )}
              <Field label={t("store.noteLabel")}>{(p) => <Textarea {...p} value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={300} />}</Field>
            </div>
          )}

          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-[15px]">
            <ChargeRows amount={agreedPrice} currency={currency} />
            {viewer.signedIn && (
              <>
                <dt className="text-fg-muted">{t("purchase.yourBalance")}</dt>
                <dd className={insufficient ? "font-semibold text-danger tabular-nums" : "font-medium tabular-nums"}>
                  <Money amount={viewer.balance} currency={viewer.currency} variant="both" />
                </dd>
                {!insufficient && (
                  <>
                    <dt className="text-fg-muted">{t("purchase.after")}</dt>
                    <dd className="font-medium tabular-nums">
                      <Money amount={viewer.balance - agreedPrice} currency={viewer.currency} variant="both" />
                    </dd>
                  </>
                )}
              </>
            )}
          </dl>

          {!viewer.signedIn ? (
            <Alert>{t("store.guest")}</Alert>
          ) : insufficient ? (
            <Alert
              tone="warning"
              title={t("purchase.noFunds")}
              action={
                <ButtonLink href="/profile/top-up" size="sm" variant="outline">
                  {t("nav.addFunds")}
                </ButtonLink>
              }
            >
              {t("store.noFundsBody", { price: formatPrice(agreedPrice, currency), missing: formatPrice(agreedPrice - balance, currency) })}
            </Alert>
          ) : changed !== undefined ? (
            <Alert
              tone="warning"
              title={t("purchase.priceChanged")}
              action={
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setPrice(changed);
                    setResult(null);
                  }}
                >
                  {t("purchase.usePrice", { price: formatPrice(changed, currency) })}
                </Button>
              }
            >
              {t("store.confirmNewPrice")}
            </Alert>
          ) : result && !result.ok ? (
            <Alert tone={result.code === "INSUFFICIENT_FUNDS" || result.code === "UNAVAILABLE" ? "warning" : "error"}>{t.server(result.message)}</Alert>
          ) : (
            <p className="text-[13px] text-fg-muted">{t("store.manualHint")}</p>
          )}
        </div>
      )}
    </Modal>
  );
}
