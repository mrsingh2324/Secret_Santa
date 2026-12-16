const fs = require("node:fs");
const path = require("node:path");
const { test, before, after } = require("node:test");
const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require("@firebase/rules-unit-testing");
const {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
} = require("firebase/firestore");

const projectId = "secretsanta-rules-test";
const collections = [
  "exchanges",
  "exchangeMembers",
  "exchangeInvitations",
  "exchangeAssignments",
  "matchingOperations",
  "auditEvents",
  "revealAttempts",
];

let testEnvironment;

before(async () => {
  const [host, rawPort] = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8090")
    .split(":");
  testEnvironment = await initializeTestEnvironment({
    projectId,
    firestore: {
      host,
      port: Number(rawPort),
      rules: fs.readFileSync(path.join(__dirname, "..", "firestore.rules"), "utf8"),
    },
  });
});

after(async () => {
  await testEnvironment?.cleanup();
});

test("clients cannot read or write protected exchange collections", async () => {
  const contexts = [
    testEnvironment.unauthenticatedContext(),
    testEnvironment.authenticatedContext("member-1"),
  ];

  for (const context of contexts) {
    for (const collectionName of collections) {
      const collectionRef = collection(context.firestore(), collectionName);
      const documentRef = doc(context.firestore(), collectionName, "protected-doc");

      await assertFails(getDocs(collectionRef));
      await assertFails(getDoc(documentRef));
      await assertFails(setDoc(documentRef, { unauthorized: true }));
    }
  }
});

test("server-side admin access can seed data for rule tests", async () => {
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const exchangeRef = doc(context.firestore(), "exchanges", "server-created");
    await assertSucceeds(setDoc(exchangeRef, { ownerUid: "owner-1", status: "open" }));
    await assertSucceeds(getDoc(exchangeRef));
  });
});
