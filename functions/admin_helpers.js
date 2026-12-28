/**
 * Pure, unit-testable helpers for the POS Podda Platform Admin Panel.
 */

const ALLOWED_PLANS = ["free", "trial", "plus", "pro"];
const ALLOWED_STATUSES = ["active", "trial", "inactive", "expired"];
const ALLOWED_CYCLES = ["monthly", "quarterly", "semi_annual", "yearly", "lifetime", "trial"];

/**
 * Parses a Firestore Timestamp, JS Date, ISO string, or { _seconds } object into a Date.
 * Returns null if missing or invalid.
 */
function toDateSafe(val) {
  if (!val) return null;
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? null : val;
  }
  if (typeof val.toDate === "function") {
    const d = val.toDate();
    return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
  }
  if (typeof val._seconds === "number") {
    const d = new Date(val._seconds * 1000);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof val.seconds === "number") {
    const d = new Date(val.seconds * 1000);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof val === "string" || typeof val === "number") {
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

/**
 * Converts a Firestore Timestamp, Date, or ISO string to an ISO string or null.
 */
function serializeTimestamp(val) {
  const d = toDateSafe(val);
  return d ? d.toISOString() : null;
}

/**
 * Checks whether a Firebase Functions request.auth object belongs to a platform admin.
 * Grants access if:
 * 1. Custom claim `admin === true` or `superAdmin === true`, OR
 * 2. `auth.uid` is in `envAdminUids` comma-separated list, OR
 * 3. `email_verified === true` and lowercased email is in `envAdminEmails` comma-separated list.
 */
function isAdminAuth(auth, envAdminEmails = process.env.ADMIN_EMAILS, envAdminUids = process.env.ADMIN_UIDS) {
  if (!auth || !auth.uid) return false;
  const token = auth.token || {};
  if (token.admin === true || token.superAdmin === true) {
    return true;
  }
  const uidAllowlist = String(envAdminUids || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (uidAllowlist.includes(String(auth.uid).trim())) {
    return true;
  }
  if (token.email_verified === true && typeof token.email === "string" && token.email.trim()) {
    const email = token.email.trim().toLowerCase();
    const allowlist = String(envAdminEmails || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (allowlist.includes(email)) {
      return true;
    }
  }
  return false;
}

/**
 * Validates and normalizes an admin subscription update payload.
 * Returns `{ plan, currentPlan, subscriptionStatus, billingCycle, expiryDate, reason }`.
 */
function validateSubscriptionUpdate(input, existingUserData = {}, now = new Date()) {
  if (!input || typeof input !== "object") {
    throw new Error("Invalid subscription update payload.");
  }

  const plan = typeof input.plan === "string" ? input.plan.trim().toLowerCase() : "";
  if (!ALLOWED_PLANS.includes(plan)) {
    throw new Error(`Invalid plan '${input.plan}'. Allowed: ${ALLOWED_PLANS.join(", ")}.`);
  }

  const subscriptionStatus = typeof input.subscriptionStatus === "string"
    ? input.subscriptionStatus.trim().toLowerCase()
    : "";
  if (!ALLOWED_STATUSES.includes(subscriptionStatus)) {
    throw new Error(`Invalid status '${input.subscriptionStatus}'. Allowed: ${ALLOWED_STATUSES.join(", ")}.`);
  }

  const billingCycle = typeof input.billingCycle === "string"
    ? input.billingCycle.trim().toLowerCase()
    : "";
  if (!ALLOWED_CYCLES.includes(billingCycle)) {
    throw new Error(`Invalid billingCycle '${input.billingCycle}'. Allowed: ${ALLOWED_CYCLES.join(", ")}.`);
  }

  const expiryMode = typeof input.expiryMode === "string" ? input.expiryMode.trim().toLowerCase() : "exact";
  let resolvedExpiry = null;

  if (expiryMode === "exact") {
    if (input.expiryDate === null || input.expiryDate === undefined || input.expiryDate === "") {
      if (plan !== "free" && subscriptionStatus !== "expired" && subscriptionStatus !== "inactive") {
        throw new Error("Exact expiryDate is required for active paid or trial plans.");
      }
      resolvedExpiry = null;
    } else {
      const parsed = toDateSafe(input.expiryDate);
      if (!parsed) {
        throw new Error("Invalid expiryDate format.");
      }
      resolvedExpiry = parsed;
    }
  } else if (expiryMode === "add_days" || expiryMode === "extend_current") {
    const days = Number(input.durationDays);
    if (!Number.isInteger(days) || days < 1 || days > 3650) {
      throw new Error("durationDays must be an integer between 1 and 3650.");
    }
    let base = now;
    if (expiryMode === "extend_current") {
      const existingExpiry = toDateSafe(existingUserData?.expiryDate);
      if (existingExpiry && existingExpiry.getTime() > now.getTime()) {
        base = existingExpiry;
      }
    }
    resolvedExpiry = new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
  } else if (expiryMode === "clear") {
    if (plan !== "free" && subscriptionStatus !== "expired" && subscriptionStatus !== "inactive") {
      throw new Error("Expiry can only be cleared when plan is 'free' or status is 'expired'/'inactive'.");
    }
    resolvedExpiry = null;
  } else {
    throw new Error(`Invalid expiryMode '${input.expiryMode}'.`);
  }

  const reason = typeof input.reason === "string"
    ? input.reason.trim().slice(0, 300)
    : "";

  return {
    plan,
    currentPlan: plan,
    subscriptionStatus,
    billingCycle,
    expiryDate: resolvedExpiry,
    reason,
  };
}

/**
 * Computes effective subscription status for a user record.
 */
function computeEffectiveStatus(user, now = new Date()) {
  if (user.isDeleted === true) return "deleted";
  if (user.isActive === false) return "suspended";
  const plan = String(user.plan || user.currentPlan || "trial").toLowerCase();
  const status = String(user.subscriptionStatus || "active").toLowerCase();
  const expiry = toDateSafe(user.expiryDate);
  const hasSupportedPlan = ALLOWED_PLANS.includes(plan);
  const hasActiveStatus = status === "active" || status === "trial";
  const hasExpiredDate = expiry !== null && expiry.getTime() <= now.getTime();
  const missingRequiredExpiry = plan !== "free" && expiry === null;
  if (!hasSupportedPlan || !hasActiveStatus || hasExpiredDate || missingRequiredExpiry) {
    return "expired";
  }
  return "active";
}

/**
 * Aggregates platform-wide metrics from user and checkout documents.
 */
function computeDashboardMetrics(users = [], checkouts = [], now = new Date()) {
  let totalOwners = 0;
  let totalStaff = 0;
  let deletedUsers = 0;
  let suspendedUsers = 0;
  const planCounts = { pro: 0, plus: 0, trial: 0, free: 0 };
  let activePaidCount = 0;
  let activeTrialCount = 0;
  let expiredCount = 0;
  const expiringSoon = [];

  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  const nowMs = now.getTime();

  for (const u of users) {
    if (u.isDeleted === true) {
      deletedUsers += 1;
      continue;
    }
    if (u.isActive === false) {
      suspendedUsers += 1;
    }

    const role = String(u.role || "owner").toLowerCase();
    if (role !== "owner") {
      totalStaff += 1;
      continue;
    }

    totalOwners += 1;
    const plan = String(u.plan || u.currentPlan || "trial").toLowerCase();
    if (Object.prototype.hasOwnProperty.call(planCounts, plan)) {
      planCounts[plan] += 1;
    }

    const effective = computeEffectiveStatus(u, now);
    const expiry = toDateSafe(u.expiryDate);

    if (effective === "expired") {
      if (plan !== "free") {
        expiredCount += 1;
      }
    } else if (effective === "active") {
      if (plan === "plus" || plan === "pro") {
        activePaidCount += 1;
      } else if (plan === "trial") {
        activeTrialCount += 1;
      }

      if (expiry && expiry.getTime() > nowMs && expiry.getTime() - nowMs <= sevenDaysMs) {
        expiringSoon.push({
          uid: u.uid || u.id || "",
          name: u.name || "",
          email: u.email || "",
          shopName: u.shopName || "",
          shopCode: u.shopCode || "",
          plan,
          subscriptionStatus: u.subscriptionStatus || "active",
          billingCycle: u.billingCycle || "",
          expiryDate: expiry.toISOString(),
          daysLeft: Math.max(0, Math.ceil((expiry.getTime() - nowMs) / (24 * 60 * 60 * 1000))),
        });
      }
    }
  }

  expiringSoon.sort((a, b) => new Date(a.expiryDate).getTime() - new Date(b.expiryDate).getTime());

  let totalRevenueLkr = 0;
  let completedPaymentsCount = 0;
  let pendingPaymentsCount = 0;
  let failedPaymentsCount = 0;

  for (const c of checkouts) {
    const status = String(c.status || "").toLowerCase();
    const isCompleted = status === "completed" || Boolean(c.activatedAt);
    if (isCompleted) {
      completedPaymentsCount += 1;
      totalRevenueLkr += Math.round(Number(c.amountCents || 0)) / 100;
    } else if (status === "failed" || status === "canceled" || status === "cancelled") {
      failedPaymentsCount += 1;
    } else {
      pendingPaymentsCount += 1;
    }
  }

  return {
    totalOwners,
    totalStaff,
    totalUsers: users.length,
    deletedUsers,
    suspendedUsers,
    planCounts,
    activePaidCount,
    activeTrialCount,
    expiredCount,
    expiringSoon,
    totalRevenueLkr,
    completedPaymentsCount,
    pendingPaymentsCount,
    failedPaymentsCount,
  };
}

module.exports = {
  ALLOWED_PLANS,
  ALLOWED_STATUSES,
  ALLOWED_CYCLES,
  toDateSafe,
  serializeTimestamp,
  isAdminAuth,
  validateSubscriptionUpdate,
  computeEffectiveStatus,
  computeDashboardMetrics,
};
