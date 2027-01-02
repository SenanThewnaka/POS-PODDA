const test = require("node:test");
const assert = require("node:assert/strict");
const {
  isAdminAuth,
  validateSubscriptionUpdate,
  computeEffectiveStatus,
  computeDashboardMetrics,
} = require("../admin_helpers");

test("isAdminAuth grants access via admin or superAdmin custom claims", () => {
  assert.equal(isAdminAuth({ uid: "u1", token: { admin: true } }, ""), true);
  assert.equal(isAdminAuth({ uid: "u2", token: { superAdmin: true } }, ""), true);
  assert.equal(isAdminAuth({ uid: "u3", token: { admin: false } }, ""), false);
  assert.equal(isAdminAuth(null, "admin@pospodda.app"), false);
});

test("isAdminAuth checks verified email against ADMIN_EMAILS allowlist", () => {
  const allowlist = " boss@pospodda.app , ops@pospodda.app ";
  assert.equal(
    isAdminAuth({ uid: "u1", token: { email: "BOSS@pospodda.app", email_verified: true } }, allowlist),
    true
  );
  assert.equal(
    isAdminAuth({ uid: "u2", token: { email: "boss@pospodda.app", email_verified: false } }, allowlist),
    false
  );
  assert.equal(
    isAdminAuth({ uid: "u3", token: { email: "user@example.com", email_verified: true } }, allowlist),
    false
  );
});

test("isAdminAuth checks uid against ADMIN_UIDS allowlist", () => {
  const uidList = " uid-one , uid-two ";
  assert.equal(isAdminAuth({ uid: "uid-two", token: {} }, "", uidList), true);
  assert.equal(isAdminAuth({ uid: "uid-three", token: {} }, "", uidList), false);
});

test("validateSubscriptionUpdate handles add_days, extend_current, exact, and clear modes", () => {
  const now = new Date("2026-12-01T00:00:00.000Z");

  // add_days from now
  const resAdd = validateSubscriptionUpdate(
    {
      plan: "pro",
      subscriptionStatus: "active",
      billingCycle: "monthly",
      expiryMode: "add_days",
      durationDays: 30,
      reason: "  Promo upgrade  ",
    },
    {},
    now
  );
  assert.equal(resAdd.plan, "pro");
  assert.equal(resAdd.currentPlan, "pro");
  assert.equal(resAdd.reason, "Promo upgrade");
  assert.equal(resAdd.expiryDate.toISOString(), "2026-12-31T00:00:00.000Z");

  // extend_current when existing expiry is in the future
  const resExtendFuture = validateSubscriptionUpdate(
    {
      plan: "plus",
      subscriptionStatus: "active",
      billingCycle: "quarterly",
      expiryMode: "extend_current",
      durationDays: 90,
    },
    { expiryDate: "2026-12-10T00:00:00.000Z" },
    now
  );
  assert.equal(resExtendFuture.expiryDate.toISOString(), "2027-03-10T00:00:00.000Z");

  // extend_current when existing expiry is in the past falls back to now
  const resExtendPast = validateSubscriptionUpdate(
    {
      plan: "plus",
      subscriptionStatus: "active",
      billingCycle: "monthly",
      expiryMode: "extend_current",
      durationDays: 10,
    },
    { expiryDate: "2026-11-01T00:00:00.000Z" },
    now
  );
  assert.equal(resExtendPast.expiryDate.toISOString(), "2026-12-11T00:00:00.000Z");

  // exact date
  const resExact = validateSubscriptionUpdate(
    {
      plan: "trial",
      subscriptionStatus: "trial",
      billingCycle: "trial",
      expiryMode: "exact",
      expiryDate: "2027-01-15T12:00:00.000Z",
    },
    {},
    now
  );
  assert.equal(resExact.expiryDate.toISOString(), "2027-01-15T12:00:00.000Z");

  // clear on free plan
  const resClear = validateSubscriptionUpdate(
    {
      plan: "free",
      subscriptionStatus: "active",
      billingCycle: "lifetime",
      expiryMode: "clear",
    },
    {},
    now
  );
  assert.equal(resClear.expiryDate, null);
});

