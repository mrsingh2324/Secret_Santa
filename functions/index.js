const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue, Timestamp } = require("firebase-admin/firestore");
const { createCircularAssignments } = require("./matching");
const {
  MAX_REVEAL_FAILURES,
  REVEAL_LOCKOUT_MS,
  createInvitationToken,
  getRevealAttemptState,
  hashInvitationToken,
  hashSecret,
  verifySecret,
} = require("./security");

initializeApp();

const db = getFirestore();

function requireAuth(request) {
  if (!request.auth?.uid) {
    throw new HttpsError("unauthenticated", "Sign in is required.");
  }
  return request.auth;
}

function requireText(value, field, maxLength = 200) {
  if (typeof value !== "string" || !value.trim()) {
    throw new HttpsError("invalid-argument", `${field} is required.`);
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw new HttpsError(
      "invalid-argument",
      `${field} must be ${maxLength} characters or fewer.`,
    );
  }
  return trimmed;
}

async function writeAudit(exchangeId, actorUid, action, resourceId, extra = {}) {
  await db.collection("auditEvents").add({
    exchangeId,
    actorUid,
    action,
    resourceId,
    ...extra,
    createdAt: FieldValue.serverTimestamp(),
  });
}

exports.getExchange = onCall(async (request) => {
  const auth = request.auth;
  const exchangeId = requireText(request.data?.exchangeId, "Exchange ID", 128);
  const exchangeSnap = await db.collection("exchanges").doc(exchangeId).get();

  if (!exchangeSnap.exists) {
    throw new HttpsError("not-found", "Exchange not found.");
  }

  const exchange = exchangeSnap.data();
  if (exchange.ownerUid !== auth?.uid) {
    let hasParticipantAccess = false;
    if (typeof request.data?.participantAccessToken === "string") {
      const participantQuery = await db.collection("exchangeMembers")
        .where("exchangeId", "==", exchangeId)
        .where(
          "participantTokenHash",
          "==",
          hashInvitationToken(request.data.participantAccessToken),
        )
        .limit(1)
        .get();
      hasParticipantAccess = !participantQuery.empty;
    }

    if (!hasParticipantAccess && typeof request.data?.invitationToken === "string") {
      const invitationQuery = await db.collection("exchangeInvitations")
        .where(
          "tokenHash",
          "==",
          hashInvitationToken(request.data.invitationToken),
        )
        .limit(1)
        .get();
      hasParticipantAccess = invitationQuery.docs.some((invitationDoc) => {
        const invitation = invitationDoc.data();
        return invitation.exchangeId === exchangeId &&
          invitation.status === "active" &&
          invitation.expiresAt.toMillis() > Date.now();
      });
    }

    if (!hasParticipantAccess) {
      throw new HttpsError("permission-denied", "A valid invitation or participant access is required.");
    }
  }

  const isOwner = exchange.ownerUid === auth?.uid;
  const memberSnap = isOwner
    ? await db.collection("exchangeMembers")
      .where("exchangeId", "==", exchangeId)
      .get()
    : null;

  const members = memberSnap
    ? memberSnap.docs
      .map((memberDoc) => ({ id: memberDoc.id, ...memberDoc.data() }))
      .filter((member) => member.status === "accepted")
    : null;

  if (!isOwner) {
    const participantCount = await db.collection("exchangeMembers")
      .where("exchangeId", "==", exchangeId)
      .where("status", "==", "accepted")
      .count()
      .get();
    return {
      exchangeId,
      name: exchange.name,
      status: exchange.status,
      participantCount: participantCount.data().count,
      isParticipant: typeof request.data?.participantAccessToken === "string",
    };
  }

  return {
    exchangeId,
    name: exchange.name,
    status: exchange.status,
    participantCount: members.length,
    isOwner: true,
    participants: members.map((member) => ({
      id: member.id,
      name: member.name,
      email: member.email || "",
    })),
  };
});

