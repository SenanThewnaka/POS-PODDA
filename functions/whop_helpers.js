const crypto = require("crypto");

const WHOP_PLAN_IDS = Object.freeze({
  plus: Object.freeze({
    monthly: "plan_TQgFbeLVxoZIr",
    quarterly: "plan_7VRQ7JpkNBJGy",
    semi_annual: "plan_PteK6tja4ITip",
    yearly: "plan_4kPKORS1rrMxM",
  }),
  pro: Object.freeze({
    monthly: "plan_x5yVW4zdTBj6J",
    quarterly: "plan_rHU5NzinbPtSc",
    semi_annual: "plan_9dLz7Oo8wMSnS",
    yearly: "plan_nUvl0Gw8uWhBk",
  }),
});

function getWhopPlanId(tier, cycleKey) {
  const t = typeof tier === "string" ? tier.toLowerCase().trim() : "";
  const c = typeof cycleKey === "string" ? cycleKey.toLowerCase().trim() : "";
  return WHOP_PLAN_IDS[t]?.[c] || null;
}

function getCandidateKeyBuffers(secret) {
  const clean = String(secret || "").trim();
  if (!clean) return [];
  const keys = [];
  if (clean.startsWith("whsec_")) {
    keys.push(Buffer.from(clean.slice(6), "base64"));
  } else if (clean.startsWith("ws_")) {
    keys.push(Buffer.from(clean, "utf8"));
    const decoded = Buffer.from(clean.slice(3), "base64");
    if (decoded.length > 0) keys.push(decoded);
  } else {
    keys.push(Buffer.from(clean, "utf8"));
  }
  return keys;
}

function verifyWhopWebhookSignature({ rawBody, headers = {}, secret, nowMs = Date.now(), toleranceSeconds = 300 }) {
  if (!secret || typeof secret !== "string") return false;
  if (!rawBody || (!Buffer.isBuffer(rawBody) && typeof rawBody !== "string")) return false;

  const getHeader = (name) => {
    const target = name.toLowerCase();
    for (const [k, v] of Object.entries(headers || {})) {
      if (k.toLowerCase() === target) return Array.isArray(v) ? v[0] : v;
    }
    return undefined;
  };

  const webhookId = getHeader("webhook-id");
  const webhookTs = getHeader("webhook-timestamp");
  const webhookSig = getHeader("webhook-signature");
  if (!webhookId || !webhookTs || !webhookSig) return false;

  const tsNum = Number(webhookTs);
  if (!Number.isFinite(tsNum)) return false;
  const nowSec = Math.floor(nowMs / 1000);
  if (Math.abs(nowSec - tsNum) > toleranceSeconds) return false;

  const bodyStr = Buffer.isBuffer(rawBody) ? rawBody.toString("utf8") : rawBody;
  const signedContent = `${webhookId}.${webhookTs}.${bodyStr}`;
  const keyBuffers = getCandidateKeyBuffers(secret);
  if (keyBuffers.length === 0) return false;

  const sigTokens = String(webhookSig).trim().split(/\s+/);
  const v1Sigs = [];
  for (const tok of sigTokens) {
    const [ver, val] = tok.split(",");
    if (ver === "v1" && val) v1Sigs.push(val);
  }
  if (v1Sigs.length === 0) return false;

  for (const keyBuf of keyBuffers) {
    const expectedB64 = crypto.createHmac("sha256", keyBuf).update(signedContent, "utf8").digest("base64");
    const expBuf = Buffer.from(expectedB64, "utf8");
    for (const sig of v1Sigs) {
      const sigBuf = Buffer.from(sig, "utf8");
      if (sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf)) {
        return true;
      }
    }
  }
  return false;
}

function isWhopPaymentPaid(payment) {
  if (!payment || typeof payment !== "object") return false;
  const status = String(payment.status || "").toLowerCase();
  const substatus = String(payment.substatus || "").toLowerCase();
  if (substatus === "refunded" || substatus === "disputed") return false;
  return status === "paid" || status === "succeeded";
}

module.exports = {
  WHOP_PLAN_IDS,
  getWhopPlanId,
  verifyWhopWebhookSignature,
  isWhopPaymentPaid,
};
