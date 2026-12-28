#!/usr/bin/env node
/**
 * Grant or revoke the `admin: true` custom claim on a Firebase Auth user by email.
 *
 * Usage:
 *   node functions/scripts/set_admin_claim.js admin@example.com
 *   node functions/scripts/set_admin_claim.js admin@example.com --revoke
 */

const { getApps, initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");

async function main() {
  const args = process.argv.slice(2);
  const email = args.find((a) => !a.startsWith("--"));
  const revoke = args.includes("--revoke");

  if (!email) {
    console.error("Usage: node functions/scripts/set_admin_claim.js <email> [--revoke]");
    process.exit(1);
  }

  if (!getApps().length) {
    initializeApp({
      projectId: process.env.GCLOUD_PROJECT || "pos-podda",
    });
  }

  const auth = getAuth();
  const user = await auth.getUserByEmail(email.trim());
  const existingClaims = user.customClaims || {};

  let nextClaims;
  if (revoke) {
    const { admin: _removed, superAdmin: _removedSuper, ...rest } = existingClaims;
    nextClaims = rest;
  } else {
    nextClaims = { ...existingClaims, admin: true };
  }

  await auth.setCustomUserClaims(user.uid, nextClaims);
  console.log(
    revoke
      ? `Revoked admin claim from ${user.email} (uid: ${user.uid}).`
      : `Granted admin: true claim to ${user.email} (uid: ${user.uid}).`
  );
  console.log("Note: The user must sign out and sign back in (or refresh their ID token) for the new claim to take effect.");
}

main().catch((err) => {
  console.error("Failed to update custom claims:", err.message);
  process.exit(1);
});
