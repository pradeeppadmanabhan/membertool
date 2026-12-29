import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import MemberInvite from "./MemberInvite";
import AuthContext from "../AuthContext";
import sendEmail from "../utils/SendEmail";

jest.mock("../AuthContext", () => {
  const React = require("react");
  return {
    __esModule: true,
    default: React.createContext(null),
  };
});

jest.mock("../utils/SendEmail", () => jest.fn());
jest.mock("react-toastify", () => ({
  toast: { success: jest.fn(), error: jest.fn() },
  ToastContainer: () => null,
}));

const testUser = { getIdToken: jest.fn() };
const generatedHonoraryMemberId = "generated-honorary-member-id";

const renderInvite = () =>
  render(
    <AuthContext.Provider value={{ user: testUser }}>
      <MemberInvite />
    </AuthContext.Provider>,
  );

const completeInviteForm = (membershipType = "Honorary") => {
  fireEvent.change(screen.getByLabelText("Name:"), {
    target: { value: "Honorary Member" },
  });
  fireEvent.change(screen.getByLabelText("Email Address:"), {
    target: { value: "honorary@example.com" },
  });
  fireEvent.change(screen.getByLabelText("Membership Type:"), {
    target: { value: membershipType },
  });
};

describe("Honorary member invitations", () => {
  const originalApiBase = process.env.REACT_APP_API_BASE;

  beforeEach(() => {
    process.env.REACT_APP_API_BASE = "https://api.example.test";
    global.fetch = jest.fn();
    sendEmail.mockReset();
    testUser.getIdToken = jest.fn().mockResolvedValue("test-id-token");
  });

  afterAll(() => {
    if (originalApiBase === undefined) {
      delete process.env.REACT_APP_API_BASE;
    } else {
      process.env.REACT_APP_API_BASE = originalApiBase;
    }
  });

  test("creates the Honorary profile before sending a profile-completion invite", async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      text: async () =>
        JSON.stringify({ memberId: generatedHonoraryMemberId, created: true }),
    });
    sendEmail.mockResolvedValue(true);
    renderInvite();
    completeInviteForm();

    fireEvent.click(screen.getByRole("button", { name: "Send Invitation" }));
    await screen.findByText(
      new RegExp(
        `Honorary profile ${generatedHonoraryMemberId} created; invitation sent`,
        "i",
      ),
    );
    expect(global.fetch).toHaveBeenCalledWith(
      "https://api.example.test/api/generateMemberID",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer test-id-token",
        }),
        body: JSON.stringify({
          currentMembershipType: "Honorary",
          inviteDetails: {
            name: "Honorary Member",
            email: "honorary@example.com",
          },
        }),
      }),
    );
    expect(sendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to_email: "honorary@example.com",
        subject: "Your KMA Honorary Membership Profile Has Been Created",
        message: expect.stringContaining("complete the remaining details"),
      }),
    );
  });

  test("allows a failed email to be retried without creating a duplicate profile", async () => {
    global.fetch
      .mockResolvedValueOnce({
        ok: true,
        text: async () =>
          JSON.stringify({
            memberId: generatedHonoraryMemberId,
            created: true,
          }),
      })
      .mockResolvedValueOnce({
        ok: true,
        text: async () =>
          JSON.stringify({
            memberId: generatedHonoraryMemberId,
            created: false,
          }),
      });
    sendEmail.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    renderInvite();
    completeInviteForm();

    fireEvent.click(screen.getByRole("button", { name: "Send Invitation" }));
    await screen.findByText(/email could not be sent/i);

    await screen.findByRole("button", { name: "Send Invitation" });
    fireEvent.click(screen.getByRole("button", { name: "Send Invitation" }));
    await screen.findByText(
      new RegExp(
        `profile ${generatedHonoraryMemberId} already exists; invitation sent`,
        "i",
      ),
    );

    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(sendEmail).toHaveBeenCalledTimes(2);
  });

  test("reports an HTML 404 response without exposing a JSON parse error", async () => {
    global.fetch.mockResolvedValue({
      ok: false,
      status: 404,
      statusText: "Not Found",
      text: async () => "<!DOCTYPE html><html>Not Found</html>",
    });
    renderInvite();
    completeInviteForm();

    fireEvent.click(screen.getByRole("button", { name: "Send Invitation" }));
    await screen.findByText(/returned HTTP 404 Not Found/i);
    expect(sendEmail).not.toHaveBeenCalled();
  });

  test("rejects malformed email addresses before creating a profile or sending mail", async () => {
    renderInvite();
    completeInviteForm();
    fireEvent.change(screen.getByLabelText("Email Address:"), {
      target: { value: "invalid-address" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Send Invitation" }));
    await screen.findByText(/Invalid email format/i);

    expect(global.fetch).not.toHaveBeenCalled();
    expect(sendEmail).not.toHaveBeenCalled();
  });

  test("keeps Annual invites on the existing application-link flow", async () => {
    sendEmail.mockResolvedValue(true);
    renderInvite();
    completeInviteForm("Annual");

    fireEvent.click(screen.getByRole("button", { name: "Send Invitation" }));
    await waitFor(() => {
      expect(sendEmail).toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.stringContaining(
            "/new-application?initialMembershipType=Annual",
          ),
        }),
      );
    });
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
