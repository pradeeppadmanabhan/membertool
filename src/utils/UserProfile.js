import React, { useState, useEffect, useContext, useRef } from "react";
import { database, storage } from "../firebase";
import { ref, update } from "firebase/database";
import PrintApplication from "../utils/PrintApplication";
import {
  ref as storageRef,
  uploadBytes,
  getDownloadURL,
} from "firebase/storage";
import ImageUploader from "../components/ImageUploader";
import {
  ANNUAL_MEMBERSHIP_FEE,
  LIFE_MEMBERSHIP_FEE,
  handleRazorpayPayment,
  fetchMemberData,
  updatePaymentRecord,
} from "../utils/PaymentUtils";
import { useNavigate } from "react-router-dom";
import { toast, ToastContainer } from "react-toastify";
import "../global.css"; // ✅ Ensures consistent styling
import AuthContext from "../AuthContext";
import PhoneNumberInput from "../utils/PhoneNumberInput";
import { logToCloud } from "./CloudLogUtils";
import { prepareEmailData } from "./EmailUtils";
import sendEmail from "./SendEmail";
import { formatDate } from "./DateUtils";
import { isValidPhoneNumber } from "react-phone-number-input";
import {
  hasProfileFieldValue,
  PROFILE_COMPLETION_FIELDS,
} from "./profileCompletion";

