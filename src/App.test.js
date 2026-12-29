import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import AuthContext from "./AuthContext";
import WelcomePage from "./WelcomePage";

jest.mock("./AuthContext", () => {
  const React = require("react");
  return {
    __esModule: true,
    default: React.createContext(null),
  };
});

test("renders the KMA welcome page and starts sign-in when requested", () => {
  const signInWithGoogle = jest.fn();

  render(
    <AuthContext.Provider value={{ signInWithGoogle }}>
      <WelcomePage />
    </AuthContext.Provider>,
  );

  expect(
    screen.getByRole("heading", { name: "The Karnataka Mountaineering Association" }),
  ).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Sign in with Google" }));
  expect(signInWithGoogle).toHaveBeenCalledTimes(1);
});
