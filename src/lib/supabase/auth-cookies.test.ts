import { describe, expect, it } from "vitest";
import { keepLogin } from "./auth-cookies";

const login = "sb-example-auth-token";

describe("keepLogin", () => {
  it("drops a delete of the login cookie when nothing replaces it", () => {
    const kept = keepLogin([
      { name: login, value: "", options: { maxAge: 0 } },
      { name: `${login}.0`, value: "", options: { maxAge: 0 } },
      { name: "tt_ocal_oauth", value: "", options: { maxAge: 0 } },
    ]);
    expect(kept.map((cookie) => cookie.name)).toEqual(["tt_ocal_oauth"]);
  });

  it("keeps a new login and the removal of the old pieces", () => {
    const cookies = [
      { name: `${login}.1`, value: "", options: { maxAge: 0 } },
      { name: login, value: "new-session", options: { maxAge: 400 * 24 * 60 * 60 } },
    ];
    expect(keepLogin(cookies)).toEqual(cookies);
  });
});