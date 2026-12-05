export type PaymentProduct = {
  code: string;
  name: string;
  amountIdr: number;
  vipDays: number;
  description: string;
};

const PRODUCTS: PaymentProduct[] = [
  {
    code: "vip_30",
    name: "VIP 30 hari",
    amountIdr: 50_000,
    vipDays: 30,
    description:
      "Asisten AI dan generate simulasi tanpa kuota harian selama 30 hari.",
  },
  {
    code: "vip_season_90",
    name: "Paket Musim 90 hari",
    amountIdr: 99_000,
    vipDays: 90,
    description:
      "VIP penuh selama 90 hari — cocok untuk satu siklus persiapan OSN.",
  },
];

export function listPaymentProducts(): PaymentProduct[] {
  return PRODUCTS.map((p) => ({ ...p }));
}

export function getPaymentProduct(code: string): PaymentProduct | null {
  const normalized = code.trim();
  return PRODUCTS.find((p) => p.code === normalized) ?? null;
}

export function vipDaysForProductCode(code: string): number {
  return getPaymentProduct(code)?.vipDays ?? 0;
}