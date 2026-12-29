const normalizeEmail = (email) => email.trim().toLowerCase();

const createHttpError = (message, statusCode) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

const linkMemberToAuthenticatedUser = async (database, authenticatedUser) => {
  const { uid, email, email_verified: emailVerified } = authenticatedUser || {};
  if (!uid || typeof email !== "string" || !emailVerified) {
    throw createHttpError("A verified authenticated email is required", 403);
  }

  const normalizedEmail = normalizeEmail(email);
  if (!/^\S+@\S+\.\S+$/.test(normalizedEmail)) {
    throw createHttpError("A valid authenticated email is required", 403);
  }
  const emailKey = normalizedEmail.replace(/\./g, ",");
  const emailMappingSnapshot = await database
    .ref(`emailToMemberID/${emailKey}`)
    .once("value");
  const memberID = emailMappingSnapshot.val();
  if (typeof memberID !== "string" || !memberID) {
    throw createHttpError("No member profile is associated with this email", 404);
  }

  const memberRef = database.ref(`users/${memberID}`);
  const memberSnapshot = await memberRef.once("value");
  const member = memberSnapshot.val();
  if (!member) {
    throw createHttpError(`Member profile ${memberID} could not be loaded`, 404);
  }
  if (
    typeof member.email !== "string" ||
    normalizeEmail(member.email) !== normalizedEmail
  ) {
    throw createHttpError(
      "The email mapping does not match the member profile",
      409,
    );
  }
  if (member.uid && member.uid !== uid) {
    throw createHttpError("This member profile is linked to another account", 409);
  }

  const uidRef = database.ref(`uidToMemberID/${uid}`);
  const existingUidMapping = await uidRef.once("value");
  if (existingUidMapping.exists() && existingUidMapping.val() !== memberID) {
    throw createHttpError("This account is already linked to another member", 409);
  }

  const profileUidRef = memberRef.child("uid");
  const profileUidResult = await profileUidRef.transaction((currentUid) =>
    currentUid === null || currentUid === uid ? uid : undefined,
  );
  if (
    !profileUidResult.committed &&
    profileUidResult.snapshot.val() !== uid
  ) {
    throw createHttpError(
      "This member profile is linked to another account",
      409,
    );
  }

  const uidMappingResult = await uidRef.transaction((currentMemberID) =>
    currentMemberID === null || currentMemberID === memberID
      ? memberID
      : undefined,
  );
  if (
    !uidMappingResult.committed &&
    uidMappingResult.snapshot.val() !== memberID
  ) {
    if (!member.uid) {
      await profileUidRef.transaction((currentUid) =>
        currentUid === uid ? null : undefined,
      );
    }
    throw createHttpError("This account is already linked to another member", 409);
  }

  return { memberId: memberID };
};

module.exports = { linkMemberToAuthenticatedUser };
