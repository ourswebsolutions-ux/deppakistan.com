import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Money } from "@/components/currency/DisplayCurrency";
import { Icon } from "@/components/icons";
import { NETWORK_LABEL, StoreIcon, StoreStatusBadge } from "@/components/store/StoreVisuals";
import { Alert } from "@/components/ui/Alert";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { CopyButton } from "@/components/ui/CopyButton";
import { DateTime } from "@/components/ui/DateTime";
import { PageContainer } from "@/components/ui/PageContainer";
import { requireUser } from "@/server/auth/session";
import { readyMadeContact } from "@/server/services/ready-made.service";
import { getStoreOrder } from "@/server/services/store.service";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getT())("store.order"), robots: { index: false } };
}

/** A services-shop order: its status, where it is delivered, and WhatsApp help. Only the buyer can open it. */
export default async function StoreOrderPage({ params, searchParams }: PageProps<"/services/orders/[id]">) {
  const { id } = await params;
  const user = await requireUser(`/services/orders/${id}`);
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [order, contact, sp, t] = await Promise.all([getStoreOrder(user.id, id), readyMadeContact(), searchParams, getT()]);
  if (!order) notFound();
  const justOrdered = sp.ordered === "1" && order.status === "pending";
  const wa = `https://wa.me/${contact.whatsappDigits}?text=${encodeURIComponent(
    [t("store.waText", { reference: order.reference, title: order.title }), `${t("common.email")}: ${user.email}`].join("\n"),
  )}`;
  const title =
    order.status === "delivered" ? t("store.deliveredTitle") : order.status === "rejected" ? t("store.rejectedTitle") : justOrdered ? t("store.ordered") : t("store.order");
  const lead = order.status === "delivered" ? t("store.deliveredBody") : order.status === "rejected" ? t("store.rejectedBody") : t("store.placed");

  return (
    <PageContainer size="form" className="max-w-[720px] space-y-4">
      <Card className="sm:!p-8">
        <Breadcrumbs items={[{ label: t("nav.services"), href: "/services" }, { label: order.reference }]} className="mb-3" />
        <div className="flex flex-col items-center gap-3 text-center">
          <span
            className={
              order.status === "rejected"
                ? "flex size-16 items-center justify-center rounded-full bg-surface-muted text-fg-muted"
                : order.status === "delivered"
                  ? "flex size-16 items-center justify-center rounded-full bg-success-tint text-success"
                  : "flex size-16 items-center justify-center rounded-full bg-primary-tint text-primary"
            }
            aria-hidden="true"
          >
            <Icon name={order.status === "rejected" ? "refresh" : order.status === "delivered" ? "checkCircle" : "history"} size={32} />
          </span>
          <div>
            <h1 className="text-2xl font-semibold sm:text-[28px]">{title}</h1>
            <p className="mt-1 text-[15px] text-fg-muted">{lead}</p>
          </div>
        </div>

        {order.adminNote && (
          <Alert tone={order.status === "rejected" ? "warning" : "success"} title={t("store.adminNote")} className="mt-6">
            <span dir="auto" className="whitespace-pre-line">
              {order.adminNote}
            </span>
          </Alert>
        )}

        <dl className="mt-6 grid grid-cols-1 gap-x-6 gap-y-3 rounded-xl bg-surface-muted p-4 text-[15px] sm:grid-cols-[160px_minmax(0,1fr)]">
          <dt className="text-fg-muted">{t("store.reference")}</dt>
          <dd className="-mt-2 inline-flex items-center gap-1 font-mono font-semibold sm:mt-0">
            <bdi>{order.reference}</bdi>
            <CopyButton value={order.reference} label={t("store.copyReference")} className="size-6" />
          </dd>
          <dt className="text-fg-muted">{t("common.service")}</dt>
          <dd className="-mt-2 inline-flex items-center gap-2 sm:mt-0">
            <StoreIcon item={order} size={22} className="!rounded-md" />
            <bdi>{order.title}</bdi>
          </dd>
          <dt className="text-fg-muted">{t("store.category")}</dt>
          <dd className="-mt-2 sm:mt-0">
            {t(`store.cat.${order.category}`)}
            {order.network !== "OTHER" && <> · {NETWORK_LABEL[order.network]}</>}
          </dd>
          <dt className="text-fg-muted">{t("store.deliverTo")}</dt>
          <dd className="-mt-2 font-mono sm:mt-0" dir="ltr">
            {order.deliverTo}
          </dd>
          <dt className="text-fg-muted">{t("store.pricePaid")}</dt>
          <dd className="-mt-2 sm:mt-0">
            <Money amount={order.price} currency={order.currency} variant="both" className="font-medium tabular-nums" />
          </dd>
          <dt className="text-fg-muted">{t("common.status")}</dt>
          <dd className="-mt-2 sm:mt-0">
            <StoreStatusBadge status={order.status} label={t(`store.status.${order.status}`)} />
          </dd>
          <dt className="text-fg-muted">{t("store.orderedAt")}</dt>
          <dd className="-mt-2 sm:mt-0">
            <DateTime iso={order.createdAt} />
          </dd>
          {order.note && (
            <>
              <dt className="text-fg-muted">{t("store.noteLabel")}</dt>
              <dd dir="auto" className="-mt-2 whitespace-pre-line sm:mt-0">
                {order.note}
              </dd>
            </>
          )}
        </dl>

        <div className="mt-6 rounded-xl border border-[#25d366]/40 bg-[#25d366]/10 p-5 text-center">
          <p className="text-sm text-fg-muted">{t("store.questions")}</p>
          <p className="mt-2 text-xl font-bold tracking-wide tabular-nums">
            <span dir="ltr">{contact.whatsapp}</span>
          </p>
          <ButtonLink href={wa} target="_blank" rel="noopener noreferrer" className="mt-3 !bg-[#25d366] hover:!bg-[#1ebe5a]">
            <Icon name="message" size={18} /> {t("wa.contact")}
          </ButtonLink>
        </div>

        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <ButtonLink href="/services" variant="outline">
            {t("store.back")}
          </ButtonLink>
          <ButtonLink href="/profile/history" variant="muted">
            {t("nav.balanceHistory")}
          </ButtonLink>
        </div>
      </Card>
    </PageContainer>
  );
}
