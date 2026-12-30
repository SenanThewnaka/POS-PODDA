const crypto = require("crypto");
const { onCall, onRequest, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const { getApps, initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue, Timestamp } = require("firebase-admin/firestore");

const payhereMerchantSecret = defineSecret("PAYHERE_MERCHANT_SECRET");
const whopApiKey = defineSecret("WHOP_API_KEY");
const whopWebhookSecret = defineSecret("WHOP_WEBHOOK_SECRET");
const { getWhopPlanId, verifyWhopWebhookSignature, isWhopPaymentPaid } = require("./whop_helpers");

if (!getApps().length) initializeApp();
const db = getFirestore();

// Server-authoritative subscription catalog
const SUBSCRIPTION_CATALOG = {
  plus: {
    name: "POS Podda Plus (+)",
    options: {
      monthly: { months: 1, durationDays: 30, priceLkr: 1500, amountCents: 150000, label: "1 Month" },
      quarterly: { months: 3, durationDays: 90, priceLkr: 4200, amountCents: 420000, label: "3 Months" },
      semi_annual: { months: 6, durationDays: 180, priceLkr: 7900, amountCents: 790000, label: "6 Months" },
      yearly: { months: 12, durationDays: 365, priceLkr: 14900, amountCents: 1490000, label: "1 Year" },
    },
  },
  pro: {
    name: "POS Podda Pro",
    options: {
      monthly: { months: 1, durationDays: 30, priceLkr: 2900, amountCents: 290000, label: "1 Month" },
      quarterly: { months: 3, durationDays: 90, priceLkr: 7900, amountCents: 790000, label: "3 Months" },
      semi_annual: { months: 6, durationDays: 180, priceLkr: 14900, amountCents: 1490000, label: "6 Months" },
      yearly: { months: 12, durationDays: 365, priceLkr: 27900, amountCents: 2790000, label: "1 Year" },
    },
  },
};

function getPayHereMerchantId() {
  return (process.env.PAYHERE_MERCHANT_ID || "").trim();
}

function getPayHereMerchantSecret() {
  return (payhereMerchantSecret.value() || process.env.PAYHERE_MERCHANT_SECRET || "").trim();
}

function isPayHereSandbox() {
  return (process.env.PAYHERE_SANDBOX || "").trim().toLowerCase() === "true";
}

function getPayHereCheckoutEndpoint() {
  return isPayHereSandbox()
    ? "https://sandbox.payhere.lk/pay/checkout"
    : "https://www.payhere.lk/pay/checkout";
}

function getAppBaseUrl() {
  return (process.env.APP_BASE_URL || "https://pospodda.app").trim().replace(/\/+$/, "");
}

function getFunctionsBaseUrl() {
  const override = (process.env.FUNCTIONS_BASE_URL || "").trim().replace(/\/+$/, "");
  if (override) return override;
  const projectId = process.env.GCLOUD_PROJECT || "pos-podda";
  return `https://us-central1-${projectId}.cloudfunctions.net`;
}

function md5Upper(str) {
  return crypto.createHash("md5").update(String(str), "utf8").digest("hex").toUpperCase();
}

function generatePayHereCheckoutHash({ merchantId, orderId, amountFormatted, currency, merchantSecret }) {
  const hashedSecret = md5Upper(merchantSecret);
  return md5Upper(`${merchantId}${orderId}${amountFormatted}${currency}${hashedSecret}`);
}

function verifyPayHereNotifySig({ merchantId, orderId, payhereAmount, payhereCurrency, statusCode, md5sig, merchantSecret }) {
  if (!merchantId || !orderId || !payhereAmount || !payhereCurrency || statusCode === undefined || !md5sig || !merchantSecret) {
    return false;
  }
  const hashedSecret = md5Upper(merchantSecret);
  const expected = md5Upper(
    `${merchantId}${orderId}${payhereAmount}${payhereCurrency}${statusCode}${hashedSecret}`
  );
  const sigBuf = Buffer.from(String(md5sig).toUpperCase(), "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  return sigBuf.length === expBuf.length && crypto.timingSafeEqual(sigBuf, expBuf);
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function expiryFromUserData(userData, durationDays) {
  const now = new Date();
  const existingExpiry = userData?.expiryDate ? userData.expiryDate.toDate() : null;
  const baseDate = existingExpiry && existingExpiry > now ? existingExpiry : now;
  return new Date(baseDate.getTime() + durationDays * 24 * 60 * 60 * 1000);
}

/**
 * Callable Function: createCheckoutSession
 * Records a pending PayHere checkout session and returns the server-hosted redirect URL.
 */
exports.createCheckoutSession = onCall(
  { cors: true, secrets: [payhereMerchantSecret] },
  async (request) => {
  if (!request.auth || !request.auth.uid) {
    throw new HttpsError("unauthenticated", "You must be logged in to initiate a subscription payment.");
  }

  const { tier, cycleKey } = request.data || {};
  if (typeof tier !== "string" || typeof cycleKey !== "string" || !tier.trim() || !cycleKey.trim()) {
    throw new HttpsError("invalid-argument", "Missing or invalid 'tier' and 'cycleKey'.");
  }

  const normalizedTier = tier.trim().toLowerCase();
  const normalizedCycleKey = cycleKey.trim().toLowerCase();

  const tierCatalog = SUBSCRIPTION_CATALOG[normalizedTier];
  if (!tierCatalog) {
    throw new HttpsError("invalid-argument", `Invalid tier selected: ${tier}`);
  }

  const planOption = tierCatalog.options[normalizedCycleKey];
  if (!planOption) {
    throw new HttpsError("invalid-argument", `Invalid cycleKey selected: ${cycleKey}`);
  }

  const merchantId = getPayHereMerchantId();
  const merchantSecret = getPayHereMerchantSecret();
  if (!merchantId || !merchantSecret) {
    console.error("PAYHERE_MERCHANT_ID or PAYHERE_MERCHANT_SECRET is not configured.");
    throw new HttpsError("failed-precondition", "PayHere Merchant credentials are not configured on the server.");
  }

  const uid = request.auth.uid;
  const userDoc = await db.collection("users").doc(uid).get();
  const userData = userDoc.exists ? userDoc.data() : {};

  const customerName = String(userData.name || request.auth.token.name || "Valued Merchant").substring(0, 100);
  const customerEmail = String(userData.email || request.auth.token.email || "billing@pospodda.app").substring(0, 128);
  const customerPhone = String(userData.mobile || userData.shopMobile || "0770000000").substring(0, 50);
  const customerAddress = String(userData.shopAddress || "Colombo").substring(0, 200);
  const customerCity = "Colombo";

  const orderId = `sub_${crypto.randomBytes(12).toString("hex")}`;
  const amountFormatted = planOption.priceLkr.toFixed(2);
  const appBaseUrl = getAppBaseUrl();
  const returnUrl = `${appBaseUrl}/app?payment=success&orderId=${encodeURIComponent(orderId)}#plans`;
  const cancelUrl = `${appBaseUrl}/app?payment=cancel&orderId=${encodeURIComponent(orderId)}#plans`;
  const notifyUrl = `${getFunctionsBaseUrl()}/paymentsWebhook`;
  const checkoutUrl = `${getFunctionsBaseUrl()}/payhereRedirect?orderId=${encodeURIComponent(orderId)}`;
  const itemDescription = `${tierCatalog.name} - ${planOption.label}`;

  const hash = generatePayHereCheckoutHash({
    merchantId,
    orderId,
    amountFormatted,
    currency: "LKR",
    merchantSecret,
  });

  const nameParts = customerName.trim().split(/\s+/);
  const firstName = nameParts[0] || "Merchant";
  const lastName = nameParts.length > 1 ? nameParts.slice(1).join(" ") : "User";

  await db.collection("subscription_checkouts").doc(orderId).set({
    checkoutId: orderId,
    paymentId: null,
    userId: uid,
    tier: normalizedTier,
    cycleKey: normalizedCycleKey,
    durationDays: planOption.durationDays,
    amountCents: planOption.amountCents,
    amountFormatted,
    currency: "LKR",
    itemDescription,
    customerName,
    customerEmail,
    customerPhone,
    customerAddress,
    customerCity,
    status: "open",
    checkoutUrl,
    provider: "payhere",
    createdAt: FieldValue.serverTimestamp(),
  });

  return {
    success: true,
    checkoutId: orderId,
    paymentId: null,
    checkoutUrl,
    amountCents: planOption.amountCents,
    status: "open",
    payherePayload: {
      sandbox: isPayHereSandbox(),
      merchant_id: merchantId,
      return_url: returnUrl,
      cancel_url: cancelUrl,
      notify_url: notifyUrl,
      order_id: orderId,
      items: itemDescription,
      amount: amountFormatted,
      currency: "LKR",
      hash,
      first_name: firstName,
      last_name: lastName,
      email: customerEmail,
      phone: customerPhone,
      address: customerAddress,
      city: customerCity,
      country: "Sri Lanka",
    },
  };
});

/**
 * HTTP Function: payhereRedirect
 * Serves an auto-submitting HTML form that POSTs signed PayHere parameters to PayHere Checkout.
 */
exports.payhereRedirect = onRequest(
  { cors: false, secrets: [payhereMerchantSecret] },
  async (req, res) => {
    const orderId = typeof req.query?.orderId === "string" ? req.query.orderId.trim() : "";
    if (!orderId || orderId.includes("/") || orderId.length > 128) {
      return res.status(400).send("Invalid orderId.");
    }

    const merchantId = getPayHereMerchantId();
    const merchantSecret = getPayHereMerchantSecret();
    if (!merchantId || !merchantSecret) {
      console.error("PayHere credentials are not configured.");
      return res.status(500).send("Payment gateway configuration error.");
    }

    const checkoutDoc = await db.collection("subscription_checkouts").doc(orderId).get();
    if (!checkoutDoc.exists) {
      return res.status(404).send("Checkout session not found.");
    }

    const appBaseUrl = getAppBaseUrl();
    const cData = checkoutDoc.data();
    if (cData.status === "completed" || cData.activatedAt) {
      return res.redirect(`${appBaseUrl}/app?payment=success&orderId=${encodeURIComponent(orderId)}#plans`);
    }

    const amountFormatted = cData.amountFormatted || (Number(cData.amountCents || 0) / 100).toFixed(2);
    const currency = cData.currency || "LKR";
    const hash = generatePayHereCheckoutHash({
      merchantId,
      orderId,
      amountFormatted,
      currency,
      merchantSecret,
    });

    const fullName = String(cData.customerName || "Valued Merchant").trim();
    const nameParts = fullName.split(/\s+/);
    const firstName = nameParts[0] || "Merchant";
    const lastName = nameParts.length > 1 ? nameParts.slice(1).join(" ") : "User";

    const notifyUrl = `${getFunctionsBaseUrl()}/paymentsWebhook`;
    const payhereUrl = getPayHereCheckoutEndpoint();

    const fields = {
      merchant_id: merchantId,
      return_url: `${appBaseUrl}/app?payment=success&orderId=${encodeURIComponent(orderId)}#plans`,
      cancel_url: `${appBaseUrl}/app?payment=cancel&orderId=${encodeURIComponent(orderId)}#plans`,
      notify_url: notifyUrl,
      order_id: orderId,
      items: cData.itemDescription || "POS Podda Subscription",
      currency,
      amount: amountFormatted,
      first_name: firstName,
      last_name: lastName,
      email: cData.customerEmail || "billing@pospodda.app",
      phone: cData.customerPhone || "0770000000",
      address: cData.customerAddress || "Colombo",
      city: cData.customerCity || "Colombo",
      country: "Sri Lanka",
      hash,
    };

    const hiddenInputs = Object.entries(fields)
      .map(([k, v]) => `<input type="hidden" name="${escapeHtml(k)}" value="${escapeHtml(v)}" />`)
      .join("\n      ");

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    return res.status(200).send(`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Redirecting to PayHere...</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; background: #0E0E10; color: #FFFFFF; text-align: center; }
    .box { max-width: 360px; padding: 28px; background: #1C1C1E; border-radius: 16px; border: 1px solid rgba(255,255,255,0.08); }
    button { margin-top: 16px; padding: 12px 20px; border: none; border-radius: 10px; background: #4F46E5; color: #FFFFFF; font-weight: 700; cursor: pointer; }
  </style>
</head>
<body>
  <div class="box">
    <h2>Redirecting to PayHere</h2>
    <p>Please wait while we connect you securely to PayHere Checkout...</p>
    <form id="payhere_form" method="post" action="${escapeHtml(payhereUrl)}">
      ${hiddenInputs}
      <noscript><button type="submit">Proceed to PayHere</button></noscript>
    </form>
  </div>
  <script>document.getElementById('payhere_form').submit();</script>
</body>
</html>`);
  }
);

/**
 * Webhook: paymentsWebhook
 * Asynchronous notify_url callback called by PayHere when a payment completes.
 */
exports.paymentsWebhook = onRequest(
  { cors: false, secrets: [payhereMerchantSecret] },
  async (req, res) => {
    if (req.method !== "POST") {
      return res.status(405).send("Method Not Allowed");
    }

    try {
      const configuredMerchantId = getPayHereMerchantId();
      const merchantSecret = getPayHereMerchantSecret();
      if (!configuredMerchantId || !merchantSecret) {
        console.error("PayHere credentials are not configured.");
        return res.status(500).json({ error: "Server configuration error" });
      }

      const body = req.body || {};
      const merchantId = String(body.merchant_id || "").trim();
      const orderId = String(body.order_id || "").trim();
      const paymentId = body.payment_id ? String(body.payment_id).trim() : null;
      const payhereAmount = String(body.payhere_amount || "").trim();
      const payhereCurrency = String(body.payhere_currency || "").trim();
      const statusCode = String(body.status_code ?? "").trim();
      const md5sig = String(body.md5sig || "").trim();

      if (merchantId !== configuredMerchantId) {
        console.error("Unauthorized PayHere webhook: merchant_id mismatch");
        return res.status(401).json({ error: "Unauthorized" });
      }

      const validSig = verifyPayHereNotifySig({
        merchantId,
        orderId,
        payhereAmount,
        payhereCurrency,
        statusCode,
        md5sig,
        merchantSecret,
      });

      if (!validSig) {
        console.error("Unauthorized PayHere webhook: invalid md5sig");
        return res.status(401).json({ error: "Unauthorized" });
      }

      if (!orderId || orderId.includes("/")) {
        return res.status(400).json({ error: "Invalid order_id" });
      }

      const checkoutRef = db.collection("subscription_checkouts").doc(orderId);
      const checkoutDoc = await checkoutRef.get();
      if (!checkoutDoc.exists) {
        console.warn("PayHere webhook: checkout not found", { orderId });
        return res.status(200).json({ received: true, ignored: "checkout_not_found" });
      }

      const cData = checkoutDoc.data();

      if (statusCode === "2") {
        const expectedAmount = cData.amountFormatted || (Number(cData.amountCents || 0) / 100).toFixed(2);
        const receivedAmount = Number(payhereAmount).toFixed(2);
        if (payhereCurrency.toUpperCase() !== (cData.currency || "LKR") || receivedAmount !== expectedAmount) {
          console.error("PayHere webhook amount/currency mismatch", { expectedAmount, receivedAmount, payhereCurrency });
          return res.status(400).json({ error: "Amount or currency mismatch" });
        }

        const uid = cData.userId;
        if (!uid) {
          return res.status(200).json({ received: true, ignored: "no_user_id" });
        }

        const tier = (cData.tier || "plus").toLowerCase();
        const cycleKey = (cData.cycleKey || "monthly").toLowerCase();
        const durationDays = Number(cData.durationDays) || 30;
        const userRef = db.collection("users").doc(uid);

        await db.runTransaction(async (transaction) => {
          const freshCheckout = await transaction.get(checkoutRef);
          if (!freshCheckout.exists) return;

          const freshData = freshCheckout.data();
          if (freshData.status === "completed" || freshData.activatedAt) return;

          const freshUser = await transaction.get(userRef);
          const newExpiry = expiryFromUserData(freshUser.exists ? freshUser.data() : {}, durationDays);

          transaction.update(checkoutRef, {
            paymentId: paymentId || freshData.paymentId || null,
            status: "completed",
            paymentStatus: "succeeded",
            activatedAt: FieldValue.serverTimestamp(),
          });

          transaction.update(userRef, {
            plan: tier,
            currentPlan: tier,
            subscriptionStatus: "active",
            billingCycle: cycleKey,
            expiryDate: Timestamp.fromDate(newExpiry),
          });
        });

        console.log(`Successfully upgraded user ${uid} to ${tier} via PayHere webhook.`);
      } else if (statusCode === "-1" || statusCode === "-2") {
        if (cData.status !== "completed" && !cData.activatedAt) {
          await checkoutRef.update({
            status: statusCode === "-1" ? "canceled" : "failed",
            paymentStatus: statusCode === "-1" ? "canceled" : "failed",
            paymentId: paymentId || cData.paymentId || null,
          });
        }
      }

      return res.status(200).json({ received: true });
    } catch (error) {
      console.error("PayHere webhook processing failed:", error.message);
      return res.status(500).json({ error: "Payment event processing failed" });
    }
  }
);

/**
 * Callable Function: verifyPaymentSession
 * Checks server-side PayHere webhook confirmation status in Firestore for the authenticated owner.
 */
exports.verifyPaymentSession = onCall({ cors: true }, async (request) => {
  if (!request.auth || !request.auth.uid) {
    throw new HttpsError("unauthenticated", "You must be logged in to verify subscription payment.");
  }

  const { paymentId, checkoutId } = request.data || {};
  const cleanCheckoutId = typeof checkoutId === "string" ? checkoutId.trim() : null;
  const cleanPaymentId = typeof paymentId === "string" ? paymentId.trim() : null;

  if (!cleanCheckoutId && !cleanPaymentId) {
    throw new HttpsError("invalid-argument", "Either 'paymentId' or 'checkoutId' must be provided.");
  }

  const callerUid = request.auth.uid;
  let checkoutDoc = null;

  if (cleanCheckoutId) {
    checkoutDoc = await db.collection("subscription_checkouts").doc(cleanCheckoutId).get();
  } else if (cleanPaymentId) {
    const snap = await db.collection("subscription_checkouts")
      .where("paymentId", "==", cleanPaymentId)
      .limit(1)
      .get();
    if (!snap.empty) checkoutDoc = snap.docs[0];
  }

  if (!checkoutDoc || !checkoutDoc.exists) {
    throw new HttpsError("not-found", "No valid checkout session record was found.");
  }

  const cData = checkoutDoc.data();
  if (!cData.userId || cData.userId !== callerUid) {
    throw new HttpsError("permission-denied", "Unauthorized: checkout session does not belong to this user.");
  }

  if (cData.status === "completed" || cData.activatedAt) {
    const userDoc = await db.collection("users").doc(callerUid).get();
    const userData = userDoc.exists ? userDoc.data() : {};
    return {
      success: true,
      status: "succeeded",
      tier: cData.tier,
      cycleKey: cData.cycleKey,
      alreadyActivated: true,
      expiryDate: userData.expiryDate ? userData.expiryDate.toDate().toISOString() : null,
    };
  }

  return {
    success: false,
    status: cData.status || "pending",
  };
});

function getWhopApiKey() {
  return (whopApiKey.value() || process.env.WHOP_API_KEY || "").trim();
}

function getWhopWebhookSecret() {
  return (whopWebhookSecret.value() || process.env.WHOP_WEBHOOK_SECRET || "").trim();
}

async function cancelWhopMembershipAtPeriodEnd(membershipId, apiKey) {
  if (!membershipId || !apiKey) return false;
  try {
    const resp = await fetch(`https://api.whop.com/api/v1/memberships/${encodeURIComponent(membershipId)}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ cancel_at_period_end: true }),
    });
    if (!resp.ok) {
      const body = await resp.text().catch(() => "");
      console.warn("Whop auto-cancel previous membership failed:", resp.status, body.slice(0, 200));
      return false;
    }
    return true;
  } catch (err) {
    console.warn("Whop auto-cancel previous membership error:", err.message);
    return false;
  }
}

async function activateSubscriptionCheckout({ checkoutRef, paymentId = null, membershipId = null, provider = "whop" }) {
  const result = await db.runTransaction(async (transaction) => {
    const freshCheckout = await transaction.get(checkoutRef);
    if (!freshCheckout.exists) return null;

    const freshData = freshCheckout.data();
    const processed = Array.isArray(freshData.processedPaymentIds) ? freshData.processedPaymentIds : [];
    const uid = freshData.userId;
    const userRef = db.collection("users").doc(uid);

    if (paymentId) {
      if (processed.includes(paymentId) || freshData.paymentId === paymentId) {
        if (membershipId && !freshData.whopMembershipId) {
          transaction.update(checkoutRef, { whopMembershipId: membershipId });
          transaction.update(userRef, { whopMembershipId: membershipId });
        }
        return { alreadyActivated: true, tier: freshData.tier, cycleKey: freshData.cycleKey, userId: uid };
      }
    } else if (freshData.status === "completed" || freshData.activatedAt) {
      if (membershipId && !freshData.whopMembershipId) {
        transaction.update(checkoutRef, { whopMembershipId: membershipId });
        transaction.update(userRef, { whopMembershipId: membershipId });
      }
      return { alreadyActivated: true, tier: freshData.tier, cycleKey: freshData.cycleKey, userId: uid };
    }

    const tier = (freshData.tier || "plus").toLowerCase();
    const cycleKey = (freshData.cycleKey || "monthly").toLowerCase();
    const durationDays = Number(freshData.durationDays) || 30;

    const freshUser = await transaction.get(userRef);
    const freshUserData = freshUser.exists ? freshUser.data() : {};
    const previousWhopMembershipId = typeof freshUserData.whopMembershipId === "string" ? freshUserData.whopMembershipId : null;
    const newExpiry = expiryFromUserData(freshUserData, durationDays);

    const checkoutUpdate = {
      provider,
      status: "completed",
      paymentStatus: "succeeded",
      lastRenewedAt: FieldValue.serverTimestamp(),
    };
    if (!freshData.activatedAt) checkoutUpdate.activatedAt = FieldValue.serverTimestamp();
    if (paymentId) {
      checkoutUpdate.paymentId = paymentId;
      checkoutUpdate.processedPaymentIds = FieldValue.arrayUnion(paymentId);
    }
    if (membershipId) checkoutUpdate.whopMembershipId = membershipId;
    transaction.update(checkoutRef, checkoutUpdate);

    const userUpdate = {
      plan: tier,
      currentPlan: tier,
      subscriptionStatus: "active",
      billingCycle: cycleKey,
      expiryDate: Timestamp.fromDate(newExpiry),
      cancelAtPeriodEnd: false,
    };
    if (membershipId) userUpdate.whopMembershipId = membershipId;
    transaction.update(userRef, userUpdate);

    return {
      alreadyActivated: false,
      tier,
      cycleKey,
      userId: uid,
      expiryDate: newExpiry.toISOString(),
      previousWhopMembershipId,
    };
  });

  if (membershipId && result?.previousWhopMembershipId && result.previousWhopMembershipId !== membershipId) {
    await cancelWhopMembershipAtPeriodEnd(result.previousWhopMembershipId, getWhopApiKey());
  }

  return result;
}

// Export Admin Panel Cloud Functions
Object.assign(exports, require("./admin_functions"));

/**
 * Callable Function: createWhopCheckout
 * Creates a Whop checkout configuration (ch_...) on the server with trusted metadata
 * so embedded checkout cannot be spoofed for another user or plan.
 */
exports.createWhopCheckout = onCall(
  { cors: true, secrets: [whopApiKey] },
  async (request) => {
    if (!request.auth || !request.auth.uid) {
      throw new HttpsError("unauthenticated", "You must be logged in to initiate a subscription payment.");
    }

    const { tier, cycleKey } = request.data || {};
    if (typeof tier !== "string" || typeof cycleKey !== "string") {
      throw new HttpsError("invalid-argument", "Missing or invalid 'tier' and 'cycleKey'.");
    }
    const cleanTier = tier.trim().toLowerCase();
    const cleanCycle = cycleKey.trim().toLowerCase();
    const planOption = SUBSCRIPTION_CATALOG[cleanTier]?.options[cleanCycle];
    const whopPlanId = getWhopPlanId(cleanTier, cleanCycle);
    if (!planOption || !whopPlanId) {
      throw new HttpsError("invalid-argument", "Selected plan or billing cycle is invalid.");
    }

    const apiKey = getWhopApiKey();
    if (!apiKey) {
      throw new HttpsError("failed-precondition", "Whop payment service is not configured.");
    }

    const uid = request.auth.uid;
    const userDoc = await db.collection("users").doc(uid).get();
    if (userDoc.exists) {
      const uData = userDoc.data() || {};
      const uPlan = String(uData.plan || "trial").toLowerCase();
      const uCycle = String(uData.billingCycle || "").toLowerCase();
      const uStatus = String(uData.subscriptionStatus || "").toLowerCase();
      const expDate = uData.expiryDate && typeof uData.expiryDate.toDate === "function" ? uData.expiryDate.toDate() : null;
      const isActivePaid = (uPlan === "plus" || uPlan === "pro") && uStatus === "active" && expDate && expDate > new Date();

      if (isActivePaid && !uData.cancelAtPeriodEnd && uPlan === cleanTier && uCycle === cleanCycle) {
        throw new HttpsError("failed-precondition", "You are already on this active auto-renewing plan.");
      }
      if (isActivePaid && uPlan === "pro" && cleanTier === "plus") {
        throw new HttpsError("failed-precondition", "You currently have an active Pro plan. Cancel auto-renewal first, then switch to Plus once your Pro period ends.");
      }
    }

    const checkoutId = `whop_${crypto.randomBytes(10).toString("hex")}`;
    const checkoutRef = db.collection("subscription_checkouts").doc(checkoutId);
    const redirectUrl = `${getAppBaseUrl()}/app.html?whop_checkout=${encodeURIComponent(checkoutId)}#plans`;

    await checkoutRef.set({
      checkoutId,
      provider: "whop",
      whopPlanId,
      userId: uid,
      tier: cleanTier,
      cycleKey: cleanCycle,
      durationDays: planOption.durationDays,
      amountCents: planOption.amountCents,
      currency: "LKR",
      status: "pending",
      createdAt: FieldValue.serverTimestamp(),
    });

    const resp = await fetch("https://api.whop.com/api/v1/checkout_configurations", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        variant_id: whopPlanId,
        metadata: {
          checkoutId,
          userId: uid,
          tier: cleanTier,
          cycleKey: cleanCycle,
        },
        redirect_url: redirectUrl,
      }),
    });

    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data || !data.id) {
      console.error("Whop checkout_configurations failed:", resp.status, data);
      await checkoutRef.update({ status: "error" }).catch(() => {});
      throw new HttpsError("internal", "Could not initialize Whop checkout. Please try again.");
    }

    await checkoutRef.update({
      whopSessionId: data.id,
      purchaseUrl: data.purchase_url || null,
    });

    return {
      checkoutId,
      planId: whopPlanId,
      sessionId: data.id,
      purchaseUrl: data.purchase_url || null,
      tier: cleanTier,
      cycleKey: cleanCycle,
      priceLkr: planOption.priceLkr,
    };
  }
);

