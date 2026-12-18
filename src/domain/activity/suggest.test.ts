import { describe, expect, it } from "vitest";
import { suggestionsFromSegments } from "./suggest";
import type { CleanSegment } from "./segment";

const seg = (over: Partial<CleanSegment> & { id: string }): CleanSegment & { id: string } => ({
  clientSegmentId: over.id,
  startedAt: "2026-12-18T09:00:00.000Z",
  endedAt: "2026-12-18T09:30:00.000Z",
  host: "notion.so",
  url: null,
  title: "Acme brief",
  client: "chrome-extension",
  durationMs: 30 * 60_000,
  ...over,
});

describe("suggestionsFromSegments", () => {
  it("applies a host rule", () => {
    const out = suggestionsFromSegments({
      segments: [seg({ id: "11111111-1111-4111-8111-111111111111" })],
      entries: [],
      rules: [
        {
          id: "r1",
          kind: "host",
          value: "notion.so",
          projectId: "p1",
          taskId: "t1",
          noteTemplate: null,
          hidden: false,
        },
      ],
      timezone: "UTC",
      from: "2026-12-18",
      to: "2026-12-18",
      usable: () => true,
    });
    expect(out).toHaveLength(1);
    expect(out[0].rule?.projectId).toBe("p1");
    expect(out[0].confidence).toBe("high");
  });

  it("skips hidden hosts", () => {
    const out = suggestionsFromSegments({
      segments: [seg({ id: "22222222-2222-4222-8222-222222222222" })],
      entries: [],
      rules: [
        {
          id: "r1",
          kind: "host",
          value: "notion.so",
          projectId: null,
          taskId: null,
          noteTemplate: null,
          hidden: true,
        },
      ],
      timezone: "UTC",
      from: "2026-12-18",
      to: "2026-12-18",
      usable: () => true,
    });
    expect(out).toHaveLength(0);
  });
});
