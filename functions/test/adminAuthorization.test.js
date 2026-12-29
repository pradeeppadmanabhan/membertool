const assert = require("node:assert/strict");
const test = require("node:test");
const { authorizeAdmin } = require("../adminAuthorization");

const createResponse = () => {
  const response = {
    statusCode: null,
    body: null,
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  return response;
};

test("allows a verified administrator", () => {
  const response = createResponse();
  let nextCalled = false;

  authorizeAdmin(
    {
      user: {
        email: "INFO@KMAINDIA.ORG",
        email_verified: true,
      },
    },
    response,
    () => {
      nextCalled = true;
    },
  );

  assert.equal(nextCalled, true);
  assert.equal(response.statusCode, null);
});

test("rejects unverified and non-administrator accounts", () => {
  for (const user of [
    { email: "info@kmaindia.org", email_verified: false },
    { email: "member@example.com", email_verified: true },
  ]) {
    const response = createResponse();
    let nextCalled = false;

    authorizeAdmin({ user }, response, () => {
      nextCalled = true;
    });

    assert.equal(nextCalled, false);
    assert.equal(response.statusCode, 403);
  }
});
