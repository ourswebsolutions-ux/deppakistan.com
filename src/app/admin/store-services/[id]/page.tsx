import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StoreItemForm } from "@/components/admin/AdminForms";
import { Breadcrumbs } from "@/components/ui/Breadcrumbs";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { toDecimalString } from "@/lib/money";
import { adminStoreItemUpdateAction } from "@/server/actions/admin";
import { requireAdminPage } from "@/server/admin/guard";
import { getStoreItemAdmin } from "@/server/admin/store";

export const metadata: Metadata = { title: "Edit service" };

export default async function AdminStoreServiceEditPage({ params }: PageProps<"/admin/store-services/[id]">) {
  const { id } = await params;
  await requireAdminPage(`/admin/store-services/${id}`);
  if (!/^\d{1,9}$/.test(id)) notFound();
  const item = await getStoreItemAdmin(Number(id));
  if (!item) notFound();

  return (
    <Card>
      <Breadcrumbs items={[{ label: "Services shop", href: "/admin/store-services" }, { label: item.title }]} className="mb-3" />
      <PageHeader title="Edit service" description={`${item.orders} order(s). Changing the price never changes orders already paid.`} />
      <StoreItemForm
        action={adminStoreItemUpdateAction}
        currency={item.currency}
        submitLabel="Save changes"
        initial={{
          id: item.id,
          title: item.title,
          category: item.category,
          network: item.network,
          description: item.description,
          volume: item.specs.volume ?? "",
          minutes: item.specs.minutes ?? "",
          otherMins: item.specs.otherMins ?? "",
          sms: item.specs.sms ?? "",
          validity: item.specs.validity ?? "",
          iconUrl: item.iconUrl ?? "",
          price: toDecimalString(item.price).replace(/\.?0+$/, ""),
          sortOrder: String(item.sortOrder),
          isActive: item.isActive,
        }}
      />
    </Card>
  );
}
