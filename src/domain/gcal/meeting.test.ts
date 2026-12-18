import { describe, expect, it } from "vitest";
import { linkHosts, meetingKind } from "./meeting";

describe("meetingKind", () => {
  it("reads Teams from the provider, the join host or the location text", () => {
    expect(meetingKind({ provider: "teamsForBusiness" })).toBe("teams");
    expect(meetingKind({ hosts: ["teams.microsoft.com"] })).toBe("teams");
    expect(meetingKind({ location: "Microsoft Teams-Besprechung" })).toBe("teams");
    expect(meetingKind({ location: "via Teams" })).toBe("teams");
  });

  it("reads Meet, Zoom and Webex from the link host and ignores the rest of the URL", () => {
    expect(meetingKind({ hosts: linkHosts("https://datev.zoom.us/j/123?pwd=secret") })).toBe("zoom");
    expect(linkHosts("https://datev.zoom.us/j/123?pwd=secret")).toEqual(["datev.zoom.us"]);
    expect(meetingKind({ hosts: ["meet.google.com"], provider: "hangoutsMeet" })).toBe("meet");
    expect(meetingKind({ hosts: ["lohnlab.webex.com"] })).toBe("webex");
  });

  it("lets a meeting link win over a route in the same location", () => {
    expect(meetingKind({ location: "https://teams.microsoft.com/l/meetup-join/x nach y", hosts: ["teams.microsoft.com"] })).toBe("teams");
  });

  it("marks a route and a real place, and leaves a plain block unmarked", () => {
    expect(meetingKind({ location: "Aschaffenburg nach Göttingen Hbf" })).toBe("travel");
    expect(meetingKind({ location: "LINDE MH ARENA" })).toBe("place");
    expect(meetingKind({ location: "Restaurant Lebenswert, Schloßpl. 1, 63739 Aschaffenburg" })).toBe("place");
    expect(meetingKind({})).toBeNull();
    expect(meetingKind({ provider: "unknown" })).toBeNull();
  });
});
