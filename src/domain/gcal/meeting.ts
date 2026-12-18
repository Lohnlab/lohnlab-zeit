/**
 * What kind of calendar event this is, from the provider and the location, never from the title.
 * A join link is reduced to its host before it gets here, so a Zoom password in the URL is not kept.
 */

export const MEETING_KINDS = ["teams", "meet", "zoom", "webex", "place", "travel"] as const;
export type MeetingKind = (typeof MEETING_KINDS)[number];

const TEAMS_TEXT = /^(microsoft teams(?:-besprechung)?|ms teams|via teams)$/i;

export function meetingLabel(kind: MeetingKind): string {
  switch (kind) {
    case "teams":
      return "Teams";
    case "meet":
      return "Google Meet";
    case "zoom":
      return "Zoom";
    case "webex":
      return "Webex";
    case "place":
      return "Vor Ort";
    case "travel":
      return "Unterwegs";
  }
}

/** Hosts of http(s) links in a location or a join URL. The rest of the URL is dropped. */
export function linkHosts(text: string | null | undefined): string[] {
  if (!text) return [];
  const hosts: string[] = [];
  for (const match of text.matchAll(/https?:\/\/([^/\s?#]+)/gi)) {
    hosts.push(match[1].toLowerCase().replace(/^www\./, ""));
  }
  return hosts;
}

export function meetingKind(input: { provider?: string | null; location?: string | null; hosts?: string[] }): MeetingKind | null {
  const hosts = (input.hosts ?? []).map((h) => h.toLowerCase().replace(/^www\./, ""));
  const provider = (input.provider ?? "").toLowerCase();
  const location = (input.location ?? "").trim();
  const has = (re: RegExp) => hosts.some((h) => re.test(h));

  if (has(/(^|\.)zoom\.us$/) || has(/^zoom\.com$/) || provider.includes("zoom")) return "zoom";
  if (has(/(^|\.)meet\.google\.com$/) || has(/(^|\.)hangouts\.google\.com$/) || provider === "hangoutsmeet" || provider === "eventhangout") return "meet";
  if (has(/(^|\.)teams\.microsoft\.com$/) || has(/(^|\.)teams\.live\.com$/) || provider.includes("teams") || provider.includes("skype") || TEAMS_TEXT.test(location)) return "teams";
  if (has(/(^|\.)webex\.com$/)) return "webex";
  if (/ nach /i.test(location)) return "travel";
  if (location && !/^https?:\/\//i.test(location)) return "place";
  return null;
}
