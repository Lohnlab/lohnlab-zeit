import { describe, expect, it } from "vitest";
import { hasCalendarScope, outlookAuthUrl, parseOutlookEvent, SCOPE_CALENDARS } from "./microsoft";

const cfg = { clientId: "app", clientSecret: "secret", redirectUri: "https://zeit.example/api/microsoft/calendar/callback" };

describe("outlookAuthUrl", () => {
  it("asks only for read access and PKCE", () => {
    const url = new URL(outlookAuthUrl(cfg, "common", { state: "s", challenge: "c", consent: true }));
    expect(url.origin + url.pathname).toBe("https://login.microsoftonline.com/common/oauth2/v2.0/authorize");
    expect(url.searchParams.get("scope")).toContain(SCOPE_CALENDARS);
    expect(url.searchParams.get("scope")).not.toContain("Calendars.ReadWrite");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("prompt")).toBe("select_account");
    expect(url.searchParams.get("response_mode")).toBe("form_post");
    expect(url.searchParams.get("login_hint")).toBeNull();
  });
});

describe("parseOutlookEvent", () => {
  it("keeps a busy timed event and drops declined, cancelled and out of office", () => {
    const kept = parseOutlookEvent(
      {
        id: "evt-1",
        subject: "Kundentermin",
        showAs: "busy",
        start: { dateTime: "2026-12-17T09:00:00.0000000" },
        end: { dateTime: "2026-12-17T10:00:00.0000000" },
        responseStatus: { response: "accepted" },
        organizer: { emailAddress: { address: "kunde@example.com" } },
        attendees: [{ emailAddress: { address: "kunde@example.com" }, type: "required" }],
      },
      "cal-1",
    );
    expect(kept).toMatchObject({
      googleEventId: "evt-1",
      calendarId: "cal-1",
      title: "Kundentermin",
      allDay: false,
      free: false,
      startsAt: "2026-12-17T09:00:00.000Z",
      organizerEmail: "kunde@example.com",
      meeting: null,
    });
    expect(parseOutlookEvent({ id: "x", isCancelled: true, start: { dateTime: "2026-12-17T09:00:00" }, end: { dateTime: "2026-12-17T10:00:00" } }, "cal")).toBeNull();
    expect(parseOutlookEvent({ id: "x", showAs: "oof", start: { dateTime: "2026-12-17T09:00:00" }, end: { dateTime: "2026-12-17T10:00:00" } }, "cal")).toBeNull();
    expect(
      parseOutlookEvent(
        { id: "x", responseStatus: { response: "declined" }, start: { dateTime: "2026-12-17T09:00:00" }, end: { dateTime: "2026-12-17T10:00:00" } },
        "cal",
      ),
    ).toBeNull();
  });

  it("stores an all-day event at UTC midnight", () => {
    const event = parseOutlookEvent(
      { id: "day", isAllDay: true, subject: "Brückentag", start: { dateTime: "2026-12-24T00:00:00.0000000" }, end: { dateTime: "2026-12-25T00:00:00.0000000" } },
      "cal",
    );
    expect(event).toMatchObject({ allDay: true, startsAt: "2026-12-24T00:00:00.000Z", endsAt: "2026-12-25T00:00:00.000Z", free: false });
  });

  it("marks a Teams meeting and a place without keeping the join link", () => {
    const teams = parseOutlookEvent(
      {
        id: "t",
        subject: "Jour fixe",
        onlineMeetingProvider: "teamsForBusiness",
        location: { displayName: "Microsoft Teams-Besprechung" },
        onlineMeeting: { joinUrl: "https://teams.microsoft.com/l/meetup-join/secret" },
        start: { dateTime: "2026-12-17T09:00:00" },
        end: { dateTime: "2026-12-17T10:00:00" },
      },
      "cal",
    );
    expect(teams?.meeting).toBe("teams");
    expect(JSON.stringify(teams)).not.toContain("meetup-join");
    const place = parseOutlookEvent(
      {
        id: "p",
        subject: "Training",
        location: { displayName: "LINDE MH ARENA" },
        start: { dateTime: "2026-12-17T19:00:00" },
        end: { dateTime: "2026-12-17T21:00:00" },
      },
      "cal",
    );
    expect(place?.meeting).toBe("place");
  });
});

describe("hasCalendarScope", () => {
  it("accepts the full scope or the short name", () => {
    expect(hasCalendarScope([SCOPE_CALENDARS])).toBe(true);
    expect(hasCalendarScope(["Calendars.Read"])).toBe(true);
    expect(hasCalendarScope(["User.Read"])).toBe(false);
  });
});
