import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { DESKTOP_SCOPES, DESKTOP_TOKEN_NAME } = await import("./connect");

describe("desktop connect constants", () => {
  it("asks for the activity scopes the Mac app needs", () => {
    expect(DESKTOP_TOKEN_NAME).toBe("LohnLab Zeit macOS");
    expect([...DESKTOP_SCOPES]).toEqual(["reports:read", "time:write"]);
  });
});
