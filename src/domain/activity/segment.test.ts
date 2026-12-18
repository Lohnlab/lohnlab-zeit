import { describe, expect, it } from "vitest";
import {
  isSleepGap,
  mergeSegments,
  normalizeSegments,
  splitAtLocalMidnight,
  truncateTitle,
  type CleanSegment,
} from "./segment";

describe("activity segments", () => {
  it("normalizes host and title", () => {
    const [s] = normalizeSegments([
      {
        clientSegmentId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        startedAt: "2026-12-18T10:00:00.000Z",
        endedAt: "2026-12-18T10:05:00.000Z",
        host: "WWW.Notion.so",
        title: "  Hello   world  ",
        url: "https://www.notion.so/page",
      },
    ]);
    expect(s.host).toBe("notion.so");
    expect(s.title).toBe("Hello world");
  });

  it("merges same-host gaps within tolerance", () => {
    const a: CleanSegment = {
      clientSegmentId: "a1aaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      startedAt: "2026-12-18T10:00:00.000Z",
      endedAt: "2026-12-18T10:02:00.000Z",
      host: "notion.so",
      url: null,
      title: "A",
      client: "chrome-extension",
      durationMs: 120_000,
    };
    const b: CleanSegment = {
      ...a,
      clientSegmentId: "b1bbbbbb-bbbb-cccc-dddd-eeeeeeeeeeee",
      startedAt: "2026-12-18T10:02:05.000Z",
      endedAt: "2026-12-18T10:04:00.000Z",
      title: "B",
      durationMs: 115_000,
    };
    const merged = mergeSegments([a, b], { minSegmentMs: 15_000, switchToleranceMs: 10_000 });
    expect(merged).toHaveLength(1);
    // Same length keeps the first title; longer titles win.
    expect(merged[0].title).toBe("A");
    expect(merged[0].endedAt).toBe("2026-12-18T10:04:00.000Z");
    const longer = mergeSegments(
      [a, { ...b, title: "Longer page title" }],
      { minSegmentMs: 15_000, switchToleranceMs: 10_000 },
    );
    expect(longer[0].title).toBe("Longer page title");
  });

  it("drops tiny segments after merge", () => {
    const tiny: CleanSegment = {
      clientSegmentId: "t1tttttt-bbbb-cccc-dddd-eeeeeeeeeeee",
      startedAt: "2026-12-18T10:00:00.000Z",
      endedAt: "2026-12-18T10:00:05.000Z",
      host: "x.com",
      url: null,
      title: "",
      client: "chrome-extension",
      durationMs: 5_000,
    };
    expect(mergeSegments([tiny], { minSegmentMs: 15_000 })).toHaveLength(0);
  });

  it("detects sleep gaps", () => {
    expect(isSleepGap(0, 6 * 60_000)).toBe(true);
    expect(isSleepGap(0, 60_000)).toBe(false);
  });

  it("truncates long titles", () => {
    expect(truncateTitle("x".repeat(400)).length).toBe(300);
  });

  it("splits at local midnight in Berlin", () => {
    const s: CleanSegment = {
      clientSegmentId: "m1mmmmmm-bbbb-cccc-dddd-eeeeeeeeeeee",
      startedAt: "2026-12-17T22:30:00.000Z",
      endedAt: "2026-12-18T00:30:00.000Z",
      host: "example.com",
      url: null,
      title: "",
      client: "chrome-extension",
      durationMs: 2 * 60 * 60_000,
    };
    const parts = splitAtLocalMidnight(s, "Europe/Berlin");
    expect(parts.length).toBeGreaterThanOrEqual(2);
    expect(parts[0].clientSegmentId).toBe(s.clientSegmentId);
  });
});
