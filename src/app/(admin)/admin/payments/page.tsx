import { AdminPaymentsManager } from "@/components/admin-payments-manager";
import { PageHeader } from "@/components/page-header";

export default function AdminPaymentsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Pembayaran piti"
        description="Order VIP lewat piti (proyek osn-ai). Trakteer tetap tercatat terpisah di trakteer_payments."
      />
      <AdminPaymentsManager />
    </div>
  );
}