const crypto = require("node:crypto");

const REVEAL_WINDOW_MS = 15 * 60 * 1000;
const REVEAL_LOCKOUT_MS = 15 * 60 * 1000;
const MAX_REVEAL_FAILURES = 5;

function hashSecret(secret) {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(secret, salt, 32);
  return `${salt.toString("hex")}:${derived.toString("hex")}`;
}

function verifySecret(secret, storedHash) {
  if (typeof storedHash !== "string") return false;
  const parts = storedHash.split(":");
  if (parts.length !== 2 || !/^[a-f\d]+$/i.test(parts[0]) || !/^[a-f\d]+$/i.test(parts[1])) {
    return false;
  }
  const salt = Buffer.from(parts[0], "hex");
  const expected = Buffer.from(parts[1], "hex");
  if (salt.length !== 16 || expected.length !== 32) return false;
  const actual = crypto.scryptSync(secret, salt, expected.length);
  return crypto.timingSafeEqual(expected, actual);
}

function createInvitationToken() {
  return crypto.randomBytes(32).toString("base64url");
}

function hashInvitationToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function getRevealAttemptState(attempt, nowMs) {
  const blockedUntilMs = attempt?.blockedUntil?.toMillis?.() || 0;
  if (blockedUntilMs > nowMs) {
    return { blocked: true, retryAfterMs: blockedUntilMs - nowMs };
  }

  const windowStartedAtMs = attempt?.windowStartedAt?.toMillis?.() || 0;
  if (!windowStartedAtMs || nowMs - windowStartedAtMs >= REVEAL_WINDOW_MS) {
    return { blocked: false, failures: 0, windowStartedAtMs: nowMs };
  }

  return {
    blocked: false,
    failures: Number.isSafeInteger(attempt?.failures) ? attempt.failures : 0,
    windowStartedAtMs,
  };
}

module.exports = {
  MAX_REVEAL_FAILURES,
  REVEAL_LOCKOUT_MS,
  createInvitationToken,
  getRevealAttemptState,
  hashInvitationToken,
  hashSecret,
  verifySecret,
};
