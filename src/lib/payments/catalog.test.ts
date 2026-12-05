import assert from "node:assert/strict";
import test from "node:test";
import {
  getPaymentProduct,
  vipDaysForProductCode,
} from "@/lib/payments/catalog";

test("product catalog maps vip durations", () => {
  assert.equal(vipDaysForProductCode("vip_30"), 30);
  assert.equal(vipDaysForProductCode("vip_season_90"), 90);
  assert.equal(getPaymentProduct("vip_30")?.amountIdr, 50_000);
  assert.equal(getPaymentProduct("vip_season_90")?.amountIdr, 99_000);
});