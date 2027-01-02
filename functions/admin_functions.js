const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { getApps, initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore, FieldValue, Timestamp } = require("firebase-admin/firestore");
const {
  isAdminAuth,
  validateSubscriptionUpdate,
  serializeTimestamp,
  computeEffectiveStatus,
  computeDashboardMetrics,
} = require("./admin_helpers");

if (!getApps().length) initializeApp();
const db = getFirestore();

function requireAdmin(request) {
  if (!request.auth || !request.auth.uid) {
    throw new HttpsError("unauthenticated", "Authentication required.");
  }
  if (!isAdminAuth(request.auth)) {
    throw new HttpsError("permission-denied", "Platform admin privileges required.");
  }
  return {
    uid: request.auth.uid,
    email: String(request.auth.token?.email || ""),
  };
}

function serializeUser(docId, data, staffCountMap = null, now = new Date()) {
  const uid = data.uid || docId;
  const plan = String(data.plan || data.currentPlan || "trial").toLowerCase();
  return {
    uid,
    email: data.email || "",
    name: data.name || "",
    mobile: data.mobile || "",
    role: data.role || "owner",
    shopId: data.shopId || uid,
    shopCode: data.shopCode || "",
    shopName: data.shopName || "",
    shopAddress: data.shopAddress || "",
    shopMobile: data.shopMobile || "",
    username: data.username || "",
    isActive: data.isActive !== false,
    isDeleted: data.isDeleted === true,
    deletedAt: serializeTimestamp(data.deletedAt),
    isVerified: data.isVerified !== false,
    isVatRegistered: data.isVatRegistered === true,
    vatNumber: data.vatNumber || "",
    vatPercentage: typeof data.vatPercentage === "number" ? data.vatPercentage : 18,
    plan,
    subscriptionStatus: String(data.subscriptionStatus || "active").toLowerCase(),
    billingCycle: String(data.billingCycle || "trial").toLowerCase(),
    expiryDate: serializeTimestamp(data.expiryDate),
    effectiveStatus: computeEffectiveStatus(data, now),
    activeSessionId: data.activeSessionId || null,
    activeDeviceName: data.activeDeviceName || null,
    lastSessionClaimedAt: serializeTimestamp(data.lastSessionClaimedAt),
    staffCount: staffCountMap ? (staffCountMap.get(uid) || 0) : undefined,
  };
}

function serializeCheckout(docId, data) {
  return {
    checkoutId: data.checkoutId || docId,
    paymentId: data.paymentId || null,
    userId: data.userId || "",
    tier: data.tier || "",
    cycleKey: data.cycleKey || "",
    durationDays: Number(data.durationDays || 0),
    amountCents: Number(data.amountCents || 0),
    amountLkr: Math.round(Number(data.amountCents || 0)) / 100,
    currency: data.currency || "LKR",
    itemDescription: data.itemDescription || "",
    customerName: data.customerName || "",
    customerEmail: data.customerEmail || "",
    customerPhone: data.customerPhone || "",
    status: data.status || "open",
    paymentStatus: data.paymentStatus || null,
    provider: data.provider || "payhere",
    createdAt: serializeTimestamp(data.createdAt),
    activatedAt: serializeTimestamp(data.activatedAt),
  };
}

async function writeAuditLog({ admin, action, targetUid = null, targetEmail = null, before = null, after = null, reason = "" }) {
  try {
    await db.collection("admin_audit_logs").add({
      action,
      adminUid: admin.uid,
      adminEmail: admin.email,
      targetUid,
      targetEmail,
      before,
      after,
      reason: String(reason || "").slice(0, 300),
      timestamp: FieldValue.serverTimestamp(),
    });
  } catch (err) {
    console.error("Failed to write admin audit log:", err.message);
  }
}

exports.adminGetDashboard = onCall({ cors: true, invoker: "public" }, async (request) => {
  const admin = requireAdmin(request);
  const now = new Date();

  const [usersSnap, checkoutsSnap] = await Promise.all([
    db.collection("users").get(),
    db.collection("subscription_checkouts").orderBy("createdAt", "desc").get(),
  ]);

  const users = usersSnap.docs.map((d) => ({ uid: d.id, ...d.data() }));
  const checkouts = checkoutsSnap.docs.map((d) => ({ checkoutId: d.id, ...d.data() }));

  const metrics = computeDashboardMetrics(users, checkouts, now);
  const recentCheckouts = checkouts.slice(0, 10).map((c) => serializeCheckout(c.checkoutId, c));

  const staffCountMap = new Map();
  for (const u of users) {
    if (u.isDeleted === true) continue;
    if (String(u.role || "owner").toLowerCase() !== "owner" && u.shopId) {
      staffCountMap.set(u.shopId, (staffCountMap.get(u.shopId) || 0) + 1);
    }
  }

  const recentOwners = users
    .filter((u) => String(u.role || "owner").toLowerCase() === "owner" && u.isDeleted !== true)
    .slice(0, 10)
    .map((u) => serializeUser(u.uid, u, staffCountMap, now));

  return {
    admin,
    metrics,
    recentCheckouts,
    recentOwners,
  };
});

