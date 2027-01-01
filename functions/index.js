const crypto = require("crypto");
const { onCall, onRequest, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");
const { getApps, initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue, Timestamp } = require("firebase-admin/firestore");

const payhereMerchantSecret = defineSecret("PAYHERE_MERCHANT_SECRET");
const geminiApiKey = defineSecret("GEMINI_API_KEY");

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

const AI_DAILY_LIMIT = 60;
const ALLOWED_AI_ROUTES = new Set(["overview", "pos", "credit", "shifts", "inventory", "services", "grn", "reports", "insights", "settings", "plans"]);
const ALLOWED_AI_ACTIONS = new Set([
  "add_product", "add_to_cart", "update_stock", "update_product", "add_service",
  "add_expense", "add_customer", "settle_credit", "update_shop_settings",
  "update_printer_settings", "add_supplier", "add_employee", "navigate",
]);

/**
 * Callable Function: askShopAI
 * Server-side Gemini 2.5 Flash copilot for POS Podda Pro (English, Sinhala, Tamil, Singlish, Tanglish).
 * Grounded strictly on the compact shop summary JSON sent by the client to avoid hallucinations and keep cost minimal.
 */
exports.askShopAI = onCall(
  { cors: true, secrets: [geminiApiKey] },
  async (request) => {
    if (!request.auth) {
      throw new HttpsError("unauthenticated", "Sign in to use Smart AI.");
    }

    const uid = request.auth.uid;
    const userSnap = await db.collection("users").doc(uid).get();
    if (!userSnap.exists) {
      throw new HttpsError("permission-denied", "User profile not found.");
    }
    const callerData = userSnap.data() || {};
    const shopId = typeof callerData.shopId === "string" && callerData.shopId ? callerData.shopId : uid;

    // Check Pro/Trial subscription on the shop owner document
    const ownerSnap = shopId === uid ? userSnap : await db.collection("users").doc(shopId).get();
    const ownerData = ownerSnap.exists ? (ownerSnap.data() || {}) : {};
    const plan = String(ownerData.plan || ownerData.currentPlan || "trial").toLowerCase();
    const status = String(ownerData.subscriptionStatus || "active").toLowerCase();
    const isLifetime = String(ownerData.billingCycle || "").toLowerCase() === "lifetime";
    const expDate = ownerData.expiryDate && typeof ownerData.expiryDate.toDate === "function" ? ownerData.expiryDate.toDate() : null;
    const isExpired = status === "expired" || status === "inactive" || (!isLifetime && expDate && expDate < new Date());
    if (!(plan === "pro" || plan === "trial") || isExpired) {
      throw new HttpsError("permission-denied", "Smart AI Copilot is a POS Podda Pro feature.");
    }

    const { question, summary, lang, shopName, history } = request.data || {};
    const cleanQ = String(question || "").trim().slice(0, 400);
    if (!cleanQ) {
      throw new HttpsError("invalid-argument", "Question is required.");
    }

    const apiKey = (geminiApiKey.value() || process.env.GEMINI_API_KEY || "").trim();
    if (!apiKey) {
      throw new HttpsError("failed-precondition", "GEMINI_API_KEY is not configured.");
    }

    // Per-shop daily usage cap (server-enforced)
    const todayKey = new Date().toISOString().slice(0, 10);
    const usageRef = db.collection("shops").doc(shopId).collection("system").doc("ai_usage");
    const allowed = await db.runTransaction(async (tx) => {
      const uSnap = await tx.get(usageRef);
      const u = uSnap.exists ? (uSnap.data() || {}) : {};
      const count = u.date === todayKey ? Number(u.count || 0) : 0;
      if (count >= AI_DAILY_LIMIT) return false;
      tx.set(usageRef, { date: todayKey, count: count + 1, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      return true;
    });
    if (!allowed) {
      throw new HttpsError("resource-exhausted", `Daily AI limit (${AI_DAILY_LIMIT} questions) reached for today.`);
    }

    // Trim summary payload to bounded safe JSON
    const safeSummary = summary && typeof summary === "object" ? JSON.stringify(summary).slice(0, 12000) : "{}";
    const safeShop = String(shopName || ownerData.shopName || "the shop").slice(0, 80);
    const uiLang = lang === "si" ? "Sinhala" : (lang === "ta" ? "Tamil" : "English");

    const systemPrompt = [
      `You are the Smart AI action copilot inside POS Podda, a Sri Lankan POS app for "${safeShop}".`,
      `Understand and reply naturally in the SAME language and script the user used: English, Sinhala, Tamil, Singlish (e.g. "ada kochchara labada"), or Tanglish (e.g. "innaiku sale evvalavu"). If unclear, reply in ${uiLang}.`,
      `NEVER use emojis anywhere in your response.`,
      `Use ONLY the numbers in shop_data JSON. NEVER invent prices, names, or totals. Currency is LKR.`,
      `You can PERFORM real actions in POS Podda by returning "proposedAction". NEVER return "proposedAction" until you have ALL REQUIRED fields from the user! If ANY required field is missing, set "proposedAction": null and politely ask for the missing details.`,
      `Supported proposedAction types and REQUIRED params:`,
      `- add_to_cart: REQUIRED productName, qty (number, default 1). Optional: unit. Automatically opens POS Counter if needed and adds the item to the live cart.`,
      `- add_product: REQUIRED name, sellingPrice, costPrice, currentStock. Optional: stockType ("unit"|"weight"), baseUnit ("pcs"|"kg"|"L"), lowStockThreshold, barcode, expiryDate ("YYYY-MM-DD").`,
      `- update_stock: REQUIRED productName, deltaQty (positive to add, negative to reduce). Optional: costPrice, sellingPrice, expiryDate.`,
      `- update_product: REQUIRED productName, plus at least one of sellingPrice, costPrice, lowStockThreshold, expiryDate.`,
      `- add_service: REQUIRED name, sellingPrice (or isVariablePrice:true). Optional: costPrice.`,
      `- add_expense: REQUIRED title, amount, category ("Rent"|"Utilities"|"Salaries"|"Transport"|"Packaging"|"Maintenance"|"Marketing"|"Other").`,
      `- add_customer: REQUIRED name. Optional: mobile, openingBalance.`,
      `- settle_credit: REQUIRED customerName, amount.`,
      `- update_shop_settings: at least one of shopName, shopAddress, shopMobile, invoiceFooterMessage, isVatRegistered, vatNumber, vatPercentage.`,
      `- update_printer_settings: at least one of paper ("thermal80"|"thermal58"|"a4"), mode ("direct"|"browser"), auto (boolean), drawer (boolean), printLogo (boolean), narrow80 (boolean), marginMm (0|2|4|6).`,
      `- add_supplier: REQUIRED companyName. Optional: contactName, phone.`,
      `- add_employee: REQUIRED name, username, password (min 6 chars). Optional: role ("cashier"|"manager"|"stock keeper").`,
      `- navigate: REQUIRED route.`,
      `Return ONLY valid JSON: {"title": string, "answer": string, "bullets": string[], "copyText": string|null, "action": {"label": string, "route": string}|null, "proposedAction": {"type": string, "label": string, "params": object}|null}.`,
    ].join("\n");

    const recentTurns = Array.isArray(history)
      ? history.slice(-6).map((h) => ({
          role: h.role === "user" ? "user" : "model",
          parts: [{ text: String(h.text || h.answer || "").slice(0, 400) }],
        }))
      : [];

    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`;
    const resp = await fetch(geminiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents: [
          ...recentTurns,
          {
            role: "user",
            parts: [{ text: `shop_data:\n${safeSummary}\n\nquestion:\n${cleanQ}` }],
          },
        ],
        generationConfig: {
          temperature: 0.2,
          maxOutputTokens: 800,
          responseMimeType: "application/json",
        },
      }),
    });

    if (!resp.ok) {
      const errTxt = await resp.text().catch(() => "");
      console.error("Gemini API error:", resp.status, errTxt.slice(0, 300));
      throw new HttpsError("internal", "AI service is temporarily unavailable.");
    }

    const data = await resp.json().catch(() => ({}));
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    let parsed = null;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = { title: `${safeShop} AI`, answer: rawText.trim() || "I couldn't formulate an answer. Please try again.", bullets: [], copyText: null, action: null };
    }

    const rawAction = parsed?.action;
    const safeAction = rawAction && typeof rawAction.route === "string" && ALLOWED_AI_ROUTES.has(rawAction.route)
      ? { label: String(rawAction.label || "Open").slice(0, 40), route: rawAction.route }
      : null;

    const rawProp = parsed?.proposedAction;
    const safeProposed = rawProp && typeof rawProp.type === "string" && ALLOWED_AI_ACTIONS.has(rawProp.type) && rawProp.params && typeof rawProp.params === "object"
      ? { type: rawProp.type, label: String(rawProp.label || "Confirm & Apply").slice(0, 50), params: rawProp.params }
      : null;

    return {
      source: "gemini",
      title: String(parsed?.title || "Smart AI").slice(0, 100),
      answer: String(parsed?.answer || "").slice(0, 1200),
      bullets: Array.isArray(parsed?.bullets) ? parsed.bullets.slice(0, 8).map((b) => String(b).slice(0, 220)) : [],
      copyText: parsed?.copyText ? String(parsed.copyText).slice(0, 1000) : null,
      action: safeAction,
      proposedAction: safeProposed,
    };
  }
);

// Export pure helpers for unit testing
exports._payhereHelpers = {
  md5Upper,
  generatePayHereCheckoutHash,
  verifyPayHereNotifySig,
  escapeHtml,
};
