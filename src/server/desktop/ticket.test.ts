import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { DESKTOP_TICKET_TTL_MS, mintDesktopTicket, readDesktopTicket } = await import("./ticket");

const payload = {
  token: "tt_test_token",
  accountId: "42",
  slug: "lohnlab",
  appUrl: "https://zeit.lohnlab.de",
};

describe("desktop connect ticket", () => {
  it("round-trips a fresh ticket", () => {
    const ticket = mintDesktopTicket(payload, 1_000, "test-secret");
    expect(ticket).toBeTruthy();
    expect(readDesktopTicket(ticket, 1_000, "test-secret")).toEqual(payload);
  });

  it("rejects an expired or tampered ticket", () => {
    const ticket = mintDesktopTicket(payload, 1_000, "test-secret");
    expect(readDesktopTicket(ticket, 1_000 + DESKTOP_TICKET_TTL_MS + 1, "test-secret")).toBeNull();
    expect(readDesktopTicket(`${ticket}x`, 1_000, "test-secret")).toBeNull();
    expect(readDesktopTicket(ticket, 1_000, "other-secret")).toBeNull();
  });
});