exports.adminListUsers = onCall({ cors: true, invoker: "public" }, async (request) => {
  requireAdmin(request);
  const data = request.data || {};
  const roleFilter = String(data.roleFilter || "owners").toLowerCase();
  const search = String(data.search || "").trim().toLowerCase();
  const planFilter = String(data.planFilter || "all").toLowerCase();
  const statusFilter = String(data.statusFilter || "all").toLowerCase();
  const limit = Math.min(Math.max(Number(data.limit) || 200, 1), 500);
  const now = new Date();

  const usersSnap = await db.collection("users").get();
  const allDocs = usersSnap.docs.map((d) => ({ id: d.id, data: d.data() }));

  const staffCountMap = new Map();
  for (const { data: u } of allDocs) {
    if (u.isDeleted === true) continue;
    if (String(u.role || "owner").toLowerCase() !== "owner" && u.shopId) {
      staffCountMap.set(u.shopId, (staffCountMap.get(u.shopId) || 0) + 1);
    }
  }

  const serialized = [];
  for (const { id, data: u } of allDocs) {
    const role = String(u.role || "owner").toLowerCase();
    if (roleFilter === "owners" && role !== "owner") continue;

    const item = serializeUser(id, u, staffCountMap, now);

    if (planFilter !== "all" && item.plan !== planFilter) continue;
    if (statusFilter !== "all" && item.effectiveStatus !== statusFilter) continue;

    if (search) {
      const haystack = [
        item.uid,
        item.name,
        item.email,
        item.shopName,
        item.shopCode,
        item.mobile,
        item.shopMobile,
        item.username,
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(search)) continue;
    }

    serialized.push(item);
  }

  serialized.sort((a, b) => {
    const nameA = (a.shopName || a.name || a.email || "").toLowerCase();
    const nameB = (b.shopName || b.name || b.email || "").toLowerCase();
    return nameA.localeCompare(nameB);
  });

  return {
    users: serialized.slice(0, limit),
    totalMatched: serialized.length,
  };
});

exports.adminGetShopDetails = onCall({ cors: true, invoker: "public" }, async (request) => {
  requireAdmin(request);
  const uid = typeof request.data?.uid === "string" ? request.data.uid.trim() : "";
  if (!uid || uid.includes("/")) {
    throw new HttpsError("invalid-argument", "Valid uid is required.");
  }

  const ownerDoc = await db.collection("users").doc(uid).get();
  if (!ownerDoc.exists) {
    throw new HttpsError("not-found", "User document not found.");
  }

  const ownerData = ownerDoc.data();
  const shopId = ownerData.shopId || uid;
  const now = new Date();

  const [
    staffSnap,
    shopDoc,
    productsCountSnap,
    customersCountSnap,
    salesCountSnap,
    shiftsCountSnap,
    statsSnap,
    checkoutsSnap,
  ] = await Promise.all([
    db.collection("users").where("shopId", "==", shopId).get(),
    db.collection("shops").doc(shopId).get(),
    db.collection("users").doc(shopId).collection("products").count().get(),
    db.collection("users").doc(shopId).collection("customers").count().get(),
    db.collection("shops").doc(shopId).collection("sales").count().get(),
    db.collection("shops").doc(shopId).collection("shifts").count().get(),
    db.collection("shops").doc(shopId).collection("stats").get(),
    db.collection("subscription_checkouts").where("userId", "==", shopId).get(),
  ]);

  let trialRecord = null;
  if (ownerData.email) {
    const trialDoc = await db.collection("trial_history").doc(String(ownerData.email).toLowerCase()).get();
    if (trialDoc.exists) {
      const td = trialDoc.data();
      trialRecord = {
        email: td.email || trialDoc.id,
        uid: td.uid || "",
        hasUsedTrial: td.hasUsedTrial === true,
        accountDeleted: td.accountDeleted === true,
        trialExpiryDate: serializeTimestamp(td.trialExpiryDate),
      };
    }
  }

  const staff = staffSnap.docs
    .filter((d) => d.id !== shopId && String(d.data().role || "").toLowerCase() !== "owner")
    .map((d) => serializeUser(d.id, d.data(), null, now));

  const payments = checkoutsSnap.docs
    .map((d) => serializeCheckout(d.id, d.data()))
    .sort((a, b) => {
      const tA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return tB - tA;
    })
    .slice(0, 25);

  const statsDocs = statsSnap.docs.map((d) => ({
    id: d.id,
    ...d.data(),
    updatedAt: serializeTimestamp(d.data().updatedAt),
  }));

  return {
    owner: serializeUser(ownerDoc.id, ownerData, null, now),
    shopDoc: shopDoc.exists ? { id: shopDoc.id, ...shopDoc.data() } : null,
    counts: {
      products: productsCountSnap.data().count || 0,
      customers: customersCountSnap.data().count || 0,
      sales: salesCountSnap.data().count || 0,
      shifts: shiftsCountSnap.data().count || 0,
    },
    stats: statsDocs,
    staff,
    payments,
    trialRecord,
  };
});

