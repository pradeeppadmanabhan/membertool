import React, { useContext } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import AuthContext, { AuthProvider } from "../AuthContext";
import { onAuthStateChanged } from "firebase/auth";
import * as databaseMock from "firebase/database";
import * as routerMock from "react-router-dom";

let mockAuthStateCallback;

jest.mock("../firebase", () => ({ app: {} }));

jest.mock("../utils/CloudLogUtils", () => ({
  logToCloud: jest.fn(),
}));

jest.mock("firebase/auth", () => {
  const auth = { currentUser: null };
  return {
    getAuth: jest.fn(() => auth),
    signInWithPopup: jest.fn(),
    GoogleAuthProvider: jest.fn(() => ({
      setCustomParameters: jest.fn(),
    })),
    signOut: jest.fn(),
    onAuthStateChanged: jest.fn(),
    __auth: auth,
  };
});

jest.mock("firebase/database", () => {
  const values = new Map();
  const makeSnapshot = (value) => ({
    exists: () => value !== undefined && value !== null,
    val: () => value ?? null,
  });
  return {
    getDatabase: jest.fn(() => ({})),
    ref: jest.fn((_, path) => ({ path })),
    get: jest.fn(async (reference) =>
      makeSnapshot(values.get(reference.path)),
    ),
    update: jest.fn(async (reference, value) => {
      values.set(reference.path, {
        ...(values.get(reference.path) || {}),
        ...value,
      });
    }),
    runTransaction: jest.fn(async (reference, updateValue) => {
      const currentValue = values.get(reference.path) ?? null;
      const nextValue = updateValue(currentValue);
      if (nextValue === undefined) {
        return {
          committed: false,
          snapshot: makeSnapshot(currentValue),
        };
      }
      values.set(reference.path, nextValue);
      return {
        committed: true,
        snapshot: makeSnapshot(nextValue),
      };
    }),
    __values: values,
  };
});

jest.mock("react-router-dom", () => {
  const navigate = jest.fn();
  return {
    useNavigate: () => navigate,
    __navigate: navigate,
  };
});

const Probe = () => {
  const { authError, userData, showProfileCompletionPrompt } =
    useContext(AuthContext);
  return (
    <div>
      <span>Test child</span>
      {userData?.memberName && <span>{userData.memberName}</span>}
      {showProfileCompletionPrompt && (
        <span>Profile completion reminder</span>
      )}
      {authError && <span>{authError}</span>}
    </div>
  );
};

const honoraryMemberId = "honorary-member-id";
const annualMemberId = "annual-member-id";
const lifeMemberId = "life-member-id";

