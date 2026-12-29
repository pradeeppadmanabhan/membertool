const assert = require("node:assert/strict");
const test = require("node:test");
const {
  createHonoraryMember,
  requireHonoraryInviteDetails,
} = require("../honoraryMembership");

const existingAnnualMemberId = "annual-member-id";

const createFakeDatabase = (initialData = {}) => {
  const data = new Map(Object.entries(initialData));

  const snapshot = (value) => ({
    val: () => value ?? null,
  });

  return {
    data,
    ref(path) {
      return {
        async once() {
          return snapshot(data.get(path));
        },
        async transaction(updateValue) {
          const currentValue = data.get(path) ?? null;
          const nextValue = updateValue(currentValue);
          if (nextValue === undefined) {
            return { committed: false, snapshot: snapshot(currentValue) };
          }
          data.set(path, nextValue);
          return { committed: true, snapshot: snapshot(nextValue) };
        },
      };
    },
  };
};

test("creates one Honorary profile and reuses it when the invite is resent", async () => {
  const database = createFakeDatabase();
  const now = new Date("2026-12-28T12:00:00.000Z");
  const expectedMemberId = `HM${now.getFullYear()}001`;

  const firstInvite = await createHonoraryMember(
    database,
    { name: "  A Member ", email: " MEMBER@example.com " },
    now,
  );
  const resentInvite = await createHonoraryMember(
    database,
    { name: "Updated Name", email: "member@example.com" },
    new Date("2027-01-01T12:00:00.000Z"),
  );

  assert.equal(firstInvite.memberId, expectedMemberId);
  assert.equal(firstInvite.created, true);
  assert.equal(resentInvite.memberId, expectedMemberId);
  assert.equal(resentInvite.created, false);
  assert.equal(
    database.data.get("emailToMemberID/member@example,com"),
    expectedMemberId,
  );
  assert.deepEqual(database.data.get(`users/${expectedMemberId}`), {
    id: expectedMemberId,
    memberName: "A Member",
    email: "member@example.com",
    currentMembershipType: "Honorary",
    dateOfSubmission: now.toISOString(),
    renewalDueOn: "N/A",
    applicationStatus: "Profile Incomplete",
    payments: [],
    whatsappGroupStatus: "Add",
  });
});

test("rejects an email mapping that points to a non-Honorary member", async () => {
  const database = createFakeDatabase({
    "emailToMemberID/member@example,com": existingAnnualMemberId,
    [`users/${existingAnnualMemberId}`]: {
      id: existingAnnualMemberId,
      email: "member@example.com",
      currentMembershipType: "Annual",
    },
  });

  await assert.rejects(
    createHonoraryMember(database, {
      name: "A Member",
      email: "member@example.com",
    }),
    { statusCode: 409 },
  );
});

test("rejects invalid invite details before allocating an ID", async () => {
  const database = createFakeDatabase();

  await assert.rejects(
    createHonoraryMember(database, { name: "A Member", email: "invalid" }),
    { statusCode: 400 },
  );
  await assert.rejects(
    createHonoraryMember(database, { name: " ", email: "invalid" }),
    { statusCode: 400 },
  );
  await assert.rejects(
    createHonoraryMember(database, null),
    { statusCode: 400 },
  );
  assert.equal(database.data.size, 0);
});

test("requires an admin-created invite before Honorary member ID generation", () => {
  assert.throws(
    () => requireHonoraryInviteDetails("Honorary"),
    { statusCode: 403 },
  );
  assert.doesNotThrow(() =>
    requireHonoraryInviteDetails("Honorary", {
      name: "A Member",
      email: "member@example.com",
    }),
  );
  assert.doesNotThrow(() => requireHonoraryInviteDetails("Annual"));
});
