const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const {
  WHOP_PLAN_IDS,
  getWhopPlanId,
  verifyWhopWebhookSignature,
  isWhopPaymentPaid,
} = require("../whop_helpers");

test("getWhopPlanId resolves all 8 LKR plans and rejects unknown tiers/cycles", () => {
  for (const tier of ["plus", "pro"]) {
    for (const cycle of ["monthly", "quarterly", "semi_annual", "yearly"]) {
      const id = getWhopPlanId(tier, cycle);
      assert.ok(id && id.startsWith("plan_"), `Expected plan_ id for ${tier}/${cycle}`);
      assert.equal(id, WHOP_PLAN_IDS[tier][cycle]);
    }
  }
  assert.equal(getWhopPlanId("enterprise", "monthly"), null);
  assert.equal(getWhopPlanId("plus", "weekly"), null);
});

test("verifyWhopWebhookSignature accepts valid Standard Webhooks signature (ws_ and whsec_)", () => {
  const rawBody = Buffer.from(JSON.stringify({ type: "payment.succeeded", data: { id: "pay_123" } }), "utf8");
  const nowMs = 1700000000000;
  const ts = String(Math.floor(nowMs / 1000));
  const id = "msg_abc123";
  const secret = "ws_test_secret_123456";
  const sig = crypto
    .createHmac("sha256", Buffer.from(secret, "utf8"))
    .update(`${id}.${ts}.${rawBody.toString("utf8")}`)
    .digest("base64");

  assert.equal(
    verifyWhopWebhookSignature({
      rawBody,
      headers: { "webhook-id": id, "webhook-timestamp": ts, "webhook-signature": `v1,${sig}` },
      secret,
      nowMs,
    }),
    true
  );

  // Also test whsec_ base64 secret format
  const rawKey = crypto.randomBytes(24);
  const whsec = "whsec_" + rawKey.toString("base64");
  const sig2 = crypto
    .createHmac("sha256", rawKey)
    .update(`${id}.${ts}.${rawBody.toString("utf8")}`)
    .digest("base64");

  assert.equal(
    verifyWhopWebhookSignature({
      rawBody,
      headers: { "Webhook-Id": id, "Webhook-Timestamp": ts, "Webhook-Signature": `v1,deadbeef v1,${sig2}` },
      secret: whsec,
      nowMs,
    }),
    true
  );
});

test("verifyWhopWebhookSignature rejects tampered body, wrong secret, or stale timestamp", () => {
  const rawBody = Buffer.from('{"type":"payment.succeeded"}', "utf8");
  const nowMs = 1700000000000;
  const ts = String(Math.floor(nowMs / 1000));
  const id = "msg_1";
  const secret = "ws_secret";
  const sig = crypto
    .createHmac("sha256", Buffer.from(secret, "utf8"))
    .update(`${id}.${ts}.${rawBody.toString("utf8")}`)
    .digest("base64");

  assert.equal(
    verifyWhopWebhookSignature({
      rawBody: Buffer.from('{"type":"payment.failed"}', "utf8"),
      headers: { "webhook-id": id, "webhook-timestamp": ts, "webhook-signature": `v1,${sig}` },
      secret,
      nowMs,
    }),
    false
  );

  assert.equal(
    verifyWhopWebhookSignature({
      rawBody,
      headers: { "webhook-id": id, "webhook-timestamp": ts, "webhook-signature": `v1,${sig}` },
      secret: "ws_wrong",
      nowMs,
    }),
    false
  );

  assert.equal(
    verifyWhopWebhookSignature({
      rawBody,
      headers: { "webhook-id": id, "webhook-timestamp": ts, "webhook-signature": `v1,${sig}` },
      secret,
      nowMs: nowMs + 301 * 1000,
    }),
    false
  );
});

test("isWhopPaymentPaid checks status and excludes refunded/disputed", () => {
  assert.equal(isWhopPaymentPaid({ status: "paid", substatus: "succeeded" }), true);
  assert.equal(isWhopPaymentPaid({ status: "succeeded" }), true);
  assert.equal(isWhopPaymentPaid({ status: "paid", substatus: "refunded" }), false);
  assert.equal(isWhopPaymentPaid({ status: "pending" }), false);
  assert.equal(isWhopPaymentPaid(null), false);
});
