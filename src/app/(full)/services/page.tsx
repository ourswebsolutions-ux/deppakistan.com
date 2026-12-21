import type { Metadata } from "next";
import Link from "next/link";
import { Money } from "@/components/currency/DisplayCurrency";
import { Icon } from "@/components/icons";
import { StoreCatalog } from "@/components/store/StoreCatalog";
import { StoreIcon, StoreStatusBadge } from "@/components/store/StoreVisuals";
import { ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { DateTime } from "@/components/ui/DateTime";
import { PageContainer } from "@/components/ui/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { getCurrentUser } from "@/server/auth/session";
import { getViewer } from "@/server/services/account.service";
import { listStoreItems, listStoreOrders } from "@/server/services/store.service";
import { getT } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: t("nav.services"), description: t("store.metaDescription") };
}

/**
 * Services shop: data / call packages, digital services and AI tools at fixed
 * admin-set prices, paid from the wallet and delivered manually.
 */
export default async function ServicesPage({ searchParams }: PageProps<"/services">) {
  const [user, t, sp] = await Promise.all([getCurrentUser(), getT(), searchParams]);
  const [items, viewer, orders] = await Promise.all([listStoreItems(), getViewer(), user ? listStoreOrders(user.id, 5) : []]);
  const initialTab = typeof sp.category === "string" ? sp.category.toUpperCase() : undefined;

  return (
    <PageContainer className="space-y-4">
      <Card className="sm:!p-8">
        <PageHeader
          title={t("nav.services")}
          description={t("store.intro")}
          actions={
            viewer.signedIn ? (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface-muted py-1 pe-1 ps-3">
                <span className="text-sm text-fg-muted">{t("common.balance")}</span>
                <span className="font-semibold tabular-nums">
                  <Money amount={viewer.balance} currency={viewer.currency} variant="both" />
                </span>
                <ButtonLink href="/profile/top-up" size="sm" variant="soft">
                  <Icon name="plus" size={16} /> {t("nav.topUp")}
                </ButtonLink>
              </div>
            ) : (
              <ButtonLink href="/login?next=%2Fservices" size="sm" variant="outline">
                {t("store.loginToBuy")}
              </ButtonLink>
            )
          }
        />
        <StoreCatalog items={items} viewer={viewer} initialTab={initialTab} />
      </Card>

      {orders.length > 0 && (
        <Card className="sm:!p-8">
          <PageHeader as="h2" title={t("store.yourOrders")} description={t("store.yourOrdersHint")} />
          <ul className="divide-y divide-line">
            {orders.map((o) => (
              <li key={o.id}>
                <Link href={`/services/orders/${o.id}`} className="flex items-center gap-3 py-3 hover:text-primary">
                  <StoreIcon item={o} size={32} />
                  <span className="min-w-0 flex-1">
                    <span dir="auto" className="line-clamp-2 block font-medium">
                      {o.title}
                    </span>
                    <span className="block text-[13px] text-fg-muted">
                      <bdi className="font-mono">{o.reference}</bdi> · <DateTime iso={o.createdAt} short />
                    </span>
                  </span>
                  <StoreStatusBadge status={o.status} label={t(`store.status.${o.status}`)} />
                  <Money amount={o.price} currency={o.currency} variant="stack" className="items-end font-medium tabular-nums" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </PageContainer>
  );
}