describe("AuthContext member linking", () => {
  beforeEach(() => {
    databaseMock.__values.clear();
    global.fetch = jest.fn();
    mockAuthStateCallback = null;
    routerMock.__navigate.mockClear();
    databaseMock.ref.mockImplementation((_, path) => ({ path }));
    databaseMock.get.mockImplementation(async (reference) => {
      const value = databaseMock.__values.get(reference.path);
      return {
        exists: () => value !== undefined && value !== null,
        val: () => value ?? null,
      };
    });
    databaseMock.update.mockImplementation(async (reference, value) => {
      databaseMock.__values.set(reference.path, {
        ...(databaseMock.__values.get(reference.path) || {}),
        ...value,
      });
    });
    databaseMock.runTransaction.mockImplementation(
      async (reference, updateValue) => {
        const currentValue =
          databaseMock.__values.get(reference.path) ?? null;
        const nextValue = updateValue(currentValue);
        const snapshot = (value) => ({
          exists: () => value !== undefined && value !== null,
          val: () => value ?? null,
        });
        if (nextValue === undefined) {
          return { committed: false, snapshot: snapshot(currentValue) };
        }
        databaseMock.__values.set(reference.path, nextValue);
        return { committed: true, snapshot: snapshot(nextValue) };
      },
    );
    onAuthStateChanged.mockImplementation((_, callback) => {
      mockAuthStateCallback = callback;
      return jest.fn();
    });
    localStorage.clear();
  });

  const originalApiBase = process.env.REACT_APP_API_BASE;

  beforeEach(() => {
    process.env.REACT_APP_API_BASE = "https://api.example.test";
  });

  afterAll(() => {
    if (originalApiBase === undefined) {
      delete process.env.REACT_APP_API_BASE;
    } else {
      process.env.REACT_APP_API_BASE = originalApiBase;
    }
  });

  test("links an invited email to its existing Honorary profile on first login", async () => {
    databaseMock.__values.set(
      "emailToMemberID/invited@example,com",
      honoraryMemberId,
    );
    databaseMock.__values.set(`users/${honoraryMemberId}`, {
      id: honoraryMemberId,
      email: "invited@example.com",
      memberName: "Invited Member",
      currentMembershipType: "Honorary",
    });
    global.fetch.mockImplementation(async (url, request) => {
      expect(url).toBe("https://api.example.test/api/linkExistingMember");
      expect(JSON.parse(request.body)).toEqual({});
      databaseMock.__values.set(
        "uidToMemberID/firebase-uid",
        honoraryMemberId,
      );
      databaseMock.__values.set(`users/${honoraryMemberId}`, {
        ...databaseMock.__values.get(`users/${honoraryMemberId}`),
        uid: "firebase-uid",
      });
      return {
        ok: true,
        text: async () => JSON.stringify({ memberId: honoraryMemberId }),
      };
    });

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );

    await act(async () => {
      await mockAuthStateCallback({
        uid: "firebase-uid",
        email: "invited@example.com",
        getIdToken: jest.fn().mockResolvedValue("test-id-token"),
      });
    });

    expect(await screen.findByText("Invited Member")).toBeInTheDocument();
    expect(screen.getByText("Profile completion reminder")).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledWith(
      "https://api.example.test/api/linkExistingMember",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer test-id-token",
        }),
      }),
    );
    expect(
      databaseMock.__values.get("uidToMemberID/firebase-uid"),
    ).toBe(honoraryMemberId);
    expect(databaseMock.__values.get(`users/${honoraryMemberId}`).uid).toBe(
      "firebase-uid",
    );
  });

  test("does not remind a returning member with all required details", async () => {
    databaseMock.__values.set("uidToMemberID/firebase-uid", annualMemberId);
    databaseMock.__values.set(`users/${annualMemberId}`, {
      id: annualMemberId,
      email: "invited@example.com",
      memberName: "Invited Member",
      currentMembershipType: "Annual",
      mobile: "+919876543210",
      bloodGroup: "O+",
      emergencyContactName: "Emergency Contact",
      emergencyContactPhone: "+919876543211",
      emergencyContactRelationship: "Sibling",
      uid: "firebase-uid",
    });

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );

    await act(async () => {
      await mockAuthStateCallback({
        uid: "firebase-uid",
        email: "invited@example.com",
        getIdToken: jest.fn().mockResolvedValue("test-id-token"),
      });
    });

    expect(await screen.findByText("Invited Member")).toBeInTheDocument();
    expect(
      screen.queryByText("Profile completion reminder"),
    ).not.toBeInTheDocument();
    await waitFor(() =>
      expect(routerMock.__navigate).toHaveBeenCalledWith("/profile"),
    );
  });

  test("reminds an incomplete returning member regardless of membership type", async () => {
    databaseMock.__values.set("uidToMemberID/firebase-uid", lifeMemberId);
    databaseMock.__values.set(`users/${lifeMemberId}`, {
      id: lifeMemberId,
      email: "invited@example.com",
      memberName: "Returning Life Member",
      currentMembershipType: "Life",
      mobile: "+919876543210",
      bloodGroup: "O+",
      emergencyContactName: "Emergency Contact",
      emergencyContactPhone: "+919876543211",
      uid: "firebase-uid",
    });

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );

    await act(async () => {
      await mockAuthStateCallback({
        uid: "firebase-uid",
        email: "invited@example.com",
        getIdToken: jest.fn().mockResolvedValue("test-id-token"),
      });
    });

    expect(
      await screen.findByText("Profile completion reminder"),
    ).toBeInTheDocument();
  });

  test("does not link the invited profile when the email does not match", async () => {
    databaseMock.__values.set(
      "emailToMemberID/invited@example,com",
      honoraryMemberId,
    );
    databaseMock.__values.set(`users/${honoraryMemberId}`, {
      id: honoraryMemberId,
      email: "different@example.com",
      currentMembershipType: "Honorary",
    });
    global.fetch.mockResolvedValue({
      ok: false,
      text: async () =>
        JSON.stringify({
          error: "The email mapping does not match the member profile",
        }),
    });

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );

    await act(async () => {
      await mockAuthStateCallback({
        uid: "firebase-uid",
        email: "invited@example.com",
        getIdToken: jest.fn().mockResolvedValue("test-id-token"),
      });
    });

    expect(
      await screen.findByText(/The email mapping does not match the member profile/),
    ).toBeInTheDocument();
    expect(
      databaseMock.__values.has("uidToMemberID/firebase-uid"),
    ).toBe(false);
  });

  test("does not grant Honorary membership when the invite is forwarded", async () => {
    databaseMock.__values.set(
      "emailToMemberID/invited@example,com",
      honoraryMemberId,
    );
    localStorage.setItem("initialMembershipType", "Honorary");

    render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );

    await act(async () => {
      await mockAuthStateCallback({
        uid: "forwarded-user-uid",
        email: "forwarded-to@example.com",
        getIdToken: jest.fn().mockResolvedValue("test-id-token"),
      });
    });

    await waitFor(() =>
      expect(routerMock.__navigate).toHaveBeenCalledWith(
        "/new-application?initialMembershipType=Annual",
      ),
    );
    expect(global.fetch).not.toHaveBeenCalled();
    expect(
      databaseMock.__values.has("uidToMemberID/forwarded-user-uid"),
    ).toBe(false);
    expect(localStorage.getItem("initialMembershipType")).toBeNull();
  });
});