const UserProfile = ({ memberID }) => {
  const {
    isAdmin,
    generateMemberID,
    showProfileCompletionPrompt,
    dismissProfileCompletionPrompt,
  } = useContext(AuthContext);

  const [formData, setFormData] = useState({});
  const [isEditing, setIsEditing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [selectedImage, setSelectedImage] = useState(null);
  const [selectedSignature, setSelectedSignature] = useState(null);
  const [errors, setErrors] = useState({}); // State to hold validation errors
  const profileContainerRef = useRef(null);
  const navigate = useNavigate();
  const [newPayment, setNewPayment] = useState({
    amount: ANNUAL_MEMBERSHIP_FEE, // Default to Annual Membership Fee
    membershipType: "Annual", // Default to Annual Membership
    dateOfPayment: "",
    paymentMode: "",
    receiptNumber: "",
    paymentID: "",
    orderID: "",
  });

  useEffect(() => {
    const loadData = async () => {
      //console.log("memberID:", memberID);
      if (memberID) {
        const freshData = await fetchMemberData(memberID);
        setFormData(freshData);
        //console.log("Loaded data:", freshData);
      } else {
        setFormData({});
      }
    };
    loadData();
  }, [memberID]); // Remove formData.imageURL dependency to avoid reloading and overwriting local edit state

  useEffect(() => {
    const handleBeforeUnload = (e) => {
      //console.log("handleBeforeUnload triggered");
      //console.log("isSubmitting:", isSubmitting);
      if (isSubmitting) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [isSubmitting]);

  if (!formData || Object.keys(formData).length === 0) {
    return <div>Loading user details...</div>;
  }

  const handleAddPayment = async () => {
    setIsSubmitting(true);
    setStatusMessage("Processing Add payment...");

    if (
      !newPayment.dateOfPayment ||
      !newPayment.paymentMode ||
      !newPayment.receiptNumber ||
      !newPayment.membershipType ||
      (newPayment.paymentMode === "Razorpay" &&
        (!newPayment.paymentID || !newPayment.orderID))
    ) {
      setStatusMessage("Please fill in all required payment details.");
      return;
    }

    try {
      const paymentRecord = {
        paymentMode: newPayment.paymentMode,
        amount:
          newPayment.membershipType === "Annual"
            ? ANNUAL_MEMBERSHIP_FEE
            : LIFE_MEMBERSHIP_FEE,
        receiptNumber: newPayment.receiptNumber,
        membershipType: newPayment.membershipType,
        dateOfPayment: newPayment.dateOfPayment,
        applicationStatus: "Paid",
        ...(newPayment.paymentMode === "Razorpay" && {
          paymentID: newPayment.paymentID,
          orderID: newPayment.orderID,
        }), // Add Razorpay-specific fields
      };

      const memberData = await fetchMemberData(memberID); // Fetch existing member data
      const updatedPayments = [...(memberData.payments || []), paymentRecord];

      // ✅ Convert array to object using reduce (from PaymentUtils.js)
      const paymentsObject = updatedPayments.reduce((acc, item, index) => {
        acc[index] = item;
        return acc;
      }, {});

      const paymentRef = ref(database, `users/${memberID}/payments`);
      await update(paymentRef, paymentsObject); // Update payments in Firebase

      // Update membership details
      const updatedMemberData = { ...memberData };
      if (newPayment.membershipType === "Life") {
        updatedMemberData.renewalDueOn = null;
        updatedMemberData.currentMembershipType = "Life";
      } else if (newPayment.membershipType === "Annual") {
        const paymentDate = new Date(newPayment.dateOfPayment);
        const nextYear = new Date(paymentDate);
        nextYear.setFullYear(nextYear.getFullYear() + 1);
        updatedMemberData.renewalDueOn = nextYear.toISOString();
        updatedMemberData.currentMembershipType = "Annual";
      }
      updatedMemberData.applicationStatus = "Paid";

      const memberRef = ref(database, `users/${memberID}`);
      await update(memberRef, {
        renewalDueOn: updatedMemberData.renewalDueOn,
        currentMembershipType: updatedMemberData.currentMembershipType,
        applicationStatus: updatedMemberData.applicationStatus,
      });

      // ✅ Fetch updated payments from the database
      const refreshedMemberData = await fetchMemberData(memberID);
      setFormData(refreshedMemberData); // Update local state with refreshed data

      setNewPayment({
        paymentMode: "",
        receiptNumber: "",
        dateOfPayment: "",
        membershipType: "",
        paymentID: "",
        orderID: "",
      });

      setStatusMessage("Payment added successfully!");
    } catch (error) {
      console.error("Error adding payment:", error);
      setStatusMessage("Error adding payment. Please try again.");
    }
    setIsSubmitting(false);
  };

  //Handle form Validation
  const validateField = (name, value) => {
    switch (name) {
      case "dob":
        const date = new Date(value);
        if (!value || isNaN(date.getTime()) || date > new Date()) {
          return "Must be a valid date and not in the future.";
        }
        break;

      case "mobile":
      case "emergencyContactPhone":
        if (!value) {
          return "Phone number is required.";
        }
        if (!isValidPhoneNumber(value)) {
          return "Invalid phone number.";
        }
        break;

      case "addressLine1":
      case "addressLine2":
      case "addressLine3":
      case "fatherGuardianName":
      case "recommendedByName":
      case "emergencyContactName":
      case "emergencyContactRelationship":
        if (value && value.length > 50) {
          return "Must not exceed 50 characters.";
        }
        break;

      case "bloodGroup":
        if (value && !/^(A|B|AB|O)[+-]$/.test(value)) {
          return "Must be a valid blood group (e.g., A+, O-).";
        }
        break;

      case "gender":
        if (value && !["Male", "Female", "Other"].includes(value)) {
          return "Must be Male, Female, or Other.";
        }
        break;

      case "qualifications":
      case "profession":
      case "athleticBackground":
      case "trekkingExperience":
      case "illnessHistory":
      case "generalHealth":
      case "hobbies":
      case "mountaineeringCertifications":
        if (value.length > 500) {
          return "Must not exceed 500 characters.";
        }
        break;

      case "emergencyContactEmail":
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
          return "Must be a valid email address.";
        }
        break;

      default:
        break;
    }
    return null; // No validation error
  };

  // ✅ Handle form input changes
  const handleChange = (e) => {
    const { name, value, error: targetError } = e.target;

    // Clear status on first edit action
    if (statusMessage) {
      setStatusMessage("");
    }

    // Validate the field
    const error = targetError || validateField(name, value);
    if (error) {
      setErrors((prevErrors) => ({ ...prevErrors, [name]: error }));
    } else {
      setErrors((prevErrors) => {
        const { [name]: removedError, ...rest } = prevErrors;
        return rest;
      });
    }

    // Update form data
    setFormData((prevData) => ({ ...prevData, [name]: value }));
  };

  // ✅ Save updates to Firebase
  const fieldLabelMap = {
    mobile: "Mobile",
    emergencyContactPhone: "Emergency Contact Phone",
    dob: "Date of Birth",
    addressLine1: "Address Line 1",
    addressLine2: "Address Line 2",
    addressLine3: "Address Line 3",
    fatherGuardianName: "Father/Guardian Name",
    recommendedByName: "Recommended By",
    emergencyContactName: "Emergency Contact Name",
    emergencyContactRelationship: "Emergency Contact Relationship",
    bloodGroup: "Blood Group",
    gender: "Gender",
  };

  const handleSave = async () => {
    // ✅ ENFORCE: Check for missing required fields - BLOCK SAVE if any are missing
    const requiredFields = [
      "memberName",
      "email",
      "mobile",
      "dob",
      "addressLine1",
      "bloodGroup",
      "gender",
      "emergencyContactName",
      "emergencyContactPhone",
      "emergencyContactRelationship",
    ];
    const missingRequiredFields = requiredFields.filter(
      (field) => !formData[field] || formData[field].trim() === "",
    );
    if (missingRequiredFields.length > 0) {
      const missingFieldLabels = missingRequiredFields.map(
        (field) => fieldLabelMap[field] || field,
      );
      const errorMessage = `Required fields must be filled: ${missingFieldLabels.join(", ")}.`;
      setStatusMessage(errorMessage);
      toast.error(errorMessage);
      return;
    }

    // Check for any existing validation errors
    if (Object.keys(errors).length > 0) {
      const errorFields = Object.keys(errors).map(
        (field) => fieldLabelMap[field] || field,
      );
      const validationMessage = "Please fix validation errors before saving.";
      const detailedMessage = `${validationMessage} Fields with issues: ${errorFields.join(", ")}.`;

      setStatusMessage(detailedMessage);
      toast.warn(detailedMessage);
      return;
    }

    try {
      const userRef = ref(database, `users/${formData.id}`);
      let updatedImageUrl = formData.imageURL;
      let updatedSignatureUrl = formData.signatureURL;

      if (selectedImage) {
        const imagePath = `images/${formData.id}/${selectedImage.name}`;
        const storageReference = storageRef(storage, imagePath);
        const metadata = { contentType: selectedImage.type };
        //console.log("Uploading image with metadata:", metadata);
        const snapshot = await uploadBytes(
          storageReference,
          selectedImage,
          metadata,
        );
        updatedImageUrl = await getDownloadURL(snapshot.ref);
        //console.log("Updated Profile Image URL:", updatedImageUrl);
      }

      if (selectedSignature) {
        const signaturePath = `signatures/${formData.id}/${selectedSignature.name}`;
        const storageReference = storageRef(storage, signaturePath);
        const metadata = { contentType: selectedSignature.type };
        //console.log("Uploading signature with metadata:", metadata);
        const snapshot = await uploadBytes(
          storageReference,
          selectedSignature,
          metadata,
        );
        updatedSignatureUrl = await getDownloadURL(snapshot.ref);
        //console.log("Updated Signature Image URL:", updatedSignatureUrl);
      }

      const updatedFormData = {
        ...formData,
        imageURL: updatedImageUrl,
        signatureURL: updatedSignatureUrl,
        ...(formData.currentMembershipType === "Honorary" &&
        formData.applicationStatus === "Profile Incomplete"
          ? { applicationStatus: "Profile Complete" }
          : {}),
      };

      // Filter out undefined values to prevent Firebase update errors
      const filteredFormData = Object.fromEntries(
        Object.entries(updatedFormData).filter(
          ([key, value]) => value !== undefined,
        ),
      );

      await update(userRef, filteredFormData);
      setFormData(updatedFormData);
      setSelectedImage(null);
      setSelectedSignature(null);
      setIsEditing(false);
      setStatusMessage("Profile updated successfully!");
    } catch (error) {
      console.error("Error updating profile:", error);
      let errorMessage = "Error updating profile. Please try again.";
      if (error.message && error.message.includes("undefined")) {
        errorMessage =
          "Some fields contain invalid data. Please check all fields and try again.";
      }
      setStatusMessage(errorMessage);
      toast.error(errorMessage);
    }
  };

  const isLifeMember = formData.currentMembershipType === "Life";
  const isHonoraryMember = formData.currentMembershipType === "Honorary";

  const closeProfileCompletionPrompt = () =>
    dismissProfileCompletionPrompt();

  const startProfileCompletion = () => {
    dismissProfileCompletionPrompt();
    setIsEditing(true);
    setStatusMessage("");
    const firstIncompleteField = PROFILE_COMPLETION_FIELDS.find(
      (field) => !hasProfileFieldValue(formData[field]),
    );
    window.setTimeout(() => {
      const fieldRow = firstIncompleteField
        ? profileContainerRef.current?.querySelector(
            `[data-profile-field="${firstIncompleteField}"]`,
          )
        : null;
      fieldRow?.scrollIntoView?.({
        behavior: "smooth",
        block: "center",
      });
      fieldRow?.querySelector("input, textarea, select")?.focus?.();
    }, 0);
  };

  // Check if renewal is due
  const isRenewalDue =
    formData.currentMembershipType === "Annual" &&
    formData.renewalDueOn &&
    !isNaN(new Date(formData.renewalDueOn).getTime()) &&
    new Date(formData.renewalDueOn) <= new Date();

  const handleRenewal = async () => {
    setIsSubmitting(true);
    setStatusMessage("Processing renewal...");
    toast.info(
      "Processing payment... Please do not refresh, navigate away or close the window.",
      { autoClose: false },
    );
    logToCloud(
      "Membership renewal initiated",
      +JSON.stringify({
        memberID: formData.id,
        email: formData.email,
      }),
    );
    //console.log("isSubmitting before Renewal:", isSubmitting);

    try {
      const paymentResult = await handleRazorpayPayment(
        formData.id,
        ANNUAL_MEMBERSHIP_FEE,
        formData.currentMembershipType,
        setStatusMessage,
      );
      //console.log("Payment Result:", paymentResult);

      //setStatusMessage(paymentResult.message);
      if (paymentResult.success) {
        // Update the renewal date in the database
        const userRef = ref(database, `users/${formData.id}`);
        const now = new Date();
        const nextYear = new Date(now);
        nextYear.setFullYear(nextYear.getFullYear() + 1);

        await update(userRef, {
          renewalDueOn: nextYear.toISOString(),
          currentMembershipType: "Annual",
          applicationStatus: "Paid",
        });

        await updatePaymentRecord(formData.id, paymentResult.paymentRecord);

        // Send receipt email
        const emailData = await prepareEmailData(
          formData.id,
          paymentResult.receiptNumber,
          true,
          false,
        );
        const emailResponse = await sendEmail(emailData);
        logToCloud("Receipt email sent", +JSON.stringify(emailResponse));

        if (!emailResponse) {
          console.error("Failed to send receipt email");
          logToCloud(
            "Failed to send receipt email for MemberID: " + formData.id,
          );
        }

        setStatusMessage("Renewal successful!");
        toast.success("Renewal successful!");

        logToCloud(
          "Membership renewal successful",
          +JSON.stringify({
            memberID: formData.id,
            paymentRecord: paymentResult.paymentRecord,
          }),
        );
        // Navigate to ThankYouPage after all updates
        navigate(`/thank-you/${paymentResult.receiptNumber}/${formData.id}`);
      } else {
        setStatusMessage(paymentResult.message);
      }
    } catch (error) {
      console.error("Error during renewal payment:", error);
      logToCloud(
        "Error during renewal payment",
        +JSON.stringify({
          memberID: formData.id,
          error: error.message,
        }),
      );
      setStatusMessage("Error processing renewal payment. Please try again.");
    } finally {
      setIsSubmitting(false);
      toast.dismiss();
      //console.log("isSubmitting after Renewal:", isSubmitting);
    }
  };

  const handleUpgradeToLife = async () => {
    setIsSubmitting(true);
    setStatusMessage("Processing upgrade...");
    toast.info(
      "Processing payment... Please do not refresh, navigate away or close the window.",
      { autoClose: false },
    );
    logToCloud(
      "Upgrade to Life Membership initiated",
      +JSON.stringify({
        memberID: formData.id,
        email: formData.email,
      }),
    );
    //console.log("isSubmitting before Upgrade:", isSubmitting);
    try {
      const paymentResult = await handleRazorpayPayment(
        formData.id,
        LIFE_MEMBERSHIP_FEE,
        "Life",
        setStatusMessage,
      );
      //console.log("Payment Result:", paymentResult);
      setStatusMessage(paymentResult.message);
      if (paymentResult.success) {
        // Update isUpgradeAllowed flag in the database
        const userRef = ref(database, `users/${formData.id}`);
        //await update(userRef, { isUpgradeAllowed: false });
        const lifeMemberID = await generateMemberID("Life"); // Function to generate a unique member ID
        //console.log("Newly Generated Life Member ID:", lifeMemberID);
        // Update DB with Life Member ID
        await update(userRef, {
          lifeMemberID, // Assign the new Life Member ID
          isUpgradeAllowed: false, // Reset upgrade permission
          currentMembershipType: "Life", // Update membership type
          renewalDueOn: null,
          applicationStatus: "Paid",
        });

        logToCloud(
          "Life Member ID generated and updated",
          +JSON.stringify({
            memberID: formData.id,
            lifeMemberID,
          }),
        );

        await updatePaymentRecord(formData.id, paymentResult.paymentRecord);

        //Send receipt email
        const emailData = await prepareEmailData(
          formData.id,
          paymentResult.receiptNumber,
          false,
          true,
        );
        const emailResponse = await sendEmail(emailData);
        logToCloud("Receipt email sent", +JSON.stringify(emailResponse));
        if (!emailResponse) {
          console.error("Failed to send receipt email");
          logToCloud(
            "Failed to send receipt email for MemberID: " + formData.id,
          );
        }

        setStatusMessage("Upgrade to Life Membership successful!");
        toast.success("Upgrade to Life Membership successful!");
        logToCloud(
          "Upgrade to Life Membership successful",
          +JSON.stringify({
            memberID: formData.id,
          }),
        );
        // Navigate to ThankYouPage after all updates
        navigate(`/thank-you/${paymentResult.receiptNumber}/${formData.id}`);
      } else {
        setStatusMessage(paymentResult.message);
      }
    } catch (error) {
      console.error("Error during upgrade payment:", error);
      setStatusMessage("Error processing upgrade payment. Please try again.");
    } finally {
      toast.dismiss();
      setIsSubmitting(false);
      //console.log("isSubmitting after upgrade:", isSubmitting);
    }
  };

  const handlePaymentFieldChange = (field, value) => {
    setNewPayment((prevPayment) => ({
      ...prevPayment,
      [field]: value,
      ...(field === "membershipType" && {
        amount:
          value === "Annual"
            ? ANNUAL_MEMBERSHIP_FEE
            : value === "Life"
              ? LIFE_MEMBERSHIP_FEE
              : 0, // Automatically set amount based on selected membership type
      }),
    }));
  };

  const canUpgradeToLife =
    formData.currentMembershipType === "Annual" && formData.isUpgradeAllowed;

  const handlePrintApplication = () => {
    if (formData) {
      PrintApplication(formData);
    }
  };

  return (
    <div className="profile-container" ref={profileContainerRef}>
      {showProfileCompletionPrompt && (
        <div className="modal-backdrop">
          <section
            className="modal-content-custom profile-completion-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="profile-completion-title"
          >
            <header className="modal-header-custom">
              <h2 id="profile-completion-title">Please complete your profile</h2>
            </header>
            <div className="modal-body-custom">
              <p>
                Please add your mobile number and blood group, along with your
                emergency contact&apos;s name, phone number, and relationship.
                Keeping these details current helps KMA reach you and someone
                close to you if needed.
              </p>
            </div>
            <footer className="modal-footer-custom">
              <button
                className="btn-close-modal"
                onClick={closeProfileCompletionPrompt}
              >
                I&apos;ll do this later
              </button>
              <button
                className="btn-export"
                onClick={startProfileCompletion}
              >
                Complete my profile
              </button>
            </footer>
          </section>
        </div>
      )}
      <h2 className="profile-heading">Welcome, {formData.memberName}!</h2>

      {isEditing ? (
        <>
          <label>Upload Profile Pic</label>
          <ImageUploader onImageSelect={setSelectedImage} />
        </>
      ) : formData?.imageURL ? (
        <img className="profile-image" src={formData.imageURL} alt="Profile" />
      ) : (
        <div className="profile-image placeholder">
          Edit to add your Profile Pic
        </div>
      )}

      <table className="profile-table">
        <tbody>
          <tr>
            <td className="field-name">
              <strong>Email:</strong>
            </td>
            <td>{formData.email}</td>
          </tr>
          <tr data-profile-field="mobile">
            <td>
              <strong>Mobile:</strong>
            </td>
            <td>
              {isEditing ? (
                <>
                  <PhoneNumberInput
                    name="mobile"
                    value={formData.mobile}
                    onChange={handleChange}
                    error={errors.mobile}
                    label="Mobile Number"
                  />
                </>
              ) : (
                formData.mobile
              )}
            </td>
          </tr>
          <tr>
            <td>
              <strong>Membership ID:</strong>
            </td>
            <td>
              {formData.currentMembershipType === "Life"
                ? formData.lifeMemberID
                : formData.id}
              {formData.applicationStatus === "Submitted"
                ? "(Pending: Please fill details and make payment to complete profile)"
                : ""}
            </td>
          </tr>
          <tr>
            <td>
              <strong>Membership Type:</strong>
            </td>
            <td>{formData.currentMembershipType}</td>
          </tr>
          <tr>
            <td>
              <strong>Renewal Due on:</strong>
            </td>
            <td className="renewal-container">
              {isLifeMember ? (
                "Life Time Validity"
              ) : (
                <>
                  {formData.renewalDueOn &&
                  !isNaN(new Date(formData.renewalDueOn).getTime())
                    ? formatDate(formData.renewalDueOn)
                    : "N/A"}
                  {canUpgradeToLife && (
                    <button
                      className="upgrade-button"
                      onClick={handleUpgradeToLife}
                    >
                      {`Upgrade to Life - ₹${LIFE_MEMBERSHIP_FEE}`}
                    </button>
                  )}
                  {isRenewalDue && (
                    <button className="renew-button" onClick={handleRenewal}>
                      {`Annual Renewal - ₹${ANNUAL_MEMBERSHIP_FEE}`}
                    </button>
                  )}
                </>
              )}
            </td>
          </tr>
          <tr>
            <td>
              <strong>Address:</strong>
            </td>
            <td>
              {isEditing ? (
                <>
                  <input
                    type="text"
                    name="addressLine1"
                    value={formData.addressLine1}
                    onChange={handleChange}
                  />
                  <input
                    type="text"
                    name="addressLine2"
                    value={formData.addressLine2}
                    onChange={handleChange}
                  />
                  <input
                    type="text"
                    name="addressLine3"
                    value={formData.addressLine3}
                    onChange={handleChange}
                  />
                  {errors.addressLine1 && (
                    <p className="error-message">{errors.addressLine1}</p>
                  )}
                  {errors.addressLine2 && (
                    <p className="error-message">{errors.addressLine2}</p>
                  )}
                  {errors.addressLine3 && (
                    <p className="error-message">{errors.addressLine3}</p>
                  )}
                </>
              ) : (
                `${formData.addressLine1}, ${formData.addressLine2}, ${formData.addressLine3}`
              )}
            </td>
          </tr>
          <tr data-profile-field="bloodGroup">
            <td>
              <strong>Blood Group:</strong>
            </td>
            <td>
              {isEditing ? (
                <>
                  <input
                    type="text"
                    name="bloodGroup"
                    value={formData.bloodGroup}
                    onChange={handleChange}
                  />
                  {errors.bloodGroup && (
                    <p className="error-message">{errors.bloodGroup}</p>
                  )}
                </>
              ) : (
                formData.bloodGroup
              )}
            </td>
          </tr>
          <tr>
            <td>
              <strong>Father/Guardian:</strong>
            </td>
            <td>
              {isEditing ? (
                <>
                  <input
                    type="text"
                    name="fatherGuardianName"
                    value={formData.fatherGuardianName}
                    onChange={handleChange}
                  />
                  {errors.fatherGuardianName && (
                    <p className="error-message">{errors.fatherGuardianName}</p>
                  )}
                </>
              ) : (
                formData.fatherGuardianName
              )}
            </td>
          </tr>
          <tr>
            <td>
              <strong>Gender:</strong>
            </td>
            <td>
              {isEditing ? (
                <>
                  <input
                    type="text"
                    name="gender"
                    value={formData.gender}
                    onChange={handleChange}
                  />
                  {errors.gender && (
                    <p className="error-message">{errors.gender}</p>
                  )}
                </>
              ) : (
                formData.gender
              )}
            </td>
          </tr>
          <tr>
            <td>
              <strong>Date of Birth:</strong>
            </td>
            <td>
              {
                isEditing ? (
                  <>
                    <input
                      type="date"
                      name="dob"
                      value={
                        formData.dob && !isNaN(new Date(formData.dob).getTime())
                          ? new Date(formData.dob).toISOString().split("T")[0]
                          : ""
                      }
                      onChange={handleChange}
                    />
                    {errors.dob && (
                      <p className="error-message">{errors.dob}</p>
                    )}
                  </>
                ) : formData.dob && !isNaN(new Date(formData.dob).getTime()) ? (
                  formatDate(formData.dob)
                ) : (
                  "dd/mm/yyyy"
                ) // Placeholder for empty date
              }
            </td>
          </tr>
          <tr>
            <td>
              <strong>Academic Qualification: </strong>
            </td>
            <td>
              {isEditing ? (
                <>
                  <textarea
                    name="qualifications"
                    value={formData.qualifications}
                    onChange={handleChange}
                  />
                  {errors.qualifications && (
                    <p className="error-message">{errors.qualifications}</p>
                  )}
                </>
              ) : (
                formData.qualifications
              )}
            </td>
          </tr>
          <tr>
            <td>
              <strong>Profession:</strong>
            </td>

            <td>
              {isEditing ? (
                <>
                  <textarea
                    name="profession"
                    value={formData.profession}
                    onChange={handleChange}
                  />
                  {errors.profession && (
                    <p className="error-message">{errors.profession}</p>
                  )}
                </>
              ) : (
                formData.profession
              )}
            </td>
          </tr>
          <tr>
            <td>
              <strong>Athletic Background:</strong>
            </td>
            <td>
              {isEditing ? (
                <>
                  <textarea
                    name="athleticBackground"
                    value={formData.athleticBackground}
                    onChange={handleChange}
                  />
                  {errors.athleticBackground && (
                    <p className="error-message">{errors.athleticBackground}</p>
                  )}
                </>
              ) : (
                formData.athleticBackground
              )}
            </td>
          </tr>
          <tr>
            <td>
              <strong>Trekking Experience:</strong>
            </td>
            <td>
              {isEditing ? (
                <>
                  <textarea
                    name="trekkingExperience"
                    value={formData.trekkingExperience}
                    onChange={handleChange}
                  />
                  {errors.trekkingExperience && (
                    <p className="error-message">{errors.trekkingExperience}</p>
                  )}
                </>
              ) : (
                formData.trekkingExperience
              )}
            </td>
          </tr>
          <tr>
            <td>
              <strong>Illness History:</strong>
            </td>
            <td>
              {isEditing ? (
                <>
                  <textarea
                    name="illnessHistory"
                    value={formData.illnessHistory}
                    onChange={handleChange}
                  />
                  {errors.illnessHistory && (
                    <p className="error-message">{errors.illnessHistory}</p>
                  )}
                </>
              ) : (
                formData.illnessHistory
              )}
            </td>
          </tr>
          <tr>
            <td>
              <strong>Present Health:</strong>
            </td>
            <td>
              {isEditing ? (
                <>
                  <textarea
                    name="generalHealth"
                    value={formData.generalHealth}
                    onChange={handleChange}
                  />
                  {errors.generalHealth && (
                    <p className="error-message">{errors.generalHealth}</p>
                  )}
                </>
              ) : (
                formData.generalHealth
              )}
            </td>
          </tr>
          <tr>
            <td>
              <strong>Hobbies:</strong>
            </td>
            <td>
              {isEditing ? (
                <>
                  <textarea
                    name="hobbies"
                    value={formData.hobbies}
                    onChange={handleChange}
                  />
                  {errors.hobbies && (
                    <p className="error-message">{errors.hobbies}</p>
                  )}
                </>
              ) : (
                formData.hobbies
              )}
            </td>
          </tr>
          <tr>
            <td>
              <strong>Mountaineering Certifications:</strong>
            </td>
            <td>
              {isEditing ? (
                <>
                  <textarea
                    name="mountaineeringCertifications"
                    value={formData.mountaineeringCertifications}
                    onChange={handleChange}
                  />
                  {errors.mountaineeringCertifications && (
                    <p className="error-message">
                      {errors.mountaineeringCertifications}
                    </p>
                  )}
                </>
              ) : (
                formData.mountaineeringCertifications
              )}
            </td>
          </tr>
          <tr>
            <td>
              <strong>Recommended By:</strong>
            </td>
            <td>
              {isEditing ? (
                <>
                  <textarea
                    name="recommendedByName"
                    value={formData.recommendedByName}
                    onChange={handleChange}
                  />
                  {errors.recommendedByName && (
                    <p className="error-message">{errors.recommendedByName}</p>
                  )}
                </>
              ) : (
                formData.recommendedByName
              )}
            </td>
          </tr>
        </tbody>
      </table>

      <table className="profile-table">
        <tbody>
          <tr data-profile-field="emergencyContactName">
            <td className="field-name">
              <strong>Emergency Contact Name:</strong>
            </td>
            <td>
              {isEditing ? (
                <>
                  <textarea
                    name="emergencyContactName"
                    value={formData.emergencyContactName}
                    onChange={handleChange}
                  />
                  {errors.emergencyContactName && (
                    <p className="error-message">
                      {errors.emergencyContactName}
                    </p>
                  )}
                </>
              ) : (
                formData.emergencyContactName
              )}
            </td>
          </tr>
          <tr data-profile-field="emergencyContactPhone">
            <td className="field-name">
              <strong>Emergency Contact Phone:</strong>
            </td>
            <td>
              {isEditing ? (
                <>
                  <PhoneNumberInput
                    name="emergencyContactPhone"
                    value={formData.emergencyContactPhone}
                    onChange={handleChange}
                    error={errors.emergencyContactPhone}
                    label="Emergency Contact Phone"
                  />
                </>
              ) : (
                formData.emergencyContactPhone
              )}
            </td>
          </tr>
          <tr data-profile-field="emergencyContactRelationship">
            <td className="field-name">
              <strong>Emergency Contact Email:</strong>
            </td>
            <td>
              {isEditing ? (
                <>
                  <textarea
                    name="emergencyContactEmail"
                    value={formData.emergencyContactEmail}
                    onChange={handleChange}
                  />
                  {errors.emergencyContactEmail && (
                    <p className="error-message">
                      {errors.emergencyContactEmail}
                    </p>
                  )}
                </>
              ) : (
                formData.emergencyContactEmail
              )}
            </td>
          </tr>
          <tr>
            <td className="field-name">
              <strong>Emergency Contact Relationship:</strong>
            </td>
            <td>
              {isEditing ? (
                <>
                  <textarea
                    name="emergencyContactRelationship"
                    value={formData.emergencyContactRelationship}
                    onChange={handleChange}
                  />
                  {errors.emergencyContactRelationship && (
                    <p className="error-message">
                      {errors.emergencyContactRelationship}
                    </p>
                  )}
                </>
              ) : (
                formData.emergencyContactRelationship
              )}
            </td>
          </tr>
        </tbody>
      </table>

      {/*Show the User Signature for declaration*/}

      {isEditing ? (
        <>
          <label>Upload Signature Pic</label>
          <ImageUploader onImageSelect={setSelectedSignature} />
        </>
      ) : formData?.signatureURL ? (
        <img
          className="signature-image"
          src={formData.signatureURL}
          alt="Signature"
        />
      ) : (
        <div className="signature-image placeholder">
          Edit to add your Signature Pic
        </div>
      )}

      <ToastContainer />

      {/* ✅ Edit & Save Buttons */}
      <div className="button-container">
        {isEditing ? (
          <>
            <button className="save-button" onClick={handleSave}>
              Save
            </button>
            <button
              className="cancel-button"
              onClick={() => {
                setIsEditing(false);
                setStatusMessage("");
              }}
            >
              Cancel
            </button>
          </>
        ) : (
          <button
            className="edit-button"
            onClick={() => {
              setIsEditing(true);
              setStatusMessage("");
            }}
          >
            Edit Profile
          </button>
        )}
      </div>

      {/* ✅ Status Message - Below Buttons */}
      {statusMessage && (
        <p
          className={
            statusMessage.toLowerCase().includes("error") ||
            statusMessage.toLowerCase().includes("required") ||
            statusMessage.toLowerCase().includes("invalid") ||
            statusMessage.toLowerCase().includes("fix")
              ? "status-message status-message--error"
              : "status-message status-message--success"
          }
        >
          {statusMessage}
        </p>
      )}

      <div className="button-container">
        <button onClick={handlePrintApplication}>Download Application</button>
      </div>

      <h3 className="profile-heading">
        {isHonoraryMember ? "Membership Fees" : "Payment History"}
      </h3>

      {isHonoraryMember ? (
        <p>
          With your honorary membership, you never have to worry about KMA
          membership fees.
        </p>
      ) : formData.payments && formData.payments.length > 0 ? (
        <table className="profile-table">
          <thead>
            <tr>
              <th>Amount</th>
              <th>Date</th>
              <th>Membership Type</th>
              <th>Mode</th>
              <th>Receipt</th>
              {/*{isAdmin && <th>Actions</th>}  Admin-only actions */}
            </tr>
          </thead>
          <tbody>
            {formData.payments.map((payment, index) => (
              <tr key={index}>
                <td>₹{payment.amount}</td>
                <td>
                  {payment.dateOfPayment &&
                  !isNaN(new Date(payment.dateOfPayment).getTime())
                    ? formatDate(payment.dateOfPayment)
                    : "N/A"}
                </td>
                <td>{payment.membershipType}</td>
                <td>{payment.paymentMode}</td>
                <td>{payment.receiptNumber}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div>
          <p>No payments found.</p>
          <button className="renew-button" onClick={handleRenewal}>
            {`Annual Due - ₹${ANNUAL_MEMBERSHIP_FEE}`}
          </button>
        </div>
      )}

      {/* Admin Add Payment Section */}
      {isAdmin && !isHonoraryMember && (
        <div className="add-payment-container">
          <h4>Add Payment Details</h4>
          <div className="payment-fields-row">
            <select
              value={newPayment.paymentMode}
              onChange={(e) =>
                handlePaymentFieldChange("paymentMode", e.target.value)
              }
              className="filter-select"
            >
              <option value="">Select Payment Mode</option>
              <option value="Cash">Cash</option>
              <option value="Razorpay">Razorpay</option>
            </select>
            <input
              type="date"
              placeholder="Date of Payment"
              value={
                newPayment.dateOfPayment &&
                !isNaN(new Date(newPayment.dateOfPayment).getTime())
                  ? newPayment.dateOfPayment
                  : ""
              }
              onChange={(e) =>
                handlePaymentFieldChange("dateOfPayment", e.target.value)
              }
              className="input"
            />

            <select
              value={newPayment.membershipType}
              onChange={(e) =>
                handlePaymentFieldChange("membershipType", e.target.value)
              }
              className="filter-select"
            >
              <option value="">Select Membership Type</option>
              <option value="Annual">Annual</option>
              <option value="Life">Life</option>
            </select>

            {/* Display-only Amount */}
            <div className="amount-display">
              Fees Paid: ₹{newPayment.amount || 0}{" "}
              {/* Display the calculated amount */}
            </div>

            <input
              type="text"
              placeholder="Receipt Number"
              value={newPayment.receiptNumber}
              onChange={(e) =>
                handlePaymentFieldChange("receiptNumber", e.target.value)
              }
              className="input"
            />
            {newPayment.paymentMode === "Razorpay" && (
              <>
                <input
                  type="text"
                  placeholder="Payment ID"
                  value={newPayment.paymentID}
                  onChange={(e) =>
                    handlePaymentFieldChange("paymentID", e.target.value)
                  }
                  className="input"
                />
                <input
                  type="text"
                  placeholder="Order ID"
                  value={newPayment.orderID}
                  onChange={(e) =>
                    handlePaymentFieldChange("orderID", e.target.value)
                  }
                  className="input"
                />
              </>
            )}
          </div>
          <div className="button-container">
            <button className="add-button" onClick={handleAddPayment}>
              Add Payment
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default UserProfile;