exports.adminUpdateSubscription = onCall({ cors: true, invoker: "public" }, async (request) => {
  const admin = requireAdmin(request);
  const input = request.data || {};
  const uid = typeof input.uid === "string" ? input.uid.trim() : "";
  if (!uid || uid.includes("/")) {
    throw new HttpsError("invalid-argument", "Valid uid is required.");
  }

  const userRef = db.collection("users").doc(uid);
  const userDoc = await userRef.get();
  if (!userDoc.exists) {
    throw new HttpsError("not-found", "Target user does not exist.");
  }

  const existing = userDoc.data();
  let validated;
  try {
    validated = validateSubscriptionUpdate(input, existing, new Date());
  } catch (err) {
    throw new HttpsError("invalid-argument", err.message);
  }

  const updatePayload = {
    plan: validated.plan,
    currentPlan: validated.currentPlan,
    subscriptionStatus: validated.subscriptionStatus,
    billingCycle: validated.billingCycle,
    expiryDate: validated.expiryDate ? Timestamp.fromDate(validated.expiryDate) : null,
  };

  await userRef.update(updatePayload);

  await writeAuditLog({
    admin,
    action: "UPDATE_SUBSCRIPTION",
    targetUid: uid,
    targetEmail: existing.email || null,
    before: {
      plan: existing.plan || existing.currentPlan || null,
      subscriptionStatus: existing.subscriptionStatus || null,
      billingCycle: existing.billingCycle || null,
      expiryDate: serializeTimestamp(existing.expiryDate),
    },
    after: {
      plan: validated.plan,
      subscriptionStatus: validated.subscriptionStatus,
      billingCycle: validated.billingCycle,
      expiryDate: validated.expiryDate ? validated.expiryDate.toISOString() : null,
    },
    reason: validated.reason,
  });

  return {
    success: true,
    uid,
    plan: validated.plan,
    subscriptionStatus: validated.subscriptionStatus,
    billingCycle: validated.billingCycle,
    expiryDate: validated.expiryDate ? validated.expiryDate.toISOString() : null,
  };
});

exports.adminToggleUserStatus = onCall({ cors: true, invoker: "public" }, async (request) => {
  const admin = requireAdmin(request);
  const input = request.data || {};
  const uid = typeof input.uid === "string" ? input.uid.trim() : "";
  if (!uid || uid.includes("/") || typeof input.isActive !== "boolean") {
    throw new HttpsError("invalid-argument", "Valid uid and boolean isActive are required.");
  }

  const userRef = db.collection("users").doc(uid);
  const userDoc = await userRef.get();
  if (!userDoc.exists) {
    throw new HttpsError("not-found", "Target user does not exist.");
  }

  const existing = userDoc.data();
  const nextActive = input.isActive;
  const disableAuth = input.disableAuth === true;

  await userRef.update({ isActive: nextActive });

  if (disableAuth) {
    try {
      await getAuth().updateUser(uid, { disabled: !nextActive });
    } catch (err) {
      if (err.code !== "auth/user-not-found") {
        console.warn("Could not toggle Firebase Auth disabled state:", err.message);
      }
    }
  }

  await writeAuditLog({
    admin,
    action: nextActive ? "REACTIVATE_USER" : "SUSPEND_USER",
    targetUid: uid,
    targetEmail: existing.email || null,
    before: { isActive: existing.isActive !== false },
    after: { isActive: nextActive, authToggled: disableAuth },
    reason: typeof input.reason === "string" ? input.reason.trim() : "",
  });

  return { success: true, uid, isActive: nextActive };
});

