"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Icon } from "@/components/icons";
import { Alert } from "@/components/ui/Alert";
import { Button, ButtonLink } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/CopyButton";
import { Field, Input, Textarea } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { cn } from "@/lib/cn";
import { formatPrice } from "@/lib/format";
import { MONEY_SCALE, parseAmount } from "@/lib/money";
import { whatsappHref } from "@/lib/whatsapp";
import { createManualTopUpAction } from "@/server/actions/payments";
import type { TopUpResult } from "@/server/services/payment.service";
import type { ManualPaymentDetails, TopUpOptions } from "@/types/account";
import { useT } from "@/i18n/client";
import { ConvertedAmount, Money } from "@/components/currency/DisplayCurrency";

const METHODS = [
  { id: "easypaisa", label: "Easypaisa" },
  { id: "jazzcash", label: "JazzCash" },
  { id: "bank", label: "Bank transfer" },
  { id: "binance", label: "Binance Pay" },
] as const;
type Method = (typeof METHODS)[number]["id"];

/** Methods the admin has filled in details for (bank / Binance are optional). */
function offeredMethods(details: ManualPaymentDetails | null) {
  return METHODS.filter((m) => (m.id === "bank" ? !!details?.iban : m.id === "binance" ? !!details?.binanceId : true));
}

