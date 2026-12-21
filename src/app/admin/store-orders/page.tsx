import type { Metadata } from "next";
import Link from "next/link";
import { StoreOrderReviewForms } from "@/components/admin/AdminForms";
import { AdminTable } from "@/components/admin/AdminTable";
import { StoreIcon } from "@/components/store/StoreVisuals";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/States";
import { formatPrice, formatShortDateTime } from "@/lib/format";
import { adminStoreOrderDeliverAction, adminStoreOrderRejectAction } from "@/server/actions/admin";
import { requireAdminPage } from "@/server/admin/guard";
import { listStoreOrdersAdmin } from "@/server/admin/store";

export const metadata: Metadata = { title: "Service orders" };

const FILTERS = [
  { value: "PENDING", label: "Waiting" },
  { value: "DELIVERED", label: "Delivered" },
  { value: "REJECTED", label: "Rejected" },
  { value: "ALL", label: "All" },
] as const;

/** Services-shop orders: activate each one, then mark it delivered — or reject it, which refunds the wallet. */
export default async function AdminStoreOrdersPage({ searchParams }: PageProps<"/admin/store-orders">) {
  await requireAdminPage("/admin/store-orders");
  const sp = await searchParams;
  const filter = FILTERS.find((f) => f.value === sp.status)?.value ?? "PENDING";
  const orders = await listStoreOrdersAdmin(filter === "ALL" ? {} : { status: filter });

  return (
    <Card>
      <PageHeader
        title="Service orders"
        description="Paid from the customer's wallet. Activate it on the number / email shown, then mark it delivered. Rejecting refunds the full price."
        actions={
          <Link href="/admin/store-services" className="text-sm font-semibold text-primary hover:underline">
            Manage services →
          </Link>
        }
      />
      <nav aria-label="Filter" className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.value}
            href={`/admin/store-orders?status=${f.value}`}
            aria-current={f.value === filter ? "page" : undefined}
            className={
              f.value === filter
                ? "rounded-full bg-primary px-3.5 py-1.5 text-sm font-semibold text-white"
                : "rounded-full border border-line px-3.5 py-1.5 text-sm font-medium text-fg-muted hover:text-fg"
            }
          >
            {f.label}
          </Link>
        ))}
      </nav>
      <AdminTable
        rows={orders}
        rowKey={(o) => o.id}
        empty={<EmptyState compact icon="inbox" title="No orders here" description="New service orders appear here as soon as they are paid." />}
        columns={[
          {
            header: "Order",
            cell: (o) => (
              <span className="inline-flex items-center gap-2">
                <StoreIcon item={o} size={26} className="!rounded-md" />
                <span className="min-w-0">
                  <span className="block max-w-[260px] truncate font-medium">{o.title}</span>
                  <span className="block font-mono text-xs text-fg-muted">{o.reference}</span>
                </span>
              </span>
            ),
          },
          {
            header: "Customer",
            cell: (o) => (
              <Link href={`/admin/users/${o.userId}`} className="hover:text-primary">
                {o.email}
              </Link>
            ),
          },
          {
            header: "Deliver to",
            cell: (o) => (
              <span className="block max-w-[220px]">
                <span className="font-mono font-semibold" dir="ltr">
                  {o.deliverTo}
                </span>
                {o.note && <span className="block truncate text-xs text-fg-muted" title={o.note}>{o.note}</span>}
              </span>
            ),
          },
          { header: "Price", className: "text-end tabular-nums font-medium", cell: (o) => formatPrice(o.price, o.currency) },
          { header: "Ordered", className: "whitespace-nowrap text-fg-muted", desktopOnly: true, cell: (o) => formatShortDateTime(o.createdAt) },
          {
            header: "Status",
            cell: (o) =>
              o.status === "pending" ? (
                <Badge tone="soft">Waiting</Badge>
              ) : o.status === "delivered" ? (
                <Badge tone="success">Delivered</Badge>
              ) : (
                <span title={o.adminNote}>
                  <Badge tone="neutral">Rejected · refunded</Badge>
                </span>
              ),
          },
          {
            header: "Actions",
            cell: (o) =>
              o.status === "pending" ? (
                <StoreOrderReviewForms
                  deliver={adminStoreOrderDeliverAction}
                  reject={adminStoreOrderRejectAction}
                  orderId={o.id}
                  summary={`${o.reference} · ${o.title} · ${formatPrice(o.price, o.currency)} · ${o.deliverTo}`}
                />
              ) : (
                <span className="text-xs text-fg-muted">{o.reviewedAt ? formatShortDateTime(o.reviewedAt) : "—"}</span>
              ),
          },
        ]}
      />
    </Card>
  );
}
