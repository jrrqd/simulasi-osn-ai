import assert from "node:assert/strict";
import test from "node:test";
import {
  isHandledPitiWebhookType,
  parsePitiWebhookEvent,
} from "@/lib/payments/piti/events";

test("parse event and ignore unknown types", () => {
  const event = parsePitiWebhookEvent({
    id: "evt_x",
    type: "invoice.created",
    mode: "test",
    data: { id: "pay_1" },
  });
  assert.ok(event);
  assert.equal(isHandledPitiWebhookType(event!.type), false);
  assert.equal(isHandledPitiWebhookType("payment.paid"), true);
});