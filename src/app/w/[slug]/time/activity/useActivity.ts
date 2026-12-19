"use client";

import { useCallback, useEffect, useState } from "react";
import {
  dismissActivitySuggestion,
  getActivityData,
  logActivitySuggestions,
  summarizeActivityDay,
  type ActivitySuggestionView,
  type LogActivityItem,
} from "@/server/activity/actions";

export function useActivity(opts: {
  slug: string;
  from: string;
  to: string;
  day: string;
  active: boolean;
}) {
  const [suggestions, setSuggestions] = useState<ActivitySuggestionView[]>([]);
  const [segmentCount, setSegmentCount] = useState(0);
  const [trackedMinutes, setTrackedMinutes] = useState(0);
  const [clients, setClients] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);

  const reload = useCallback(async () => {
    if (!opts.active) {
      setSuggestions([]);
      setSegmentCount(0);
      setTrackedMinutes(0);
      setClients([]);
      return;
    }
    setLoading(true);
    try {
      const r = await getActivityData(opts.slug, opts.from, opts.to, opts.day);
      if (r.ok) {
        setSuggestions(r.suggestions);
        setSegmentCount(r.segmentCount);
        setTrackedMinutes(r.trackedMinutes);
        setClients(r.clients);
      }
    } finally {
      setLoading(false);
    }
  }, [opts.active, opts.slug, opts.from, opts.to, opts.day]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void reload();
    }, 0);
    return () => window.clearTimeout(id);
  }, [reload]);

  const log = useCallback(
    async (items: LogActivityItem[]) => {
      const r = await logActivitySuggestions(opts.slug, items);
      await reload();
      return r;
    },
    [opts.slug, reload],
  );

  const dismiss = useCallback(
    async (s: ActivitySuggestionView, hideHost = false) => {
      const r = await dismissActivitySuggestion(opts.slug, {
        suggestionId: s.suggestionId,
        segmentIds: s.segmentIds,
        host: s.host,
        hideHost,
      });
      await reload();
      return r;
    },
    [opts.slug, reload],
  );

  const summarize = useCallback(async () => {
    setAiBusy(true);
    try {
      const r = await summarizeActivityDay(opts.slug, opts.day);
      await reload();
      return r;
    } finally {
      setAiBusy(false);
    }
  }, [opts.slug, opts.day, reload]);

  return { suggestions, segmentCount, trackedMinutes, clients, loading, aiBusy, reload, log, dismiss, summarize };
}
