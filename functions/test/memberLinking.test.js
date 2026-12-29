const assert = require("node:assert/strict");
const test = require("node:test");
const { linkMemberToAuthenticatedUser } = require("../memberLinking");

const honoraryMemberId = "honorary-member-id";
const annualMemberId = "annual-member-id";

const createFakeDatabase = (initialData = {}) => {
  const data = new Map(Object.entries(initialData));
  const snapshot = (value) => ({
    exists: () => value !== undefined && value !== null,
    val: () => value ?? null,
  });
  const readValue = (path) => {
    if (data.has(path)) return data.get(path);
    const separator = path.lastIndexOf("/");
    if (separator < 0) return null;
    const parent = data.get(path.slice(0, separator));
    return parent?.[path.slice(separator + 1)] ?? null;
  };
  const writeValue = (path, value) => {
    const separator = path.lastIndexOf("/");
    if (separator >= 0) {
      const parentPath = path.slice(0, separator);
      const parent = data.get(parentPath);
      if (parent && typeof parent === "object") {
        const updatedParent = { ...parent };
        if (value === null) {
          delete updatedParent[path.slice(separator + 1)];
        } else {
          updatedParent[path.slice(separator + 1)] = value;
        }
        data.set(parentPath, updatedParent);
        return;
      }
    }
    if (value === null) {
      data.delete(path);
    } else {
      data.set(path, value);
    }
  };
  const createRef = (path) => ({
    child(childPath) {
      return createRef(`${path}/${childPath}`);
    },
    async once() {
      return snapshot(readValue(path));
    },
    async transaction(updateValue) {
      const currentValue = readValue(path);
      const nextValue = updateValue(currentValue);
      if (nextValue === undefined) {
        return { committed: false, snapshot: snapshot(currentValue) };
      }
      writeValue(path, nextValue);
      return { committed: true, snapshot: snapshot(nextValue) };
    },
  });

  return {
    data,
    ref: createRef,
  };
};

test("links a verified user to the profile mapped to their email", async () => {
  const database = createFakeDatabase({
    "emailToMemberID/member@example,com": honoraryMemberId,
    [`users/${honoraryMemberId}`]: {
      id: honoraryMemberId,
      email: "member@example.com",
      currentMembershipType: "Honorary",
    },
  });

  const result = await linkMemberToAuthenticatedUser(database, {
    uid: "firebase-uid",
    email: "MEMBER@example.com",
    email_verified: true,
  });

  assert.deepEqual(result, { memberId: honoraryMemberId });
  assert.equal(
    database.data.get("uidToMemberID/firebase-uid"),
    honoraryMemberId,
  );
  assert.equal(
    database.data.get(`users/${honoraryMemberId}`).uid,
    "firebase-uid",
  );
});

test("rejects unverified accounts and mismatched email mappings", async () => {
  const database = createFakeDatabase({
    "emailToMemberID/member@example,com": honoraryMemberId,
    [`users/${honoraryMemberId}`]: {
      id: honoraryMemberId,
      email: "different@example.com",
    },
  });

  await assert.rejects(
    linkMemberToAuthenticatedUser(database, {
      uid: "firebase-uid",
      email: "member@example.com",
      email_verified: false,
    }),
    { statusCode: 403 },
  );
  await assert.rejects(
    linkMemberToAuthenticatedUser(database, {
      uid: "firebase-uid",
      email: "member@example.com",
      email_verified: true,
    }),
    { statusCode: 409 },
  );
  assert.equal(database.data.has("uidToMemberID/firebase-uid"), false);
});

test("does not link an Honorary profile when its invitation is forwarded", async () => {
  const database = createFakeDatabase({
    "emailToMemberID/invited@example,com": honoraryMemberId,
    [`users/${honoraryMemberId}`]: {
      id: honoraryMemberId,
      email: "invited@example.com",
      currentMembershipType: "Honorary",
    },
  });

  await assert.rejects(
    linkMemberToAuthenticatedUser(database, {
      uid: "forwarded-user-uid",
      email: "forwarded-to@example.com",
      email_verified: true,
    }),
    { statusCode: 404 },
  );
  assert.equal(
    database.data.get(`users/${honoraryMemberId}`).uid,
    undefined,
  );
  assert.equal(database.data.has("uidToMemberID/forwarded-user-uid"), false);
});

test("rejects an invalid authenticated email claim", async () => {
  const database = createFakeDatabase();

  await assert.rejects(
    linkMemberToAuthenticatedUser(database, {
      uid: "firebase-uid",
      email: "not-an-email",
      email_verified: true,
    }),
    { statusCode: 403 },
  );
  assert.equal(database.data.size, 0);
});

test("does not overwrite a UID mapping to another member", async () => {
  const database = createFakeDatabase({
    "emailToMemberID/member@example,com": honoraryMemberId,
    [`users/${honoraryMemberId}`]: {
      id: honoraryMemberId,
      email: "member@example.com",
    },
    "uidToMemberID/firebase-uid": annualMemberId,
  });

  await assert.rejects(
    linkMemberToAuthenticatedUser(database, {
      uid: "firebase-uid",
      email: "member@example.com",
      email_verified: true,
    }),
    { statusCode: 409 },
  );
  assert.equal(
    database.data.get(`users/${honoraryMemberId}`).uid,
    undefined,
  );
});
