// src/admin/components/HonoraryMemberInvite.js
import React, { useContext, useState, useEffect } from "react";
import sendEmail from "../utils/SendEmail";
import { toast, ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import AuthContext from "../AuthContext";

const MemberInvite = () => {
  const { user } = useContext(AuthContext);
  const [name, setName] = useState(""); // State for the name input
  const [email, setEmail] = useState("");
  const [membershipType, setMembershipType] = useState("Annual"); // Defaulting to Annual
  const [message, setMessage] = useState("");
  const [errors, setErrors] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let timeoutId;
    if (message) {
      // Only set timeout if message is not empty
      timeoutId = setTimeout(() => {
        setMessage("");
      }, 10000); // 10 seconds timeout
    }

    // Clear timeout if the component unmounts or message changes
    return () => clearTimeout(timeoutId);
  }, [message]); // Run effect whenever 'message' changes

  const validateForm = () => {
    const errors = {};
    if (!name) {
      errors.name = "Name is required";
    }
    if (!email) {
      errors.email = "Email is required";
    } else if (!/\S+@\S+\.\S+/.test(email)) {
      errors.email = "Invalid email format";
    }
    if (!membershipType) {
      errors.membershipType = "Membership type is required";
    }
    return errors;
  };

  const handleMembershipTypeChange = (event) => {
    setMembershipType(event.target.value);
    setErrors({ ...errors, membershipType: "" }); // Clear the error when a type is selected
    setMessage(""); // Also clear previous messages
  };

  const invitationLink = `${window.location.origin}/new-application?initialMembershipType=${membershipType}`;
  const honoraryProfileLink = `${window.location.origin}/login`;

  const honoraryMemberInvite = `<!DOCTYPE html>
  <html>
  <head>
    <title>KMA Honorary Membership Invitation</title>
  </head>
  <body>
    <p>Dear ${name},</p>
  
    <p>We are pleased to invite you to join The Karnataka Mountaineering Association (KMA) as an Honorary Member.</p>
  
    <p>This prestigious membership is extended to individuals who have made significant contributions to mountaineering, adventure sports, or related fields.</p>
  
    <p>As an Honorary Member, you will enjoy various benefits, including:</p>
  
    <ul>
      <li>Recognition as a distinguished member of the KMA community</li>
      <li>Lifetime access to KMA events and activities</li>
      <li>Exemption from all fees</li>
      <li>... And a host of other benefits</li>
    </ul>
  
    <p>Your Honorary membership profile has been created. Please <a href="${honoraryProfileLink}">sign in</a> using this email address and complete the remaining details in your profile.</p>
  
    <p>If the link above doesn't work, copy and paste this URL into your browser:<br />
    ${honoraryProfileLink}</p>
  
    <p>We believe that your presence as an Honorary Member will greatly enrich our association.</p>

    <p>Please keep handy the below for your application:</p>
    <ul>
      <li>Picture of your signature for the declaration of membership</li>
      <li>Passport-sized photograph</li>
    </ul>
  
    <p>Sincerely,<br />
    The KMA Team</p>
  </body>
  </html>`;

  const lifeMemberInvite = `<!DOCTYPE html>
  <html>
  <head>
    <title>KMA Life Membership Invitation</title>
  </head>
  <body>
    <p>Dear ${name},</p>
  
    <p>We are pleased to invite you to join The Karnataka Mountaineering Association (KMA) as a Life Member.</p>
  
    <p>This membership offers lifetime access to our events and activities. As a Life Member, you will enjoy various benefits, including:</p>
  
    <ul>
      <li>Recognition as a valued member of the KMA community</li>
      <li>Lifetime access to KMA events and activities</li>
      <li>Exemption from annual renewal fees</li>
      <li>... And a host of other benefits</li>
    </ul>
  
    <p>Please <a href="${invitationLink}">click here</a> to accept the invitation and complete your membership application.</p>
  
    <p>If the link above doesn't work, you can copy and paste the following URL into your browser:<br />
    ${invitationLink}</p>

    <p>Please keep handy the below for your application:</p>
    <ul>
      <li>Picture of your signature for the declaration of membership</li>
      <li>Passport-sized photograph</li>
    </ul>
  
    <p>Sincerely,<br />
    The KMA Team</p>
  </body>
  </html>`;

  const annualMemberInvite = `<!DOCTYPE html>
  <html>
  <head>
    <title>KMA Membership Invitation</title>
  </head>
  <body>
    <p>Dear ${name},</p>

    <p>We are pleased to invite you to join The Karnataka Mountaineering Association (KMA) as an Annual Member. This membership offers annual access to our events and activities. As an Annual Member, you will enjoy various benefits, including:</p>

    <ul>
      <li>Recognition as a member of the KMA community</li>
      <li>Annual access to KMA events and activities</li>
      <li>... And a host of other benefits</li>
    </ul>

    <p>Please <a href="${invitationLink}">click here</a> to accept the invitation and complete your membership application.</p>

    <p>If the link above doesn't work, you can copy and paste the following URL into your browser:<br />
    ${invitationLink}</p>

    <p>Please keep handy the below for your application:</p>
    <ul>
      <li>Picture of your signature for the declaration of membership</li>
      <li>Passport-sized photograph</li>
    </ul>

    <p>Sincerely,<br />
    The KMA Team</p>
  </body>
  </html>`;

  const handleSubmit = async (e) => {
    e.preventDefault();

    const validationErrors = validateForm();
    setErrors(validationErrors);

    if (Object.keys(validationErrors).length > 0) {
      setMessage(
        <React.Fragment>
          <b>Please fix the errors before submitting:</b>
          <br />
          {Object.values(validationErrors).map((message, index) => (
            <React.Fragment key={index}>
              {message}
              <br />
            </React.Fragment>
          ))}
        </React.Fragment>
      );
      return;
    }

    setIsSubmitting(true);
    try {
      let honoraryMemberId;
      let honoraryProfileCreated = false;
      if (membershipType === "Honorary") {
        if (!user) {
          throw new Error("Please sign in again before sending this invite.");
        }

        const apiBase = process.env.REACT_APP_API_BASE;
        if (!apiBase) {
          throw new Error("The Honorary invite service is not configured.");
        }

        const idToken = await user.getIdToken();
        const response = await fetch(`${apiBase}/api/generateMemberID`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            currentMembershipType: "Honorary",
            inviteDetails: { name, email },
          }),
        });
        const responseBody = await response.text();
        let result;
        try {
          result = JSON.parse(responseBody);
        } catch {
          if (!response.ok) {
            throw new Error(
              `Honorary profile service returned HTTP ${response.status}${
                response.statusText ? ` ${response.statusText}` : ""
              }. Confirm the Firebase API function is deployed.`,
            );
          }
          throw new Error(
            "Honorary profile service returned an invalid response.",
          );
        }
        if (!response.ok) {
          throw new Error(result.error || "Failed to create Honorary profile.");
        }
        honoraryMemberId = result.memberId;
        honoraryProfileCreated = result.created;
      }

      // 2. Prepare email content
      const subjectLine =
        membershipType === "Honorary"
          ? "Your KMA Honorary Membership Profile Has Been Created"
          : `Invitation to Join KMA as ${membershipType === "Life" ? "a" : "an"} ${membershipType} Member`;
      let emailMessage;
      switch (membershipType) {
        case "Honorary":
          emailMessage = honoraryMemberInvite;
          break;
        case "Life":
          emailMessage = lifeMemberInvite;
          break;
        case "Annual":
          emailMessage = annualMemberInvite;
          break;
        default:
          emailMessage = annualMemberInvite; // Default to Annual if no match
      }

      // 3. Prepare email data
      const emailData = {
        to_name: name, // Use the entered name
        to_email: email,
        cc_email: "coffeecup.developers@gmail.com",
        subject: subjectLine,
        message: emailMessage,
        contentType: "text/html",
      };

      // 4. Send the email
      const success = await sendEmail(emailData);

      if (success) {
        toast.success("Invitation sent successfully!");
        setMessage(
          membershipType === "Honorary"
            ? `Honorary profile ${honoraryMemberId} ${
                honoraryProfileCreated ? "created" : "already exists"
              }; invitation sent.`
            : "Invitation sent successfully!",
        );
        setName(""); // Clear the name input field
        setEmail(""); // Clear the email input field
      } else {
        const failureMessage =
          membershipType === "Honorary"
            ? `Honorary profile ${honoraryMemberId} is saved, but the email could not be sent. Submit again to resend without creating a duplicate.`
            : "Failed to send invitation. Please try again.";
        setMessage(failureMessage);
        toast.error(failureMessage);
      }
    } catch (error) {
      console.error("Error sending invitation:", error);
      const errorMessage = error.message || "An error occurred. Please try again later.";
      setMessage(errorMessage);
      toast.error(errorMessage);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mt-5">
      <h2>Invite Member</h2>
      <form onSubmit={handleSubmit}>
        <div>
          <label htmlFor="name">Name:</label> {/* Input for the name */}
          <input
            type="text"
            id="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </div>
        <div>
          <label htmlFor="email">Email Address:</label>
          <input
            type="email"
            id="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>
        {/* Dropdown for Membership Type */}
        <div>
          <label htmlFor="membershipType">Membership Type:</label>
          <select
            id="membershipType"
            className="filter-select"
            value={membershipType}
            onChange={handleMembershipTypeChange}
          >
            <option value="Annual">Annual</option>
            <option value="Life">Life</option>
            <option value="Honorary">Honorary</option>
          </select>
        </div>
        <br />
        <button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Sending..." : "Send Invitation"}
        </button>
      </form>
      {message && (
        <div
          className={`message-container ${
            typeof message === "string" &&
            /failed|error|could not|not configured|already associated|invalid|required/i.test(
              message,
            )
              ? "error"
              : "success"
          }`}
        >
          <p>{message}</p>
        </div>
      )}
      {/* Toast Container */}
      <ToastContainer />
    </div>
  );
};

export default MemberInvite;