test("validateSubscriptionUpdate rejects invalid plan, status, cycle, or days", () => {
  const now = new Date("2026-12-01T00:00:00.000Z");
  assert.throws(
    () => validateSubscriptionUpdate({ plan: "enterprise", subscriptionStatus: "active", billingCycle: "monthly", expiryMode: "add_days", durationDays: 30 }, {}, now),
    /Invalid plan/
  );
  assert.throws(
    () => validateSubscriptionUpdate({ plan: "pro", subscriptionStatus: "paused", billingCycle: "monthly", expiryMode: "add_days", durationDays: 30 }, {}, now),
    /Invalid status/
  );
  assert.throws(
    () => validateSubscriptionUpdate({ plan: "pro", subscriptionStatus: "active", billingCycle: "weekly", expiryMode: "add_days", durationDays: 30 }, {}, now),
    /Invalid billingCycle/
  );
  assert.throws(
    () => validateSubscriptionUpdate({ plan: "pro", subscriptionStatus: "active", billingCycle: "monthly", expiryMode: "add_days", durationDays: 0 }, {}, now),
    /durationDays/
  );
  assert.throws(
    () => validateSubscriptionUpdate({ plan: "pro", subscriptionStatus: "active", billingCycle: "monthly", expiryMode: "clear" }, {}, now),
    /cleared/
  );
});

test("computeDashboardMetrics and computeEffectiveStatus aggregate users and checkouts", () => {
  const now = new Date("2026-12-01T00:00:00.000Z");
  const users = [
    {
      uid: "o1",
      role: "owner",
      plan: "pro",
      subscriptionStatus: "active",
      expiryDate: "2026-12-05T00:00:00.000Z", // expiring in 4 days
      shopName: "Shop One",
    },
    {
      uid: "o2",
      role: "owner",
      plan: "plus",
      subscriptionStatus: "active",
      expiryDate: "2027-02-01T00:00:00.000Z",
      shopName: "Shop Two",
    },
    {
      uid: "o3",
      role: "owner",
      plan: "trial",
      subscriptionStatus: "active",
      expiryDate: "2026-11-20T00:00:00.000Z", // expired
      shopName: "Shop Three",
    },
    {
      uid: "o4",
      role: "owner",
      plan: "trial",
      subscriptionStatus: "active",
      expiryDate: "2026-12-12T00:00:00.000Z", // active trial
    },
    {
      uid: "s1",
      role: "cashier",
      shopId: "o1",
      isActive: false,
    },
    {
      uid: "d1",
      role: "owner",
      isDeleted: true,
      plan: "pro",
    },
  ];

  const checkouts = [
    { checkoutId: "c1", status: "completed", amountCents: 290000 },
    { checkoutId: "c2", status: "open", activatedAt: "2026-11-30T00:00:00.000Z", amountCents: 150000 },
    { checkoutId: "c3", status: "open", amountCents: 790000 },
    { checkoutId: "c4", status: "failed", amountCents: 420000 },
  ];

  assert.equal(computeEffectiveStatus(users[0], now), "active");
  assert.equal(computeEffectiveStatus(users[2], now), "expired");
  assert.equal(computeEffectiveStatus(users[4], now), "suspended");
  assert.equal(computeEffectiveStatus(users[5], now), "deleted");

  const metrics = computeDashboardMetrics(users, checkouts, now);
  assert.equal(metrics.totalOwners, 4);
  assert.equal(metrics.totalStaff, 1);
  assert.equal(metrics.deletedUsers, 1);
  assert.equal(metrics.suspendedUsers, 1);
  assert.deepEqual(metrics.planCounts, { pro: 1, plus: 1, trial: 2, free: 0 });
  assert.equal(metrics.activePaidCount, 2);
  assert.equal(metrics.activeTrialCount, 1);
  assert.equal(metrics.expiredCount, 1);
  assert.equal(metrics.expiringSoon.length, 1);
  assert.equal(metrics.expiringSoon[0].uid, "o1");
  assert.equal(metrics.expiringSoon[0].daysLeft, 4);
  assert.equal(metrics.totalRevenueLkr, 4400);
  assert.equal(metrics.completedPaymentsCount, 2);
  assert.equal(metrics.pendingPaymentsCount, 1);
  assert.equal(metrics.failedPaymentsCount, 1);
});
