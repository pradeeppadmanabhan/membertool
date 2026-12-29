import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import UserProfile from "./UserProfile";
import AuthContext from "../AuthContext";
import { fetchMemberData } from "./PaymentUtils";

jest.mock("../firebase", () => ({
  database: {},
  storage: {},
}));

jest.mock("../AuthContext", () => {
  const React = require("react");
  return {
    __esModule: true,
    default: React.createContext(null),
  };
});

jest.mock("firebase/database", () => ({
  ref: jest.fn((_, path) => ({ path })),
  update: jest.fn(),
}));

jest.mock("firebase/storage", () => ({
  ref: jest.fn(),
  uploadBytes: jest.fn(),
  getDownloadURL: jest.fn(),
}));

jest.mock("./PaymentUtils", () => ({
  ANNUAL_MEMBERSHIP_FEE: 250,
  LIFE_MEMBERSHIP_FEE: 2000,
  handleRazorpayPayment: jest.fn(),
  fetchMemberData: jest.fn(),
  updatePaymentRecord: jest.fn(),
}));

jest.mock("../utils/PrintApplication", () => jest.fn());
jest.mock("../components/ImageUploader", () => () => null);
jest.mock("../utils/PhoneNumberInput", () => () => null);
jest.mock("./CloudLogUtils", () => ({ logToCloud: jest.fn() }));
jest.mock("./EmailUtils", () => ({ prepareEmailData: jest.fn() }));
jest.mock("./SendEmail", () => jest.fn());
jest.mock("react-router-dom", () => ({ useNavigate: () => jest.fn() }));

const honoraryProfile = {
  id: "honorary-member-id",
  memberName: "Honorary Member",
  email: "honorary@example.com",
  currentMembershipType: "Honorary",
  dateOfSubmission: "2026-12-28T12:00:00.000Z",
  renewalDueOn: "N/A",
  applicationStatus: "Profile Incomplete",
  payments: [],
};

test("Honorary profiles show the friendly payment message and no payment actions", async () => {
  fetchMemberData.mockResolvedValue({
    ...honoraryProfile,
  });

  render(
    <AuthContext.Provider
      value={{
        isAdmin: true,
        generateMemberID: jest.fn(),
        showProfileCompletionPrompt: false,
        dismissProfileCompletionPrompt: jest.fn(),
      }}
    >
      <UserProfile memberID={honoraryProfile.id} />
    </AuthContext.Provider>,
  );

  expect(
    await screen.findByText(
      "With your honorary membership, you never have to worry about KMA membership fees.",
    ),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /Annual Due|Annual Renewal/i }),
  ).not.toBeInTheDocument();
  expect(screen.queryByText("Add Payment Details")).not.toBeInTheDocument();
});

test("incomplete profiles of any membership type prompt completion and open edit mode", async () => {
  fetchMemberData.mockResolvedValue({
    ...honoraryProfile,
    currentMembershipType: "Annual",
  });
  const dismissProfileCompletionPrompt = jest.fn();

  render(
    <AuthContext.Provider
      value={{
        isAdmin: false,
        generateMemberID: jest.fn(),
        showProfileCompletionPrompt: true,
        dismissProfileCompletionPrompt,
      }}
    >
      <UserProfile memberID={honoraryProfile.id} />
    </AuthContext.Provider>,
  );

  expect(
    await screen.findByRole("dialog", {
      name: "Please complete your profile",
    }),
  ).toBeInTheDocument();
  expect(screen.getByText(/mobile number and blood group/i)).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Complete my profile" }));

  expect(dismissProfileCompletionPrompt).toHaveBeenCalledTimes(1);
  expect(
    await screen.findByRole("button", { name: "Save" }),
  ).toBeInTheDocument();
});
