import { expect, it } from "vitest";
import { authErrorText } from "../../apps/web/lib/auth/errors";

it("reads a wrong email or password as invalid credentials even when the message is empty", () => {
  expect(authErrorText({ code: "INVALID_EMAIL_OR_PASSWORD", message: "" }, "Sign-in failed.")).toBe("Wrong email or password.");
});

it("reads an existing account on sign-up as a taken email", () => {
  expect(authErrorText({ code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" }, "Sign-up failed.")).toBe("An account with this email already exists.");
  expect(authErrorText({ code: "USER_ALREADY_EXISTS" }, "Sign-up failed.")).toBe("An account with this email already exists.");
});

it("falls back to the message, then to the caller's text", () => {
  expect(authErrorText({ code: "SOMETHING_ELSE", message: "Password too short" }, "Sign-up failed.")).toBe("Password too short");
  expect(authErrorText({}, "Sign-in failed.")).toBe("Sign-in failed.");
  expect(authErrorText(null, "Sign-in failed.")).toBe("Sign-in failed.");
});
