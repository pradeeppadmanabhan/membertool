import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import AdminDashboard from "./AdminDashboard";
import { onValue } from "firebase/database";

jest.mock("firebase/database", () => ({
  getDatabase: jest.fn(() => ({})),
  ref: jest.fn((_, path) => ({ path })),
  onValue: jest.fn(),
}));

jest.mock("xlsx", () => ({
  utils: {
    json_to_sheet: jest.fn(),
    book_new: jest.fn(),
    book_append_sheet: jest.fn(),
  },
  writeFile: jest.fn(),
}));

test("shows a newly created Honorary member in the dashboard category", async () => {
  const member = {
    id: "honorary-member-id",
    memberName: "Invited Honorary Member",
    email: "honorary@example.com",
    currentMembershipType: "Honorary",
    dateOfSubmission: new Date().toISOString(),
    payments: [],
  };
  const unsubscribe = jest.fn();
  let emitSnapshot;
  onValue.mockImplementation((_, callback) => {
    emitSnapshot = callback;
    callback({ val: () => null });
    return unsubscribe;
  });

  const { unmount } = render(<AdminDashboard />);
  act(() => {
    emitSnapshot({ val: () => ({ [member.id]: member }) });
  });

  const honoraryCard = screen.getByText("Honorary").closest(
    ".stat-card-container",
  );
  expect(honoraryCard.querySelector(".stat-card-count")).toHaveTextContent("1");
  fireEvent.click(honoraryCard);

  expect(
    await screen.findByRole("heading", { name: "Honorary Members" }),
  ).toBeInTheDocument();
  expect(screen.getByText("Invited Honorary Member")).toBeInTheDocument();

  unmount();
  expect(unsubscribe).toHaveBeenCalledTimes(1);
});
