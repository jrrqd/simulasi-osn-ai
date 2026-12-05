"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { appPath } from "@/lib/app-path";

type PaymentProduct = {
  code: string;
  name: string;
  amountIdr: number;
  vipDays: number;
  description: string;
};

type UpgradeStatus = {
  userType: string;
  userTypeLabel: string;
  isAdmin: boolean;
  vipExpiresAt: string | null;
  quota: {
    used: number;
    limit: number | null;
    remaining: number | null;
    gated: boolean;
  };
  payments: {
    enabled: boolean;
    products: PaymentProduct[];
  };
};

type OrderRow = {
  id: string;
  productName: string;
  amountIdr: number;
  status: string;
  createdAt: string;
};

function formatIdr(n: number) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(n);
}

function parentShareText(checkoutUrl: string, productName: string) {
  return encodeURIComponent(
    `Halo, ini link pembayaran ${productName} untuk Simulasi OSN AI (VIP latihan OSN): ${checkoutUrl}`,
  );
}

export function SettingsUpgradeClient({
  userEmail,
}: {
  userEmail: string;
}) {
  const searchParams = useSearchParams();
  const orderFromUrl = searchParams.get("order");

  const [status, setStatus] = useState<UpgradeStatus | null>(null);
  const [history, setHistory] = useState<OrderRow[]>([]);
  const [selectedCode, setSelectedCode] = useState("vip_30");
  const [guardianAck, setGuardianAck] = useState(false);
  const [payerEmail, setPayerEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [pollNote, setPollNote] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const products = status?.payments.products ?? [];
  const paymentsEnabled = status?.payments.enabled ?? false;
  const selectedProduct =
    products.find((p) => p.code === selectedCode) ?? products[0];

  const reload = useCallback(async () => {
    const [quotaRes, histRes] = await Promise.all([
      fetch(appPath("/api/ai/assistant-quota")),
      fetch(appPath("/api/payments/orders")),
    ]);
    if (quotaRes.ok) {
      const data = (await quotaRes.json()) as UpgradeStatus;
      setStatus(data);
      if (data.payments.products.length && !selectedCode) {
        setSelectedCode(data.payments.products[0]!.code);
      }
    }
    if (histRes.ok) {
      const data = (await histRes.json()) as { orders: OrderRow[] };
      setHistory(data.orders ?? []);
    }
  }, [selectedCode]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mount load
    void reload();
  }, [reload]);

  const pollingOrderId = orderFromUrl ?? activeOrderId;

  useEffect(() => {
    if (!pollingOrderId) return;
    let ticks = 0;
    const maxTicks = 20;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- start poll session
    setPollNote("Memeriksa status pembayaran…");
    const timer = setInterval(() => {
      ticks += 1;
      void fetch(appPath(`/api/payments/orders/${pollingOrderId}`))
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          const st = data?.order?.status as string | undefined;
          if (st === "paid") {
            setPollNote("Pembayaran berhasil — VIP aktif.");
            clearInterval(timer);
            void reload();
          } else if (ticks >= maxTicks) {
            setPollNote(
              "Pembayaran sedang diproses. Refresh halaman ini dalam beberapa menit.",
            );
            clearInterval(timer);
          }
        })
        .catch(() => undefined);
    }, 3000);
    return () => clearInterval(timer);
  }, [pollingOrderId, reload]);

  async function createOrder() {
    if (!selectedProduct) return;
    if (!guardianAck) {
      setError("Centang persetujuan orang tua/wali terlebih dahulu.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(appPath("/api/payments/orders"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productCode: selectedProduct.code,
          guardianAcknowledged: true,
          payerEmail: payerEmail.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(typeof data.error === "string" ? data.error : "Gagal membuat order");
        return;
      }
      setCheckoutUrl(data.checkoutUrl as string);
      setActiveOrderId(data.orderId as string);
      void reload();
    } finally {
      setBusy(false);
    }
  }

  async function copyCheckoutLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  const vipUntil = status?.vipExpiresAt
    ? new Date(status.vipExpiresAt).toLocaleString("id-ID", {
        timeZone: "Asia/Jakarta",
        dateStyle: "long",
        timeStyle: "short",
      })
    : null;
  const alreadyVip = status?.userType === "vip" && !status?.isAdmin;

  const benefits = useMemo(
    () => [
      {
        label: "Asisten AI",
        description: "Tanpa batas kuota chat harian.",
      },
      {
        label: "Generate simulasi",
        description: "Tanpa batas 1×/hari untuk akun gratis.",
      },
      {
        label: "Aktivasi otomatis",
        description: "VIP aktif setelah pembayaran berhasil dikonfirmasi.",
      },
    ],
    [],
  );

  return (
    <div className="space-y-6">
      <div className="panel space-y-4 rounded-3xl p-5">
        <div>
          <h2 className="display text-2xl">Status akun</h2>
          <p className="mt-2 text-sm text-[var(--muted)]">
            Jenis akun dan sisa kuota asisten AI hari ini.
          </p>
        </div>

        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent)]">
            Jenis akun
          </p>
          <p className="text-lg font-semibold text-[var(--ink)]">
            {status?.userTypeLabel ?? "…"}
          </p>
          {vipUntil ? (
            <p className="text-sm text-[var(--muted)]">
              VIP sampai <strong>{vipUntil} WIB</strong>
            </p>
          ) : null}
        </div>

        {status?.quota.gated && status.quota.limit != null ? (
          <p className="text-sm text-[var(--muted)]">
            Kuota asisten hari ini: {status.quota.used}/{status.quota.limit}
            {status.quota.remaining != null
              ? ` · sisa ${status.quota.remaining}`
              : ""}
            . Reset 00:00 WIB.
          </p>
        ) : status ? (
          <p className="text-sm text-[var(--muted)]">
            Asisten AI tanpa batas kuota harian
            {status.isAdmin ? " (admin)" : ""}.
          </p>
        ) : (
          <p className="text-sm text-[var(--muted)]">Memuat…</p>
        )}
      </div>

      <div className="panel space-y-4 rounded-3xl p-5">
        <div>
          <h2 className="display text-2xl">Upgrade VIP</h2>
          <p className="mt-2 text-sm text-[var(--muted)]">
            Pembayaran aman lewat halaman piti (QRIS / virtual account). Perpanjangan
            menambah hari dari masa aktif yang masih berlaku.
          </p>
        </div>

        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent)]">
            Yang didapat
          </p>
          <ul className="space-y-2">
            {benefits.map((b) => (
              <li
                key={b.label}
                className="flex items-start justify-between gap-3 border-b border-[var(--line)] pb-2 last:border-0 last:pb-0"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[var(--ink)]">
                    {b.label}
                  </p>
                  <p className="text-xs text-[var(--muted)]">{b.description}</p>
                </div>
                <span className="shrink-0 rounded-full bg-[rgba(15,110,86,0.12)] px-2.5 py-0.5 text-xs font-semibold text-[var(--accent)]">
                  VIP
                </span>
              </li>
            ))}
          </ul>
        </div>

        {!paymentsEnabled ? (
          <p className="text-sm text-[var(--muted)]">
            Pembayaran online belum aktif untuk akun ini. Hubungi admin jika kamu
            membutuhkan akses uji.
          </p>
        ) : (
          <>
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--accent)]">
                Pilih paket
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {products.map((p) => (
                  <button
                    key={p.code}
                    type="button"
                    className={`rounded-2xl border px-4 py-3 text-left ${
                      selectedCode === p.code
                        ? "border-[var(--accent)] bg-[rgba(15,110,86,0.08)]"
                        : "border-[var(--line)]"
                    }`}
                    onClick={() => setSelectedCode(p.code)}
                  >
                    <p className="font-semibold text-[var(--ink)]">{p.name}</p>
                    <p className="text-sm text-[var(--muted)]">
                      {formatIdr(p.amountIdr)} · {p.vipDays} hari
                    </p>
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      {p.description}
                    </p>
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-start gap-2 text-sm text-[var(--muted)]">
              <input
                type="checkbox"
                className="mt-1"
                checked={guardianAck}
                onChange={(e) => setGuardianAck(e.target.checked)}
              />
              <span>
                Saya orang tua/wali, atau sudah mendapat izin orang tua/wali untuk
                pembayaran ini.
              </span>
            </label>

            <label className="block text-sm">
              <span className="text-[var(--muted)]">
                Email orang tua/wali (opsional, untuk struk)
              </span>
              <input
                className="input mt-1 w-full"
                type="email"
                placeholder={userEmail}
                value={payerEmail}
                onChange={(e) => setPayerEmail(e.target.value)}
              />
            </label>

            {error ? (
              <p className="text-sm text-red-700">{error}</p>
            ) : null}
            {pollNote ? (
              <p className="text-sm text-[var(--accent)]">{pollNote}</p>
            ) : null}

            <div className="rounded-2xl bg-[rgba(15,110,86,0.08)] px-4 py-3">
              <p className="text-sm text-[var(--ink)]">
                Produk digital; tanpa refund kecuali gagal sistem atau pembayaran
                ganda. Kontak bantuan lewat email admin.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy || !selectedProduct}
                  onClick={() => void createOrder().then(() => undefined)}
                >
                  {alreadyVip
                    ? `Buat tagihan · ${selectedProduct ? formatIdr(selectedProduct.amountIdr) : ""}`
                    : `Buat tagihan bayar`}
                </button>
                {checkoutUrl ? (
                  <>
                    <a
                      className="btn btn-primary"
                      href={checkoutUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Bayar sekarang
                    </a>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => void copyCheckoutLink(checkoutUrl)}
                    >
                      {copied ? "Tautan disalin" : "Kirim ke orang tua"}
                    </button>
                    <a
                      className="btn btn-secondary"
                      href={`https://wa.me/?text=${parentShareText(checkoutUrl, selectedProduct?.name ?? "VIP")}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      WhatsApp
                    </a>
                  </>
                ) : null}
                <Link href="/settings/byok" className="btn btn-secondary">
                  Pakai BYOK
                </Link>
              </div>
            </div>
          </>
        )}
      </div>

      {history.length > 0 ? (
        <div className="panel space-y-3 rounded-3xl p-5">
          <h2 className="display text-xl">Riwayat pembayaran</h2>
          <ul className="space-y-2 text-sm">
            {history.map((o) => (
              <li
                key={o.id}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--line)] pb-2 last:border-0"
              >
                <span>
                  {o.productName} · {formatIdr(o.amountIdr)}
                </span>
                <span className="text-[var(--muted)]">
                  {o.status} ·{" "}
                  {new Date(o.createdAt).toLocaleString("id-ID", {
                    timeZone: "Asia/Jakarta",
                  })}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}