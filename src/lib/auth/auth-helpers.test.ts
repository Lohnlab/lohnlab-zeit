import { describe, expect, it } from "vitest";
import { passwordSignInAllowed } from "./password-sign-in";
import { authOrigin } from "./request-origin";

describe("passwordSignInAllowed", () => {
  it("is enabled by default in production and development", () => {
    expect(passwordSignInAllowed({ NODE_ENV: "production" })).toBe(true);
    expect(passwordSignInAllowed({ NODE_ENV: "development" })).toBe(true);
    expect(passwordSignInAllowed({ NODE_ENV: "production", ALLOW_PASSWORD_SIGN_IN: "1" })).toBe(true);
  });

  it("can be explicitly disabled with ALLOW_PASSWORD_SIGN_IN=0", () => {
    expect(passwordSignInAllowed({ NODE_ENV: "production", ALLOW_PASSWORD_SIGN_IN: "0" })).toBe(false);
  });
});

describe("authOrigin", () => {
  it("prefers APP_URL over an internal reverse-proxy request URL", () => {
    const req = {
      headers: new Headers({ host: "localhost:10000" }),
      nextUrl: new URL("https://localhost:10000/auth/callback"),
    };
    expect(authOrigin(req, { NODE_ENV: "production", APP_URL: "https://zeit-ef8q.onrender.com/" })).toBe(
      "https://zeit-ef8q.onrender.com",
    );
  });

  it("falls back to forwarded headers locally when APP_URL is unset", () => {
    const req = {
      headers: new Headers({ "x-forwarded-host": "localhost:3003", "x-forwarded-proto": "http" }),
      nextUrl: new URL("http://127.0.0.1:3003/auth/callback"),
    };
    expect(authOrigin(req, { NODE_ENV: "development" })).toBe("http://localhost:3003");
  });
});