exports.adminClearDeviceSession = onCall({ cors: true, invoker: "public" }, async (request) => {
  const admin = requireAdmin(request);
  const input = request.data || {};
  const uid = typeof input.uid === "string" ? input.uid.trim() : "";
  if (!uid || uid.includes("/")) {
    throw new HttpsError("invalid-argument", "Valid uid is required.");
  }

  const userRef = db.collection("users").doc(uid);
  const userDoc = await userRef.get();
  if (!userDoc.exists) {
    throw new HttpsError("not-found", "Target user does not exist.");
  }

  const existing = userDoc.data();
  await userRef.update({
    activeSessionId: null,
    activeDeviceName: null,
    lastSessionClaimedAt: null,
  });

  await writeAuditLog({
    admin,
    action: "CLEAR_DEVICE_SESSION",
    targetUid: uid,
    targetEmail: existing.email || null,
    before: {
      activeSessionId: existing.activeSessionId || null,
      activeDeviceName: existing.activeDeviceName || null,
    },
    after: { activeSessionId: null, activeDeviceName: null },
    reason: typeof input.reason === "string" ? input.reason.trim() : "",
  });

  return { success: true, uid };
});

exports.adminListPayments = onCall({ cors: true, invoker: "public" }, async (request) => {
  requireAdmin(request);
  const data = request.data || {};
  const statusFilter = String(data.statusFilter || "all").toLowerCase();
  const limit = Math.min(Math.max(Number(data.limit) || 200, 1), 500);

  const snap = await db.collection("subscription_checkouts").orderBy("createdAt", "desc").limit(limit).get();
  const payments = [];

  for (const doc of snap.docs) {
    const item = serializeCheckout(doc.id, doc.data());
    const st = String(item.status || "").toLowerCase();
    const isCompleted = st === "completed" || Boolean(item.activatedAt);
    if (statusFilter === "completed" && !isCompleted) continue;
    if (statusFilter === "open" && (isCompleted || st === "failed" || st === "canceled" || st === "cancelled")) continue;
    if (statusFilter === "failed" && st !== "failed" && st !== "canceled" && st !== "cancelled") continue;
    payments.push(item);
  }

  return { payments };
});

exports.adminListTrials = onCall({ cors: true, invoker: "public" }, async (request) => {
  requireAdmin(request);
  const limit = Math.min(Math.max(Number(request.data?.limit) || 200, 1), 500);
  const snap = await db.collection("trial_history").limit(limit).get();
  const trials = snap.docs.map((d) => {
    const data = d.data();
    return {
      email: data.email || d.id,
      uid: data.uid || "",
      hasUsedTrial: data.hasUsedTrial === true,
      accountDeleted: data.accountDeleted === true,
      trialExpiryDate: serializeTimestamp(data.trialExpiryDate),
    };
  });
  return { trials };
});

exports.adminDeleteTrialRecord = onCall({ cors: true, invoker: "public" }, async (request) => {
  const admin = requireAdmin(request);
  const input = request.data || {};
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  if (!email || email.includes("/")) {
    throw new HttpsError("invalid-argument", "Valid email is required.");
  }

  const ref = db.collection("trial_history").doc(email);
  const doc = await ref.get();
  if (!doc.exists) {
    throw new HttpsError("not-found", "Trial history record not found.");
  }

  const existing = doc.data();
  await ref.delete();

  await writeAuditLog({
    admin,
    action: "RESET_TRIAL_HISTORY",
    targetUid: existing.uid || null,
    targetEmail: email,
    before: {
      hasUsedTrial: existing.hasUsedTrial === true,
      trialExpiryDate: serializeTimestamp(existing.trialExpiryDate),
    },
    after: null,
    reason: typeof input.reason === "string" ? input.reason.trim() : "",
  });

  return { success: true, email };
});

exports.adminListAuditLogs = onCall({ cors: true, invoker: "public" }, async (request) => {
  requireAdmin(request);
  const limit = Math.min(Math.max(Number(request.data?.limit) || 100, 1), 300);
  const snap = await db.collection("admin_audit_logs").orderBy("timestamp", "desc").limit(limit).get();
  const logs = snap.docs.map((d) => {
    const data = d.data();
    return {
      id: d.id,
      action: data.action || "",
      adminUid: data.adminUid || "",
      adminEmail: data.adminEmail || "",
      targetUid: data.targetUid || null,
      targetEmail: data.targetEmail || null,
      before: data.before || null,
      after: data.after || null,
      reason: data.reason || "",
      timestamp: serializeTimestamp(data.timestamp),
    };
  });
  return { logs };
});
