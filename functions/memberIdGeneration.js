const generateMemberID = async (
  database,
  membershipType,
  now = new Date(),
) => {
  const prefix =
    membershipType === "Life"
      ? "LM"
      : membershipType === "Honorary"
        ? "HM"
        : "AM";
  const currentYear = now.getFullYear();

  const result = await database
    .ref(`counters/${prefix}`)
    .transaction((currentValue) =>
      !currentValue || currentValue.year !== currentYear
        ? { value: 1, year: currentYear }
        : { value: currentValue.value + 1, year: currentYear },
    );

  if (!result.committed) {
    const error = new Error("Failed to update the counter");
    error.statusCode = 500;
    throw error;
  }

  const counterValue = result.snapshot.val().value;
  return `${prefix}${currentYear}${String(counterValue).padStart(3, "0")}`;
};

module.exports = { generateMemberID };
