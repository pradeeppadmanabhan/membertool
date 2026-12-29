const { generateMemberID } = require("./memberIdGeneration");

const normalizeEmail = (email) => email.trim().toLowerCase();

const getEmailKey = (email) => normalizeEmail(email).replace(/\./g, ",");

const createHttpError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const requireHonoraryInviteDetails = (membershipType, inviteDetails) => {
  if (membershipType === "Honorary" && !inviteDetails) {
    throw createHttpError(
      "Honorary membership must be created by an administrator invitation",
      403,
    );
  }
};

const createHonoraryMember = async (database, body = {}, now = new Date()) => {
  const { name, email } = body || {};
  if (typeof name !== "string" || !name.trim()) {
    throw createHttpError("Name is required", 400);
  }
  if (
    typeof email !== "string" ||
    !/^\S+@\S+\.\S+$/.test(email.trim())
  ) {
    throw createHttpError("A valid email is required", 400);
  }

  const memberName = name.trim();
  const normalizedEmail = normalizeEmail(email);
  const emailRef = database.ref(
    `emailToMemberID/${getEmailKey(normalizedEmail)}`,
  );
  const existingMapping = await emailRef.once("value");
  let memberID = existingMapping.val();

  if (!memberID) {
    const candidateMemberID = await generateMemberID(
      database,
      "Honorary",
      now,
    );
    const mappingResult = await emailRef.transaction((currentValue) =>
      currentValue === null ? candidateMemberID : undefined,
    );
    memberID = mappingResult.snapshot.val();
  }

  if (typeof memberID !== "string" || !memberID) {
    throw new Error("Email mapping did not resolve to a member ID");
  }

  const memberRef = database.ref(`users/${memberID}`);
  const memberResult = await memberRef.transaction((currentMember) =>
    currentMember === null
      ? {
          id: memberID,
          memberName,
          email: normalizedEmail,
          currentMembershipType: "Honorary",
          dateOfSubmission: now.toISOString(),
          renewalDueOn: "N/A",
          applicationStatus: "Profile Incomplete",
          payments: [],
          whatsappGroupStatus: "Add",
        }
      : undefined,
  );
  const member = memberResult.snapshot.val();

  if (!member) {
    throw new Error(`Member profile ${memberID} could not be loaded`);
  }
  const profileEmail =
    typeof member.email === "string" ? normalizeEmail(member.email) : "";
  if (
    member.currentMembershipType !== "Honorary" ||
    profileEmail !== normalizedEmail
  ) {
    throw createHttpError(
      "This email is already associated with a different member profile",
      409,
    );
  }

  return { memberId: memberID, created: memberResult.committed };
};

module.exports = { createHonoraryMember, requireHonoraryInviteDetails };