function newKey(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The receiving accounts (Easypaisa, bank, Binance Pay), with copy buttons. */
export function PaymentAccount({ details }: { details: ManualPaymentDetails }) {
  const t = useT();
  const box = "rounded-xl border border-accent/40 bg-accent-tint p-4";
  const heading = "text-xs font-semibold tracking-wide text-accent uppercase";
  const grid = "mt-2 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-2";
  const value = "flex min-w-0 items-center gap-1.5 font-mono font-semibold tabular-nums";
  return (
    <div className="space-y-3">
      <div className={box}>
        <p className={heading}>Easypaisa / JazzCash</p>
        <dl className={grid}>
          <dt className="text-sm text-fg-muted">{t("topup.accountName")}</dt>
          <dd className="text-lg font-semibold">{details.accountName}</dd>
          <dt className="text-sm text-fg-muted">{t("common.number")}</dt>
          <dd className={cn(value, "text-lg")}>
            <bdi>{details.accountNumber}</bdi>
            <CopyButton value={details.accountNumber.replace(/\s/g, "")} label={t("topup.copyAccount")} className="size-8" />
          </dd>
        </dl>
      </div>

      {details.iban && (
        <div className={box}>
          <p className={heading}>{t("topup.bankTitle")}</p>
          <dl className={grid}>
            {details.bankName && (
              <>
                <dt className="text-sm text-fg-muted">{t("topup.bankName")}</dt>
                <dd className="font-semibold">{details.bankName}</dd>
              </>
            )}
            {details.bankAccountTitle && (
              <>
                <dt className="text-sm text-fg-muted">{t("topup.accountName")}</dt>
                <dd className="font-semibold break-words">{details.bankAccountTitle}</dd>
              </>
            )}
            <dt className="text-sm text-fg-muted">{t("topup.iban")}</dt>
            <dd className={value}>
              <bdi className="break-all">{details.iban}</bdi>
              <CopyButton value={details.iban.replace(/\s/g, "")} label={t("topup.copyIban")} className="size-8 shrink-0" />
            </dd>
          </dl>
        </div>
      )}

      {details.binanceId && (
        <div className={box}>
          <p className={heading}>{t("topup.binanceTitle")}</p>
          <div className="mt-2 space-y-3">
            <dl className={cn(grid, "mt-0")}>
              {details.binanceName && (
                <>
                  <dt className="text-sm text-fg-muted">{t("topup.accountName")}</dt>
                  <dd className="font-semibold">{details.binanceName}</dd>
                </>
              )}
              <dt className="text-sm text-fg-muted">{t("topup.binanceId")}</dt>
              <dd className={cn(value, "text-lg")}>
                <bdi>{details.binanceId}</bdi>
                <CopyButton value={details.binanceId.replace(/\s/g, "")} label={t("topup.copyBinanceId")} className="size-8" />
              </dd>
            </dl>
            <figure className="mx-auto w-fit text-center">
              {/* eslint-disable-next-line @next/next/no-img-element -- static QR, must stay pixel-exact */}
              <img src="/payments/binance-qr.png" alt={`${t("topup.binanceTitle")} QR · ${details.binanceId}`} width={176} height={176} className="size-44 rounded-lg border border-line bg-white p-1.5" />
              <figcaption className="mt-1 max-w-44 text-xs text-fg-muted">{t("topup.binanceScan")}</figcaption>
            </figure>
          </div>
        </div>
      )}
    </div>
  );
}

/** How manual top-ups work, with the WhatsApp help action. Opens on the first visit per session. */
export function ManualPaymentHelp({ details, email, autoOpen = true }: { details: ManualPaymentDetails; email: string; autoOpen?: boolean }) {
  const [open, setOpen] = useState(false);
  const tr = useT();
  useEffect(() => {
    if (!autoOpen) return;
    try {
      if (window.sessionStorage.getItem("topup-help-seen")) return;
      window.sessionStorage.setItem("topup-help-seen", "1");
    } catch {
      /* storage unavailable: still show it */
    }
    const timer = window.setTimeout(() => setOpen(true), 0);
    return () => window.clearTimeout(timer);
  }, [autoOpen]);
  const wa = whatsappHref(details, { email }, tr);

  return (
    <>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        <Icon name="alert" size={16} /> {tr("topup.howTo")}
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={tr("topup.howToTitle")}
        footer={
          <>
            {wa && (
              <ButtonLink href={wa} target="_blank" rel="noopener noreferrer" className="!bg-[#25d366] hover:!bg-[#1ebe5a]">
                <Icon name="message" size={18} /> {tr("wa.contact")}
              </ButtonLink>
            )}
            <Button variant="muted" onClick={() => setOpen(false)}>
              {tr("topup.gotIt")}
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-[15px]">
          <PaymentAccount details={details} />
          <ol className="list-decimal space-y-1.5 ps-5">
            <li>{tr("topup.how1")}</li>
            <li>{tr("topup.how2")}</li>
            <li>{tr("topup.how3")}</li>
            <li>
              {tr("topup.how4")}
              {details.whatsapp ? (
                <>
                  {" "}
                  (<bdi>{details.whatsapp}</bdi>)
                </>
              ) : null}
            </li>
            <li>{tr("topup.how5")}</li>
            <li>{tr("topup.how6")}</li>
          </ol>
          <Alert tone="info">{tr("topup.notInstant")}</Alert>
          {details.note && <p className="text-sm text-fg-muted">{details.note}</p>}
        </div>
      </Modal>
    </>
  );
}

/**
 * Manual top-up request: amount, method, transaction ID and an optional
 * note. Submitting only records the request — nothing is credited until an
 * administrator approves it.
 */
export function ManualTopUpForm({ options, balance }: { options: TopUpOptions; balance: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [amountInput, setAmountInput] = useState("");
  const [method, setMethod] = useState<Method>("easypaisa");
  const [transactionId, setTransactionId] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [key, setKey] = useState(newKey);
  const t = useT();

  const amount = amountInput.trim() ? parseAmount(amountInput.trim().replace(",", ".")) : null;
  const amountError =
    !amountInput.trim()
      ? null
      : amount === null || amount % (MONEY_SCALE / 100) !== 0
        ? t("srv.pay.amountFormat")
        : amount < options.min || amount > options.max
          ? t("topup.amountBetween", { min: formatPrice(options.min, options.currency), max: formatPrice(options.max, options.currency) })
          : null;
  const tidOk = /^[A-Za-z0-9-]{6,40}$/.test(transactionId.trim().replace(/\s+/g, ""));
  const ready = amount !== null && !amountError && tidOk;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setError(null);
    startTransition(async () => {
      let r: TopUpResult;
      try {
        r = await createManualTopUpAction({ amount: amountInput.trim(), method, transactionId, note: note.trim() || undefined, idempotencyKey: key });
      } catch {
        // Unknown outcome: keep the key so resubmitting can't create a duplicate request.
        setError(t("topup.unreachable"));
        return;
      }
      if (!r.ok) {
        setError(t.server(r.message));
        setKey(newKey());
        return;
      }
      router.push(`/profile/top-up/${r.payment.id}?submitted=1`);
    });
  }

  return (
    <form onSubmit={submit} className="space-y-5" aria-label={t("topup.formLabel")}>
      <Field
        label={t("topup.amount", { currency: options.currency })}
        required
        error={amountError ?? undefined}
        hint={t("topup.amountHint", { min: formatPrice(options.min, options.currency), max: formatPrice(options.max, options.currency) })}
      >
        {(p) => (
          <Input {...p} value={amountInput} onChange={(e) => setAmountInput(e.target.value)} inputMode="decimal" autoComplete="off" name="amount" placeholder={t("topup.amountPlaceholder")} className="text-lg font-semibold tabular-nums" />
        )}
      </Field>
      <ConvertedAmount amount={amountError ? null : amount} currency={options.currency} className="-mt-3" />

      <fieldset>
        <legend className="mb-2 text-sm font-medium">{t("topup.paidWith")}</legend>
        <div className="grid grid-cols-2 gap-2">
          {offeredMethods(options.manual).map((m) => (
            <label
              key={m.id}
              className={cn(
                "flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2.5 font-medium transition-colors",
                method === m.id ? "border-primary bg-primary-tint/60 text-primary" : "border-line hover:border-primary-tint-border",
              )}
            >
              <input type="radio" name="method" value={m.id} checked={method === m.id} onChange={() => setMethod(m.id)} className="sr-only" />
              {m.label}
              <span aria-hidden="true" className={cn("flex size-5 items-center justify-center rounded-full border-2", method === m.id ? "border-primary" : "border-line")}>
                {method === m.id && <span className="size-2.5 rounded-full bg-primary" />}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <Field
        label={t("topup.tid")}
        required
        error={transactionId && !tidOk ? t("topup.tidError") : undefined}
        hint={t("topup.tidHint")}
      >
        {(p) => <Input {...p} value={transactionId} onChange={(e) => setTransactionId(e.target.value)} name="transactionId" autoComplete="off" maxLength={60} placeholder={t("topup.tidPlaceholder")} className="font-mono" dir="ltr" />}
      </Field>

      <Field label={t("topup.note")} hint={t("topup.noteHint")}>
        {(p) => <Textarea {...p} value={note} onChange={(e) => setNote(e.target.value)} name="note" rows={2} maxLength={300} />}
      </Field>

      {amount !== null && !amountError && (
        <p className="rounded-lg bg-surface-muted px-4 py-3 text-sm">
          {t("topup.afterApproval")} <Money amount={balance + amount} currency={options.currency} variant="both" className="font-bold tabular-nums" />
        </p>
      )}
      {error && <Alert tone="error">{error}</Alert>}

      <div className="flex flex-col-reverse items-stretch gap-3 sm:flex-row sm:items-center">
        <p className="flex-1 text-[13px] text-fg-muted">{t("topup.manualNote")}</p>
        <Button type="submit" size="lg" loading={pending} disabled={pending || !ready}>
          {t("topup.submit")}
        </Button>
      </div>
    </form>
  );
}