exports.createExchange = onCall(async (request) => {
  const auth = requireAuth(request);
  const name = requireText(request.data?.name, "Group name", 100);

  const exchangeRef = db.collection("exchanges").doc();
  await exchangeRef.set({
    ownerUid: auth.uid,
    name,
    status: "open",
    version: 1,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });

  await writeAudit(exchangeRef.id, auth.uid, "exchange.create", exchangeRef.id);
  return { exchangeId: exchangeRef.id };
});

exports.joinExchange = onCall(async (request) => {
  const exchangeId = requireText(request.data?.exchangeId, "Exchange ID", 128);
  const invitationToken = requireText(request.data?.invitationToken, "Invitation link", 128);
  const name = requireText(request.data?.name, "Name", 100);
  const revealCode = requireText(request.data?.revealCode, "Secret code", 128);
  if (revealCode.length < 8) {
    throw new HttpsError("invalid-argument", "Secret code must be at least 8 characters.");
  }
  const participantAccessToken = createInvitationToken();
  const normalizedName = name.toLocaleLowerCase("en-US");
  const email = typeof request.data?.email === "string"
    ? request.data.email.trim().slice(0, 254)
    : "";
  const wishlist = Array.isArray(request.data?.wishlist)
    ? request.data.wishlist
      .filter((item) => typeof item === "string" && item.trim())
      .map((item) => item.trim().slice(0, 200))
      .slice(0, 20)
    : [];

  const exchangeRef = db.collection("exchanges").doc(exchangeId);
  const memberRef = db.collection("exchangeMembers").doc();
  const auditRef = db.collection("auditEvents").doc();
  const tokenHash = hashInvitationToken(invitationToken);

  await db.runTransaction(async (transaction) => {
    const exchangeSnap = await transaction.get(exchangeRef);
    if (!exchangeSnap.exists) {
      throw new HttpsError("not-found", "Exchange not found.");
    }

    const exchange = exchangeSnap.data();
    if (exchange.status !== "open") {
      throw new HttpsError("failed-precondition", "Entries are closed.");
    }

    const invitationQuery = await transaction.get(
      db.collection("exchangeInvitations")
        .where("tokenHash", "==", tokenHash)
        .limit(1),
    );
    if (invitationQuery.empty) {
      throw new HttpsError("permission-denied", "This invitation link is invalid or expired.");
    }

    const invitationDoc = invitationQuery.docs[0];
    const invitation = invitationDoc.data();
    if (
      invitation.exchangeId !== exchangeId ||
      invitation.status !== "active" ||
      invitation.expiresAt.toMillis() <= Date.now() ||
      invitation.usedCount >= invitation.maxUses
    ) {
      throw new HttpsError("permission-denied", "This invitation link is invalid or expired.");
    }

    const duplicateQuery = await transaction.get(
      db.collection("exchangeMembers")
        .where("exchangeId", "==", exchangeId)
        .where("normalizedName", "==", normalizedName),
    );
    if (duplicateQuery.docs.some((memberDoc) => memberDoc.data().status === "accepted")) {
      throw new HttpsError("already-exists", "A participant with this name already joined.");
    }

    transaction.set(memberRef, {
      exchangeId,
      name,
      normalizedName,
      email,
      revealCodeHash: hashSecret(revealCode),
      participantTokenHash: hashInvitationToken(participantAccessToken),
      wishlist,
      status: "accepted",
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    transaction.update(exchangeRef, {
      version: FieldValue.increment(1),
      updatedAt: FieldValue.serverTimestamp(),
    });
    transaction.set(auditRef, {
      exchangeId,
      actorUid: null,
      actorType: "participant",
      action: "participant.join",
      resourceId: memberRef.id,
      createdAt: FieldValue.serverTimestamp(),
    });
    transaction.update(invitationDoc.ref, {
      usedCount: FieldValue.increment(1),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  return { memberId: memberRef.id, participantAccessToken };
});

exports.createExchangeInvitation = onCall(async (request) => {
  const auth = requireAuth(request);
  const exchangeId = requireText(request.data?.exchangeId, "Exchange ID", 128);
  const token = createInvitationToken();
  const invitationRef = db.collection("exchangeInvitations").doc();
  const exchangeRef = db.collection("exchanges").doc(exchangeId);
  const auditRef = db.collection("auditEvents").doc();
  const expiresAt = Timestamp.fromMillis(Date.now() + 90 * 24 * 60 * 60 * 1000);

  await db.runTransaction(async (transaction) => {
    const exchangeSnap = await transaction.get(exchangeRef);
    if (!exchangeSnap.exists) {
      throw new HttpsError("not-found", "Exchange not found.");
    }
    const exchange = exchangeSnap.data();
    if (exchange.ownerUid !== auth.uid) {
      throw new HttpsError("permission-denied", "Only the organizer can create invitations.");
    }
    if (exchange.status !== "open") {
      throw new HttpsError("failed-precondition", "This exchange is not accepting participants.");
    }

    const activeInvitations = await transaction.get(
      db.collection("exchangeInvitations")
        .where("exchangeId", "==", exchangeId)
        .where("status", "==", "active"),
    );
    for (const activeInvitation of activeInvitations.docs) {
      transaction.update(activeInvitation.ref, {
        status: "revoked",
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    transaction.set(invitationRef, {
      exchangeId,
      tokenHash: hashInvitationToken(token),
      status: "active",
      usedCount: 0,
      maxUses: 500,
      expiresAt,
      createdBy: auth.uid,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    transaction.set(auditRef, {
      exchangeId,
      actorUid: auth.uid,
      action: "invitation.create",
      resourceId: invitationRef.id,
      expiresAt,
      createdAt: FieldValue.serverTimestamp(),
    });
  });

  return { invitationToken: token, expiresAt: expiresAt.toDate().toISOString() };
});

exports.withdrawParticipant = onCall(async (request) => {
  const exchangeId = requireText(request.data?.exchangeId, "Exchange ID", 128);
  const participantAccessToken = requireText(
    request.data?.participantAccessToken,
    "Participant access",
    128,
  );
  const exchangeRef = db.collection("exchanges").doc(exchangeId);
  const auditRef = db.collection("auditEvents").doc();

  await db.runTransaction(async (transaction) => {
    const exchangeSnap = await transaction.get(exchangeRef);
    if (!exchangeSnap.exists) {
      throw new HttpsError("not-found", "Exchange not found.");
    }

    const exchange = exchangeSnap.data();
    if (exchange.status !== "open") {
      throw new HttpsError(
        "failed-precondition",
        "Participants can only withdraw before matching.",
      );
    }

    const memberQuery = await transaction.get(
      db.collection("exchangeMembers")
        .where("exchangeId", "==", exchangeId)
        .where(
          "participantTokenHash",
          "==",
          hashInvitationToken(participantAccessToken),
        )
        .where("status", "==", "accepted"),
    );
    if (memberQuery.empty) {
      throw new HttpsError("not-found", "Active participation was not found.");
    }

    const memberDoc = memberQuery.docs[0];
    transaction.update(memberDoc.ref, {
      status: "withdrawn",
      updatedAt: FieldValue.serverTimestamp(),
    });
    transaction.update(exchangeRef, {
      version: FieldValue.increment(1),
      updatedAt: FieldValue.serverTimestamp(),
    });
    transaction.set(auditRef, {
      exchangeId,
      actorUid: null,
      actorType: "participant",
      action: "participant.withdraw",
      resourceId: memberDoc.id,
      createdAt: FieldValue.serverTimestamp(),
    });
  });

  return { withdrawn: true };
});

exports.cancelExchange = onCall(async (request) => {
  const auth = requireAuth(request);
  const exchangeId = requireText(request.data?.exchangeId, "Exchange ID", 128);
  const exchangeRef = db.collection("exchanges").doc(exchangeId);
  const auditRef = db.collection("auditEvents").doc();

  await db.runTransaction(async (transaction) => {
    const exchangeSnap = await transaction.get(exchangeRef);
    if (!exchangeSnap.exists) {
      throw new HttpsError("not-found", "Exchange not found.");
    }

    const exchange = exchangeSnap.data();
    if (exchange.ownerUid !== auth.uid) {
      throw new HttpsError(
        "permission-denied",
        "Only the organizer can cancel this exchange.",
      );
    }
    if (!["open", "matched"].includes(exchange.status)) {
      throw new HttpsError("failed-precondition", "This exchange cannot be cancelled.");
    }

    transaction.update(exchangeRef, {
      status: "cancelled",
      version: FieldValue.increment(1),
      cancelledAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    transaction.set(auditRef, {
      exchangeId,
      actorUid: auth.uid,
      action: "exchange.cancel",
      resourceId: exchangeId,
      previousStatus: exchange.status,
      createdAt: FieldValue.serverTimestamp(),
    });
  });

  return { cancelled: true };
});

exports.finalizeMatching = onCall(async (request) => {
  const auth = requireAuth(request);
  const exchangeId = requireText(request.data?.exchangeId, "Exchange ID", 128);
  const exchangeRef = db.collection("exchanges").doc(exchangeId);
  const operationRef = db.collection("matchingOperations").doc();

  await db.runTransaction(async (transaction) => {
    const exchangeSnap = await transaction.get(exchangeRef);
    if (!exchangeSnap.exists) {
      throw new HttpsError("not-found", "Exchange not found.");
    }

    const exchange = exchangeSnap.data();
    if (exchange.ownerUid !== auth.uid) {
      throw new HttpsError("permission-denied", "Only the organizer can generate matches.");
    }
    if (exchange.status === "matched") {
      throw new HttpsError("failed-precondition", "Matches were already generated.");
    }
    if (exchange.status !== "open") {
      throw new HttpsError("failed-precondition", "This exchange is not accepting matches.");
    }

    const membersSnap = await transaction.get(
      db.collection("exchangeMembers").where("exchangeId", "==", exchangeId),
    );
    const members = membersSnap.docs
      .map((memberDoc) => ({ id: memberDoc.id, ...memberDoc.data() }))
      .filter((member) => member.status === "accepted");

    if (members.length < 2) {
      throw new HttpsError("failed-precondition", "At least two participants are required.");
    }

    let assignments;
    try {
      assignments = createCircularAssignments(members);
    } catch (err) {
      throw new HttpsError("failed-precondition", err.message);
    }
    transaction.set(operationRef, {
      exchangeId,
      requestedBy: auth.uid,
      status: "success",
      inputVersion: exchange.version,
      participantIds: members.map((member) => member.id),
      createdAt: FieldValue.serverTimestamp(),
      completedAt: FieldValue.serverTimestamp(),
    });

    for (const assignment of assignments) {
      const assignmentRef = db.collection("exchangeAssignments").doc();
      transaction.set(assignmentRef, {
        exchangeId,
        matchingOperationId: operationRef.id,
        giverMemberId: assignment.giverMemberId,
        recipientMemberId: assignment.recipientMemberId,
        status: "locked",
        createdAt: FieldValue.serverTimestamp(),
      });
    }

    transaction.update(exchangeRef, {
      status: "matched",
      version: FieldValue.increment(1),
      matchedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
  });

  await writeAudit(exchangeId, auth.uid, "exchange.match", operationRef.id);
  return { operationId: operationRef.id };
});

exports.revealAssignment = onCall(async (request) => {
  const exchangeId = requireText(request.data?.exchangeId, "Exchange ID", 128);
  const revealCode = requireText(request.data?.revealCode, "Secret code", 128);
  const participantAccessToken = requireText(
    request.data?.participantAccessToken,
    "Participant access",
    128,
  );

  const exchangeRef = db.collection("exchanges").doc(exchangeId);
  const attemptRef = db.collection("revealAttempts")
    .doc(hashInvitationToken(
      `${exchangeId}:${hashInvitationToken(participantAccessToken)}`,
    ));
  const memberQuery = db.collection("exchangeMembers")
    .where("exchangeId", "==", exchangeId)
    .where(
      "participantTokenHash",
      "==",
      hashInvitationToken(participantAccessToken),
    )
    .limit(1);
  const nowMs = Date.now();

  const result = await db.runTransaction(async (transaction) => {
    const [exchangeSnap, attemptSnap, memberSnap] = await Promise.all([
      transaction.get(exchangeRef),
      transaction.get(attemptRef),
      transaction.get(memberQuery),
    ]);

    if (!exchangeSnap.exists) {
      return { kind: "not-found" };
    }
    const exchange = exchangeSnap.data();
    if (exchange.status === "cancelled") {
      return { kind: "cancelled" };
    }
    if (exchange.status !== "matched") {
      return { kind: "not-matched" };
    }

    const attemptState = getRevealAttemptState(
      attemptSnap.exists ? attemptSnap.data() : null,
      nowMs,
    );
    if (attemptState.blocked) {
      return { kind: "locked", retryAfterMs: attemptState.retryAfterMs };
    }
    if (memberSnap.empty) {
      return { kind: "not-member" };
    }

    const memberDoc = memberSnap.docs[0];
    const member = memberDoc.data();
    if (member.status !== "accepted") {
      return { kind: "not-member" };
    }
    if (!verifySecret(revealCode, member.revealCodeHash)) {
      const failures = attemptState.failures + 1;
      const blockedUntil = failures >= MAX_REVEAL_FAILURES
        ? Timestamp.fromMillis(nowMs + REVEAL_LOCKOUT_MS)
        : null;
      transaction.set(attemptRef, {
        failures,
        windowStartedAt: Timestamp.fromMillis(attemptState.windowStartedAtMs),
        blockedUntil,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { kind: blockedUntil ? "locked" : "incorrect-code" };
    }

    const assignmentQuery = db.collection("exchangeAssignments")
      .where("exchangeId", "==", exchangeId)
      .where("giverMemberId", "==", memberDoc.id)
      .limit(1);
    const assignmentSnap = await transaction.get(assignmentQuery);
    if (assignmentSnap.empty) {
      return { kind: "no-assignment" };
    }

    const assignmentDoc = assignmentSnap.docs[0];
    const assignment = assignmentDoc.data();
    const recipientRef = db.collection("exchangeMembers").doc(assignment.recipientMemberId);
    const recipientSnap = await transaction.get(recipientRef);
    if (!recipientSnap.exists) {
      return { kind: "recipient-unavailable" };
    }

    const auditRef = db.collection("auditEvents").doc();
    transaction.update(assignmentDoc.ref, {
      revealedAt: FieldValue.serverTimestamp(),
    });
    transaction.delete(attemptRef);
    transaction.set(auditRef, {
      exchangeId,
      actorUid: null,
      actorType: "participant",
      action: "assignment.reveal",
      resourceId: assignmentDoc.id,
      createdAt: FieldValue.serverTimestamp(),
    });

    const recipient = recipientSnap.data();
    return {
      kind: "success",
      recipient: {
        name: recipient.name,
        wishlist: recipient.wishlist || [],
      },
    };
  });

  if (result.kind === "not-found") {
    throw new HttpsError("not-found", "Exchange not found.");
  }
  if (result.kind === "cancelled") {
    throw new HttpsError("failed-precondition", "This exchange has been cancelled.");
  }
  if (result.kind === "not-matched") {
    throw new HttpsError("failed-precondition", "Matches have not been generated.");
  }
  if (result.kind === "not-member") {
    throw new HttpsError("permission-denied", "You are not a participant in this exchange.");
  }
  if (result.kind === "incorrect-code") {
    throw new HttpsError("permission-denied", "Incorrect secret code.");
  }
  if (result.kind === "locked") {
    throw new HttpsError("resource-exhausted", "Too many incorrect codes. Try again later.");
  }
  if (result.kind === "no-assignment" || result.kind === "recipient-unavailable") {
    throw new HttpsError("failed-precondition", "No assignment is available.");
  }

  return {
    recipient: result.recipient,
  };
});