/**
 * Callable Function: verifyWhopCheckout
 * Verifies a completed Whop checkout immediately via Whop Payments API (or webhook status)
 * and activates the user's subscription inside a Firestore transaction.
 */
exports.verifyWhopCheckout = onCall(
  { cors: true, secrets: [whopApiKey] },
  async (request) => {
    if (!request.auth || !request.auth.uid) {
      throw new HttpsError("unauthenticated", "You must be logged in to verify subscription payment.");
    }

    const { checkoutId, receiptId } = request.data || {};
    const cleanCheckoutId = typeof checkoutId === "string" ? checkoutId.trim() : "";
    const cleanReceiptId = typeof receiptId === "string" ? receiptId.trim() : "";
    if (!cleanCheckoutId) {
      throw new HttpsError("invalid-argument", "Missing 'checkoutId'.");
    }

    const callerUid = request.auth.uid;
    const checkoutRef = db.collection("subscription_checkouts").doc(cleanCheckoutId);
    const checkoutDoc = await checkoutRef.get();
    if (!checkoutDoc.exists) {
      throw new HttpsError("not-found", "Checkout session not found.");
    }

    const cData = checkoutDoc.data();
    if (!cData.userId || cData.userId !== callerUid) {
      throw new HttpsError("permission-denied", "Unauthorized: checkout session does not belong to this user.");
    }

    if (cData.status === "completed" || cData.activatedAt) {
      return {
        verified: true,
        status: "completed",
        tier: cData.tier,
        cycleKey: cData.cycleKey,
        alreadyActivated: true,
      };
    }

    const apiKey = getWhopApiKey();
    if (!apiKey || !cleanReceiptId) {
      return { verified: false, status: cData.status || "pending" };
    }

    const payResp = await fetch(`https://api.whop.com/api/v1/payments/${encodeURIComponent(cleanReceiptId)}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!payResp.ok) {
      return { verified: false, status: cData.status || "pending" };
    }

    const payment = await payResp.json().catch(() => null);
    if (!isWhopPaymentPaid(payment)) {
      return { verified: false, status: payment?.status || "pending" };
    }

    const meta = payment.metadata || {};
    const matchesCheckout =
      meta.checkoutId === cleanCheckoutId ||
      (cData.whopSessionId &&
        (payment.checkout_configuration_id === cData.whopSessionId || payment.checkout_configuration?.id === cData.whopSessionId) &&
        (!meta.userId || meta.userId === callerUid));

    if (!matchesCheckout) {
      throw new HttpsError("permission-denied", "Payment does not match this checkout session.");
    }

    const membershipId = payment.membership?.id || payment.membership_id || null;
    const result = await activateSubscriptionCheckout({
      checkoutRef,
      paymentId: payment.id || cleanReceiptId,
      membershipId,
      provider: "whop",
    });

    return {
      verified: true,
      status: "completed",
      tier: result?.tier || cData.tier,
      cycleKey: result?.cycleKey || cData.cycleKey,
    };
  }
);

/**
 * HTTPS Webhook: whopWebhook
 * Receives signed Standard Webhooks events from Whop and activates subscriptions reliably.
 */
exports.whopWebhook = onRequest(
  { cors: false, secrets: [whopWebhookSecret, whopApiKey] },
  async (req, res) => {
    if (req.method !== "POST") {
      return res.status(405).send("Method Not Allowed");
    }

    const secret = getWhopWebhookSecret();
    if (!verifyWhopWebhookSignature({ rawBody: req.rawBody, headers: req.headers, secret })) {
      console.warn("Whop webhook: invalid signature");
      return res.status(400).json({ error: "Invalid webhook signature" });
    }

    try {
      const event = req.body && typeof req.body === "object" ? req.body : JSON.parse(req.rawBody.toString("utf8"));
      const eventType = String(event.type || event.action || "").toLowerCase();
      const data = event.data || {};
      const meta = data.metadata || data.payment?.metadata || {};
      const checkoutId = typeof meta.checkoutId === "string" ? meta.checkoutId.trim() : "";

      if (eventType === "payment.succeeded" && checkoutId) {
        const checkoutRef = db.collection("subscription_checkouts").doc(checkoutId);
        await activateSubscriptionCheckout({
          checkoutRef,
          paymentId: data.id || data.payment?.id || null,
          membershipId: data.membership?.id || data.membership_id || null,
          provider: "whop",
        });
      } else if (eventType === "membership.activated" && checkoutId) {
        const checkoutRef = db.collection("subscription_checkouts").doc(checkoutId);
        await activateSubscriptionCheckout({
          checkoutRef,
          paymentId: null,
          membershipId: data.id || data.membership?.id || null,
          provider: "whop",
        });
      } else if (eventType === "membership.updated" || eventType === "membership.deactivated") {
        const cancelAtEnd = data.cancel_at_period_end === true || eventType === "membership.deactivated";
        if (cancelAtEnd) {
          let targetUid = typeof meta.userId === "string" ? meta.userId.trim() : "";
          if (!targetUid && data.id) {
            const uSnap = await db.collection("users").where("whopMembershipId", "==", data.id).limit(1).get();
            if (!uSnap.empty) targetUid = uSnap.docs[0].id;
          }
          if (targetUid) {
            await db.collection("users").doc(targetUid).update({ cancelAtPeriodEnd: true }).catch(() => {});
          }
        }
      }

      return res.status(200).json({ received: true });
    } catch (err) {
      console.error("Whop webhook processing error:", err.message);
      return res.status(500).json({ error: "Webhook processing failed" });
    }
  }
);

/**
 * Callable Function: cancelWhopSubscription
 * Cancels auto-renewal at period end via Whop API (keeping access until expiryDate).
 */
exports.cancelWhopSubscription = onCall(
  { cors: true, secrets: [whopApiKey] },
  async (request) => {
    if (!request.auth || !request.auth.uid) {
      throw new HttpsError("unauthenticated", "You must be logged in to manage your subscription.");
    }

    const uid = request.auth.uid;
    const userRef = db.collection("users").doc(uid);
    const userDoc = await userRef.get();
    if (!userDoc.exists) {
      throw new HttpsError("not-found", "User profile not found.");
    }

    const userData = userDoc.data() || {};
    const membershipId = typeof userData.whopMembershipId === "string" ? userData.whopMembershipId.trim() : "";
    if (!membershipId) {
      return { cancelled: false, portalUrl: "https://whop.com/hub", reason: "no_membership_id" };
    }

    const apiKey = getWhopApiKey();
    if (!apiKey) {
      return { cancelled: false, portalUrl: "https://whop.com/hub", reason: "missing_api_key" };
    }

    try {
      const resp = await fetch(`https://api.whop.com/api/v1/memberships/${encodeURIComponent(membershipId)}`, {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ cancel_at_period_end: true }),
      });

      if (!resp.ok) {
        const body = await resp.text().catch(() => "");
        console.warn("Whop cancel_at_period_end returned:", resp.status, body.slice(0, 200));
        return { cancelled: false, portalUrl: "https://whop.com/hub", reason: "portal_required" };
      }

      await userRef.update({ cancelAtPeriodEnd: true });
      return { cancelled: true, mode: "at_period_end" };
    } catch (err) {
      console.error("cancelWhopSubscription error:", err.message);
      return { cancelled: false, portalUrl: "https://whop.com/hub", reason: "portal_required" };
    }
  }
);

// Export pure helpers for unit testing
exports._payhereHelpers = {
  md5Upper,
  generatePayHereCheckoutHash,
  verifyPayHereNotifySig,
  escapeHtml,
};
