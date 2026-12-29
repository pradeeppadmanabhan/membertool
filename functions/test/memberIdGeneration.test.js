const assert = require("node:assert/strict");
const test = require("node:test");
const { generateMemberID } = require("../memberIdGeneration");

const createFakeDatabase = () => {
  const counters = new Map();
  return {
    counters,
    ref(path) {
      return {
        async transaction(updateValue) {
          const currentValue = counters.get(path) ?? null;
          const nextValue = updateValue(currentValue);
          if (nextValue === undefined) {
            return {
              committed: false,
              snapshot: { val: () => currentValue },
            };
          }
          counters.set(path, nextValue);
          return {
            committed: true,
            snapshot: { val: () => nextValue },
          };
        },
      };
    },
  };
};

test("generates IDs for all membership types using their shared counters", async () => {
  const database = createFakeDatabase();
  const now = new Date("2026-12-29T12:00:00.000Z");

  const honoraryMemberId = await generateMemberID(database, "Honorary", now);
  const annualMemberId = await generateMemberID(database, "Annual", now);
  const lifeMemberId = await generateMemberID(database, "Life", now);
  const nextHonoraryMemberId = await generateMemberID(
    database,
    "Honorary",
    now,
  );

  assert.match(honoraryMemberId, /^HM\d{4}001$/);
  assert.match(annualMemberId, /^AM\d{4}001$/);
  assert.match(lifeMemberId, /^LM\d{4}001$/);
  assert.match(nextHonoraryMemberId, /^HM\d{4}002$/);
  assert.notEqual(nextHonoraryMemberId, honoraryMemberId);
});

test("resets the membership counter when the year changes", async () => {
  const database = createFakeDatabase();
  const yearBeforeRollover = 2026;
  const firstYearMemberId = await generateMemberID(
    database,
    "Honorary",
    new Date(yearBeforeRollover, 11, 31, 23, 59, 59),
  );
  const nextYearMemberId = await generateMemberID(
    database,
    "Honorary",
    new Date(yearBeforeRollover + 1, 0, 1, 0, 0, 0),
  );

  assert.match(firstYearMemberId, new RegExp(`^HM${yearBeforeRollover}001$`));
  assert.match(
    nextYearMemberId,
    new RegExp(`^HM${yearBeforeRollover + 1}001$`),
  );
  assert.notEqual(nextYearMemberId, firstYearMemberId);
});
