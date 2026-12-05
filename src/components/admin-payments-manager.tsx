"use client";

import { useCallback, useEffect, useState } from "react";
import { appPath } from "@/lib/app-path";

type AdminOrder = {
  id: string;
  email: string;
  name: string;
  productName: string;
  amountIdr: number;
  status: string;
  paidAt: string | null;
  paidLate: boolean;
  project: string;
  pitiPaymentId: string | null;
  pitiFee: number | null;
  pitiNet: number | null;
  reviewReason: string | null;
  createdAt: string;
};

function formatIdr(n: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(n);
}

export function AdminPaymentsManager() {
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const q = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : "";
    const res = await fetch(appPath(`/api/admin/payments${q}`));
    const data = res.ok ? await res.json() : { orders: [] };
    setOrders(data.orders ?? []);
    setLoading(false);
  }, [statusFilter]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mount load
    void load();
  }, [load]);

  async function reconcile(orderId: string) {
    setMessage(null);
    const res = await fetch(
      appPath(`/api/admin/payments/${orderId}/reconcile`),
      { method: "POST" },
    );
    setMessage(res.ok ? `Reconcile ${orderId} OK` : `Gagal reconcile`);
    void load();
  }

  async function grant(orderId: string) {
    const reason = window.prompt("Alasan grant manual (wajib):");
    if (!reason || reason.trim().length < 4) return;
    const res = await fetch(appPath(`/api/admin/payments/${orderId}/grant`), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reason }),
    });
    setMessage(res.ok ? `Grant ${orderId} OK` : `Grant gagal`);
    void load();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block text-[var(--muted)]">Status</span>
          <select
            className="input"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">Semua</option>
            <option value="pending">pending</option>
            <option value="paid">paid</option>
            <option value="expired">expired</option>
            <option value="needs_review">needs_review</option>
            <option value="refunded">refunded</option>
          </select>
        </label>
        <a
          className="btn btn-secondary"
          href={appPath(
            `/api/admin/payments?format=csv${statusFilter ? `&status=${encodeURIComponent(statusFilter)}` : ""}`,
          )}
        >
          Ekspor CSV
        </a>
      </div>
      {message ? (
        <p className="text-sm text-[var(--muted)]">{message}</p>
      ) : null}
      {loading ? (
        <p className="text-sm text-[var(--muted)]">Memuat…</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[var(--line)]">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-black/5 text-xs uppercase tracking-wide text-[var(--muted)]">
              <tr>
                <th className="px-3 py-2">Order</th>
                <th className="px-3 py-2">Siswa</th>
                <th className="px-3 py-2">Produk</th>
                <th className="px-3 py-2">Nominal</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">piti</th>
                <th className="px-3 py-2">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id} className="border-t border-[var(--line)]">
                  <td className="px-3 py-2 font-mono text-xs">{o.id}</td>
                  <td className="px-3 py-2">
                    <div>{o.name}</div>
                    <div className="text-xs text-[var(--muted)]">{o.email}</div>
                  </td>
                  <td className="px-3 py-2">{o.productName}</td>
                  <td className="px-3 py-2">{formatIdr(o.amountIdr)}</td>
                  <td className="px-3 py-2">
                    {o.status}
                    {o.paidLate ? " (late)" : ""}
                    {o.reviewReason ? (
                      <div className="text-xs text-red-700">{o.reviewReason}</div>
                    ) : null}
                  </td>
                  <td className="px-3 py-2 text-xs">
                    {o.pitiPaymentId ?? "—"}
                    {o.pitiNet != null ? (
                      <div>net {formatIdr(o.pitiNet)}</div>
                    ) : null}
                  </td>
                  <td className="px-3 py-2">
                    <div className="flex flex-col gap-1">
                      <button
                        type="button"
                        className="text-xs text-[var(--accent)] underline"
                        onClick={() => void reconcile(o.id)}
                      >
                        Reconcile
                      </button>
                      <button
                        type="button"
                        className="text-xs text-[var(--accent)] underline"
                        onClick={() => void grant(o.id)}
                      >
                        Grant manual
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}