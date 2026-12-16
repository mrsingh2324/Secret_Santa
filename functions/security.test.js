const test = require("node:test");
const assert = require("node:assert/strict");
const {
  MAX_REVEAL_FAILURES,
  REVEAL_LOCKOUT_MS,
  createInvitationToken,
  getRevealAttemptState,
  hashInvitationToken,
  hashSecret,
  verifySecret,
} = require("./security");

test("invitation tokens are high entropy and are represented by a one-way digest", () => {
  const token = createInvitationToken();
  const digest = hashInvitationToken(token);

  assert.equal(Buffer.from(token, "base64url").length, 32);
  assert.notEqual(digest, token);
  assert.equal(hashInvitationToken(token), digest);
});

test("secret verification checks a salted hash without accepting malformed hashes", () => {
  const hash = hashSecret("a strong private code");

  assert.equal(verifySecret("a strong private code", hash), true);
  assert.equal(verifySecret("wrong code", hash), false);
  assert.equal(verifySecret("anything", "not-a-valid-hash"), false);
});

test("reveal attempts reset after the window and lock for a bounded period", () => {
  const nowMs = 1_000_000;
  const freshAttempt = getRevealAttemptState(null, nowMs);
  assert.deepEqual(freshAttempt, {
    blocked: false,
    failures: 0,
    windowStartedAtMs: nowMs,
  });

  const lockedAttempt = getRevealAttemptState({
    failures: MAX_REVEAL_FAILURES,
    windowStartedAt: { toMillis: () => nowMs - 1000 },
    blockedUntil: { toMillis: () => nowMs + REVEAL_LOCKOUT_MS },
  }, nowMs);
  assert.equal(lockedAttempt.blocked, true);

  const expiredWindow = getRevealAttemptState({
    failures: MAX_REVEAL_FAILURES,
    windowStartedAt: { toMillis: () => nowMs - 16 * 60 * 1000 },
    blockedUntil: null,
  }, nowMs);
  assert.equal(expiredWindow.failures, 0);
});
