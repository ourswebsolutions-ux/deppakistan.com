import type { Metadata } from "next";
import Link from "next/link";
import { ActionButton, StoreItemForm } from "@/components/admin/AdminForms";
import { AdminTable } from "@/components/admin/AdminTable";
import { NETWORK_LABEL, StoreIcon } from "@/components/store/StoreVisuals";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/States";
import { formatPrice } from "@/lib/format";
import { adminStoreItemCreateAction, adminStoreItemDeleteAction, adminStoreItemToggleAction } from "@/server/actions/admin";
import { requireAdminPage } from "@/server/admin/guard";
import { countPendingStoreOrders, listStoreItemsAdmin } from "@/server/admin/store";
import { platformCurrency } from "@/server/services/currency";

export const metadata: Metadata = { title: "Services shop" };

const CATEGORY: Record<string, string> = { DATA_PACKAGE: "Data package", CALL_PACKAGE: "Call package", DIGITAL_SERVICE: "Digital service", AI_TOOL: "AI tool" };

/** The services sold on /services: packages, digital services and AI tools at admin-set prices. */
export default async function AdminStoreServicesPage() {
  await requireAdminPage("/admin/store-services");
  const [items, pending] = await Promise.all([listStoreItemsAdmin(), countPendingStoreOrders()]);
  const currency = platformCurrency().code;

  return (
    <>
      <Card>
        <PageHeader
          title="Services shop"
          description={`Packages, digital services and AI tools sold on /services, paid from the wallet and delivered by your team. ${pending} order(s) waiting.`}
          actions={
            <Link href="/admin/store-orders" className="inline-flex h-9 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-hover">
              Orders{pending > 0 ? ` (${pending})` : ""}
            </Link>
          }
        />
        <StoreItemForm
          action={adminStoreItemCreateAction}
          currency={currency}
          submitLabel="Add service"
          initial={{ title: "", category: "DIGITAL_SERVICE", network: "OTHER", description: "", volume: "", minutes: "", otherMins: "", sms: "", validity: "", iconUrl: "", price: "", sortOrder: "100", isActive: true }}
        />
      </Card>
      <Card>
        <PageHeader as="h2" title="Services" description={`${items.length} configured · ${items.filter((i) => i.isActive).length} on sale`} />
        <AdminTable
          rows={items}
          rowKey={(i) => String(i.id)}
          empty={<EmptyState compact icon="box" title="No services yet" description="Add one above, or run npm run db:seed:store to import the default list." />}
          columns={[
            {
              header: "Service",
              cell: (i) => (
                <Link href={`/admin/store-services/${i.id}`} className="inline-flex items-center gap-2 font-medium hover:text-primary">
                  <StoreIcon item={i} size={26} className="!rounded-md" />
                  <span className="max-w-[320px] truncate">{i.title}</span>
                </Link>
              ),
            },
            { header: "Category", cell: (i) => `${CATEGORY[i.category]}${i.network !== "OTHER" ? ` · ${NETWORK_LABEL[i.network]}` : ""}` },
            { header: "Price", className: "text-end tabular-nums font-medium", cell: (i) => formatPrice(i.price, i.currency) },
            { header: "Orders", className: "text-end tabular-nums", desktopOnly: true, cell: (i) => i.orders.toLocaleString("en-US") },
            { header: "Sort", className: "text-end tabular-nums text-fg-muted", desktopOnly: true, cell: (i) => i.sortOrder },
            { header: "Status", cell: (i) => (i.isActive ? <Badge tone="success">On sale</Badge> : <Badge tone="neutral">Hidden</Badge>) },
            {
              header: "Actions",
              cell: (i) => (
                <span className="inline-flex flex-wrap justify-end gap-1.5">
                  <Link
                    href={`/admin/store-services/${i.id}`}
                    className="inline-flex h-7 items-center rounded-md px-2.5 text-xs font-semibold text-primary ring-1 ring-primary hover:bg-primary-tint"
                  >
                    Edit
                  </Link>
                  <ActionButton
                    action={adminStoreItemToggleAction}
                    fields={{ id: String(i.id), active: String(!i.isActive) }}
                    label={i.isActive ? "Hide" : "Show"}
                    tone={i.isActive ? "outline" : "primary"}
                    size="xs"
                  />
                  <ActionButton
                    action={adminStoreItemDeleteAction}
                    fields={{ id: String(i.id) }}
                    label="Delete"
                    tone="danger"
                    size="xs"
                    confirm={{ title: "Delete this service?", body: `"${i.title}" is removed from the shop. Existing orders keep their details. The deletion is audited.`, cta: "Delete service" }}
                  />
                </span>
              ),
            },
          ]}
        />
      </Card>
    </>
  );
}
