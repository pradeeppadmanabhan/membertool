export const PROFILE_COMPLETION_FIELDS = [
  "mobile",
  "bloodGroup",
  "emergencyContactName",
  "emergencyContactPhone",
  "emergencyContactRelationship",
];

export const hasProfileFieldValue = (value) =>
  value !== null && value !== undefined && String(value).trim() !== "";

export const hasRequiredProfileDetails = (profileData) =>
  PROFILE_COMPLETION_FIELDS.every((field) => {
    return hasProfileFieldValue(profileData?.[field]);
  });
