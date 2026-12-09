import { expect, it } from "vitest";
import { authErrorText } from "../../apps/web/lib/auth/errors";

it("reads a wrong email or password as invalid credentials even when the message is empty", () => {
  expect(authErrorText({ code: "INVALID_EMAIL_OR_PASSWORD", message: "" }, "Sign-in failed.")).toBe("Wrong email or password.");
});

it("reads an existing account on sign-up as a taken email", () => {
  expect(authErrorText({ code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL" }, "Sign-up failed.")).toBe("An account with this email already exists.");
  expect(authErrorText({ code: "USER_ALREADY_EXISTS" }, "Sign-up failed.")).toBe("An account with this email already exists.");
});

it("reads the code from an error the Neon Auth client throws on a non-2xx response", () => {
  // @neon/auth's fetch throws an Error with the response body under `error` (adapter-core customFetchImpl).
  // Its top-level code is normalized (invalid_credentials); the server's code stays under `error`.
  const thrown = Object.assign(new Error("Invalid email or password"), {
    status: 401, code: "invalid_credentials",
    error: { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password", status: 401 },
  });
  expect(authErrorText(thrown, "Sign-in failed.")).toBe("Wrong email or password.");
  const taken = Object.assign(new Error("User already exists"), { status: 422, code: "user_already_exists" });
  expect(authErrorText(taken, "Sign-up failed.")).toBe("An account with this email already exists.");
  expect(authErrorText(new Error("boom"), "Sign-in failed.")).toBe("boom");
  expect(authErrorText("not an error", "Sign-in failed.")).toBe("Sign-in failed.");
});

it("falls back to the message, then to the caller's text", () => {
  expect(authErrorText({ code: "SOMETHING_ELSE", message: "Password too short" }, "Sign-up failed.")).toBe("Password too short");
  expect(authErrorText({}, "Sign-in failed.")).toBe("Sign-in failed.");
  expect(authErrorText(null, "Sign-in failed.")).toBe("Sign-in failed.");
});
