"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { formatDuration, isLongEntry } from "@/domain/duration";
import { layoutDay } from "@/domain/layout";
import type { Suggestion } from "@/domain/gcal/suggest";
import { addDays } from "@/domain/zoned";
import type { Entry, Labels } from "@/server/time-types";
import { Logo } from "@/ui/Logo";
import { Tooltip } from "@/ui/Tooltip";
import { projectColorStyle } from "@/ui/projectColors";
import { clock, dayOfMonth, hourLabel, weekdayShort } from "./format";
import styles from "./time.module.css";
import { AsanaTaskLink } from "./AsanaTaskLink";
import { SuggestionBlock, type SuggestionActions } from "./calendar/SuggestionBlock";
import { IconNoticeSoon } from "@/ui/icons";
import { bindPeriodSwipe } from "./periodSwipe";

/** One calendar slot, in minutes: the shortest height an entry is drawn. */
const SLOT = 15;
const SNAP = 15;
/** Share of the card above the current time when the page opens. */
const NOW_FOCUS = 0.42;
/** Hours visible in the card before a pinch. A MacBook shows about six to seven. */
const DEFAULT_HOURS = 6.5;
const MIN_HOURS = 2;
const MAX_HOURS = 24;
/** Used until the card has a height, and in tests. */
const FALLBACK_HOUR = 44;
const LONG_PRESS_MS = 400;
const DRAG_THRESHOLD = 4;

function clampHours(hours: number) {
  return Math.min(MAX_HOURS, Math.max(MIN_HOURS, hours));
}

/** 0 at and below `start`, 1 at and above `end`, smooth in between. */
function fadeIn(px: number, start: number, end: number) {
  const t = Math.min(1, Math.max(0, (px - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

function zoomLabel(hours: number) {
  const factor = Math.round((DEFAULT_HOURS / hours) * 10) / 10;
  return `${factor.toFixed(1).replace(".", ",")}×`;
}

export type EntryPatch = { entryDate: string; start: number | null; end: number | null; minutes: number };

type Props = {
  days: string[];
  today: string;
  /** Minutes after midnight now, in the workspace zone. */
  nowMinutes: number;
  selected: string;
  entries: Entry[];
  labels: Labels;
  capacities: number[];
  totals: Record<string, number>;
  onSelectDay: (date: string) => void;
  onCreate: (date: string, start: number, end: number) => void;
  onOpen: (entry: Entry) => void;
  onChange: (entry: Entry, patch: EntryPatch) => void;
  /** Hours for a day. Neighbour weeks use it so a holiday stays quiet while the page slides. */
  capacityOf?: (date: string) => number;
  /** Called once a sideways swipe has passed the middle of the card. */
  onTurn?: (dir: 1 | -1) => void;
  /** Calendar events with no entry, drawn as outlines; entries keep their width over them. */
  suggestions?: Suggestion[];
  suggestionActions?: SuggestionActions;
  /** Entries whose calendar event moved or changed length since they were logged. */
  changed?: Set<string>;
};

/** Width of the strip a suggestion narrows to beside an overlapping entry, and the gap after it. */
const STRIP = 20;
const STRIP_GAP = 3;

type SuggestionPlace = { s: Suggestion; start: number; drawnEnd: number; column: number; columns: number; narrow: boolean };

/**
 * Places the day's timed suggestions. A suggestion that overlaps an entry becomes a thin strip at
 * the column's right edge (strips that overlap each other step left); the others share the
 * column with each other. Returns how far each entry must stay from the right edge.
 */
function placeSuggestions(
  list: Suggestion[],
  timed: { entry: { id: string }; start: number; drawnEnd: number }[],
): { places: SuggestionPlace[]; inset: Map<string, number> } {
  const items = list
    .filter((s) => s.start !== null && s.end !== null)
    .map((s) => ({ id: s.key, s, start: s.start!, end: s.end! }));
  const overlaps = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 && b0 < a1;
  const narrowSet = new Set(
    items.filter((i) => timed.some((t) => overlaps(i.start, Math.max(i.end, i.start + SLOT), t.start, t.drawnEnd))).map((i) => i.id),
  );
  const places: SuggestionPlace[] = [];
  for (const group of [items.filter((i) => !narrowSet.has(i.id)), items.filter((i) => narrowSet.has(i.id))]) {
    const layout = layoutDay(group, { minMinutes: SLOT });
    for (const p of layout.timed) {
      places.push({ s: p.entry.s, start: p.start, drawnEnd: p.drawnEnd, column: p.column, columns: p.columns, narrow: narrowSet.has(p.entry.id) });
    }
  }
  const inset = new Map<string, number>();
  for (const t of timed) {
    let lanes = 0;
    for (const p of places) if (p.narrow && overlaps(p.start, p.drawnEnd, t.start, t.drawnEnd)) lanes = Math.max(lanes, p.column + 1);
    if (lanes > 0) inset.set(t.entry.id, lanes * (STRIP + STRIP_GAP));
  }
  return { places, inset };
}

type Drag =
  | { kind: "create"; date: string; anchor: number; current: number }
  | { kind: "move"; entry: Entry; grab: number; date: string; start: number }
  | { kind: "resize"; entry: Entry; end: number };

type Pending = {
  pointerId: number;
  x0: number;
  y0: number;
  touch: boolean;
  armed: boolean;
  timer: number | null;
  start: () => Drag | null;
  onTap: (() => void) | null;
};

/** Why an entry over 24 hours cannot be dragged or resized. */
export const LONG_ENTRY_TIP = "Zeiten über 24 Stunden lassen sich nicht ziehen oder in der Größe ändern. Klick, um Datum oder Dauer zu ändern.";

const snap = (m: number) => Math.round(m / SNAP) * SNAP;
const snapDown = (m: number) => Math.floor(m / SNAP) * SNAP;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function createRange(d: Extract<Drag, { kind: "create" }>) {
  const start = Math.min(d.anchor, d.current);
  let end = Math.max(d.anchor, d.current);
  if (end - start < SNAP) end = Math.min(1440, start + SNAP);
  return { start: Math.min(start, end - SNAP), end };
}

function patchFor(d: Drag): EntryPatch | null {
  if (d.kind === "move") {
    const end = Math.min(1440, d.start + Math.min(d.entry.minutes, 1440));
    const start = Math.min(d.start, end - SNAP);
    return { entryDate: d.date, start, end, minutes: isLongEntry(d.entry.minutes) ? d.entry.minutes : end - start };
  }
  if (d.kind === "resize" && d.entry.start !== null) {
    return { entryDate: d.entry.entryDate, start: d.entry.start, end: d.end, minutes: d.end - d.entry.start };
  }
  return null;
}

/** The task's description on its own line of an entry's tooltip, or nothing. */
function taskTip(labels: Labels, taskId: string | null): string {
  if (!taskId) return "";
  const d = labels.taskDescriptions?.[taskId];
  return d ? `\n\n${labels.tasks[taskId] ?? "Tätigkeit"}: ${d}` : "";
}

const VIEW_ZOOM_MS = 320;

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** First/last rects for FLIP when the visible day set changes (day ↔ 5 ↔ 7). */
function measureDayRects(root: ParentNode | null): Map<string, DOMRect> {
  const map = new Map<string, DOMRect>();
  if (!root) return map;
  root.querySelectorAll<HTMLElement>("[data-day]").forEach((el) => {
    const day = el.dataset.day;
    if (!day || map.has(day)) return;
    map.set(day, el.getBoundingClientRect());
  });
  return map;
}

function playViewZoom(els: Iterable<HTMLElement>, first: Map<string, DOMRect>, last: Map<string, DOMRect>) {
  const finish: Array<() => void> = [];
  for (const el of els) {
    const day = el.dataset.day;
    if (!day) continue;
    const from = first.get(day);
    const to = last.get(day);
    if (from && to && from.width > 0 && to.width > 0) {
      const dx = from.left - to.left;
      const sx = from.width / to.width;
      if (Math.abs(dx) < 0.5 && Math.abs(sx - 1) < 0.01) continue;
      el.style.transition = "none";
      el.style.transformOrigin = "left top";
      el.style.transform = `translateX(${dx}px) scaleX(${sx})`;
      el.style.zIndex = el.hasAttribute("data-selected") ? "2" : "1";
      finish.push(() => {
        el.style.transition = `transform ${VIEW_ZOOM_MS}ms var(--ease), opacity ${VIEW_ZOOM_MS}ms var(--ease)`;
        el.style.transform = "";
        el.style.zIndex = "";
      });
    } else if (to && !from) {
      el.style.transition = "none";
      el.style.transformOrigin = "center top";
      el.style.transform = "scaleX(0.2)";
      el.style.opacity = "0";
      finish.push(() => {
        el.style.transition = `transform ${VIEW_ZOOM_MS}ms var(--ease), opacity ${VIEW_ZOOM_MS}ms var(--ease)`;
        el.style.transform = "";
        el.style.opacity = "";
      });
    }
  }
  if (finish.length === 0) return;
  // Force layout, then release to the final place.
  void document.body.offsetWidth;
  requestAnimationFrame(() => {
    for (const go of finish) go();
  });
}

export function WeekCalendar(props: Props) {
  const { days, today, nowMinutes, selected, entries, labels, capacities, totals } = props;
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const columnRefs = useRef<(HTMLDivElement | null)[]>([]);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [viewport, setViewport] = useState(0);
  const [hoursInView, setHoursInView] = useState(DEFAULT_HOURS);
  const [zoomOn, setZoomOn] = useState(false);
  const dragRef = useRef<Drag | null>(null);
  const pendingRef = useRef<Pending | null>(null);
  const propsRef = useRef(props);
  const hoursRef = useRef(DEFAULT_HOURS);
  const targetHours = useRef(DEFAULT_HOURS);
  const hourPxRef = useRef(FALLBACK_HOUR);
  const prevPx = useRef(0);
  const placed = useRef(false);
  const nowRef = useRef(nowMinutes);
  const zoomTimer = useRef(0);
  const zoomRaf = useRef(0);

  const hourPx = viewport > 0 ? viewport / hoursInView : FALLBACK_HOUR;
  const markHalf = fadeIn(hourPx, 40, 68);
  const markQuarter = fadeIn(hourPx, 78, 118);
  const markFive = fadeIn(hourPx, 150, 220);

  useLayoutEffect(() => {
    propsRef.current = props;
    nowRef.current = nowMinutes;
    hourPxRef.current = hourPx;
  });

  useLayoutEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const read = () => setViewport(el.clientHeight);
    read();
    if (typeof ResizeObserver === "undefined") return;
    const obs = new ResizeObserver(read);
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // On open, put the current time in the visible card. Later scale changes keep that minute in place.
  useLayoutEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const prev = prevPx.current;
    if (!placed.current) {
      if (viewport <= 0) return;
      const nowTop = (nowRef.current / 60) * hourPx;
      const max = Math.max(0, el.scrollHeight - el.clientHeight);
      el.scrollTop = Math.min(max, Math.max(0, nowTop - el.clientHeight * NOW_FOCUS));
      placed.current = true;
    } else if (prev && Math.abs(hourPx - prev) > 0.2) {
      el.scrollTop = (el.scrollTop / prev) * hourPx;
    }
    prevPx.current = hourPx;
  }, [hourPx, viewport]);

  useEffect(() => {
    const root = rootRef.current;
    const scroller = scrollerRef.current;
    if (!root || !scroller) return;

    const showZoom = () => {
      setZoomOn(true);
      window.clearTimeout(zoomTimer.current);
      zoomTimer.current = window.setTimeout(() => setZoomOn(false), 700);
    };
    const tick = () => {
      zoomRaf.current = 0;
      const cur = hoursRef.current;
      const goal = targetHours.current;
      const next = Math.abs(goal - cur) < 0.015 ? goal : cur + (goal - cur) * 0.42;
      if (next === cur) return;
      hoursRef.current = next;
      setHoursInView(next);
      if (Math.abs(goal - next) >= 0.015) zoomRaf.current = requestAnimationFrame(tick);
    };
    const kick = () => {
      showZoom();
      if (!zoomRaf.current) zoomRaf.current = requestAnimationFrame(tick);
    };

    let gesturing = false;
    let gestureBase = targetHours.current;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey || gesturing) return;
      event.preventDefault();
      targetHours.current = clampHours(targetHours.current * Math.exp(event.deltaY * 0.01));
      kick();
    };
    const onGestureStart = (event: Event) => {
      event.preventDefault();
      gesturing = true;
      gestureBase = targetHours.current;
    };
    const onGestureChange = (event: Event) => {
      event.preventDefault();
      const scale = (event as Event & { scale?: number }).scale || 1;
      targetHours.current = clampHours(gestureBase / scale);
      kick();
    };
    const onGestureEnd = () => {
      gesturing = false;
    };

    let pinch: { dist: number; hours: number } | null = null;
    const pinchDist = (event: TouchEvent) => {
      if (event.touches.length < 2) return 0;
      const a = event.touches[0];
      const b = event.touches[1];
      return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    };
    const onTouchStart = (event: TouchEvent) => {
      const dist = pinchDist(event);
      if (dist > 0) pinch = { dist, hours: targetHours.current };
    };
    const onTouchMove = (event: TouchEvent) => {
      if (!pinch || event.touches.length < 2) return;
      event.preventDefault();
      const dist = pinchDist(event);
      if (dist <= 0) return;
      targetHours.current = clampHours(pinch.hours / (dist / pinch.dist));
      kick();
    };
    const onTouchEnd = () => {
      pinch = null;
    };

    root.addEventListener("wheel", onWheel, { passive: false });
    root.addEventListener("gesturestart", onGestureStart, { passive: false });
    root.addEventListener("gesturechange", onGestureChange, { passive: false });
    root.addEventListener("gestureend", onGestureEnd);
    root.addEventListener("touchstart", onTouchStart, { passive: true });
    root.addEventListener("touchmove", onTouchMove, { passive: false });
    root.addEventListener("touchend", onTouchEnd);
    root.addEventListener("touchcancel", onTouchEnd);
    return () => {
      root.removeEventListener("wheel", onWheel);
      root.removeEventListener("gesturestart", onGestureStart);
      root.removeEventListener("gesturechange", onGestureChange);
      root.removeEventListener("gestureend", onGestureEnd);
      root.removeEventListener("touchstart", onTouchStart);
      root.removeEventListener("touchmove", onTouchMove);
      root.removeEventListener("touchend", onTouchEnd);
      root.removeEventListener("touchcancel", onTouchEnd);
      window.clearTimeout(zoomTimer.current);
      if (zoomRaf.current) cancelAnimationFrame(zoomRaf.current);
    };
  }, []);

  const setDragBoth = useCallback((d: Drag | null) => {
    dragRef.current = d;
    setDrag(d);
  }, []);

  /** The day under a point, and the minute of the day on the hour grid. */
  const hitTest = useCallback((x: number, y: number): { date: string; minute: number } | null => {
    const list = propsRef.current.days;
    for (let i = 0; i < list.length; i++) {
      const col = columnRefs.current[i];
      if (!col) continue;
      const c = col.getBoundingClientRect();
      if (c.width === 0 || x < c.left || x >= c.right || y < c.top || y >= c.bottom) continue;
      return { date: list[i], minute: ((y - c.top) / hourPxRef.current) * 60 };
    }
    return null;
  }, []);

  const minuteInColumn = useCallback((date: string, y: number) => {
    const i = propsRef.current.days.indexOf(date);
    const col = columnRefs.current[i];
    if (!col) return 0;
    return ((y - col.getBoundingClientRect().top) / hourPxRef.current) * 60;
  }, []);

  const update = useCallback(
    (x: number, y: number) => {
      const d = dragRef.current;
      if (!d) return;
      if (d.kind === "create") {
        setDragBoth({ ...d, current: clamp(snap(minuteInColumn(d.date, y)), 0, 1440) });
      } else if (d.kind === "resize") {
        const start = d.entry.start ?? 0;
        setDragBoth({ ...d, end: clamp(snap(minuteInColumn(d.entry.entryDate, y)), start + SNAP, 1440) });
      } else {
        const hit = hitTest(x, y);
        if (!hit) return;
        const length = Math.min(d.entry.minutes, 1440);
        setDragBoth({ ...d, date: hit.date, start: clamp(snap(hit.minute - d.grab), 0, 1440 - length) });
      }
    },
    [hitTest, minuteInColumn, setDragBoth],
  );

  const finish = useCallback(
    (commit: boolean) => {
      const d = dragRef.current;
      const pending = pendingRef.current;
      if (pending?.timer) window.clearTimeout(pending.timer);
      pendingRef.current = null;
      setDragBoth(null);
      if (!commit) return;
      if (!d) {
        pending?.onTap?.();
        return;
      }
      if (d.kind === "create") {
        const { start, end } = createRange(d);
        propsRef.current.onCreate(d.date, start, end);
        return;
      }
      const patch = patchFor(d);
      if (!patch) return;
      const e = d.entry;
      if (patch.entryDate === e.entryDate && patch.start === e.start && patch.end === e.end) return;
      propsRef.current.onChange(e, patch);
    },
    [setDragBoth],
  );

  // Window listeners for the life of one pointer gesture.
  useEffect(() => {
    function onMove(ev: PointerEvent) {
      const p = pendingRef.current;
      if (!p || ev.pointerId !== p.pointerId) return;
      if (dragRef.current) {
        update(ev.clientX, ev.clientY);
        return;
      }
      const dist = Math.hypot(ev.clientX - p.x0, ev.clientY - p.y0);
      if (p.touch && !p.armed) {
        // Moved before the long press: the person is scrolling.
        if (dist > 8) finish(false);
        return;
      }
      if (dist > DRAG_THRESHOLD) {
        const d = p.start();
        if (!d) return;
        setDragBoth(d);
        update(ev.clientX, ev.clientY);
      }
    }
    function onUp(ev: PointerEvent) {
      const p = pendingRef.current;
      if (!p || ev.pointerId !== p.pointerId) return;
      finish(true);
    }
    function onCancel(ev: PointerEvent) {
      const p = pendingRef.current;
      if (!p || ev.pointerId !== p.pointerId) return;
      finish(false);
    }
    function onKey(ev: KeyboardEvent) {
      if (ev.key === "Escape" && (pendingRef.current || dragRef.current)) finish(false);
    }
    // While a drag is active on touch, stop the page from scrolling under the finger.
    function onTouchMove(ev: TouchEvent) {
      if (dragRef.current || pendingRef.current?.armed) ev.preventDefault();
    }
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("touchmove", onTouchMove);
    };
  }, [finish, setDragBoth, update]);

  function begin(ev: ReactPointerEvent, start: () => Drag | null, onTap: (() => void) | null) {
    if (ev.button !== 0 || pendingRef.current) return;
    const touch = ev.pointerType === "touch";
    const pending: Pending = {
      pointerId: ev.pointerId,
      x0: ev.clientX,
      y0: ev.clientY,
      touch,
      armed: !touch,
      timer: null,
      start,
      onTap,
    };
    if (touch) {
      pending.timer = window.setTimeout(() => {
        if (pendingRef.current !== pending) return;
        pending.armed = true;
        const d = start();
        if (d) {
          navigator.vibrate?.(10);
          setDragBoth(d);
        }
      }, LONG_PRESS_MS);
    }
    pendingRef.current = pending;
  }

  function onGridPointerDown(ev: ReactPointerEvent<HTMLDivElement>, date: string) {
    if (ev.target !== ev.currentTarget) return;
    const minute = minuteInColumn(date, ev.clientY);
    const anchor = clamp(snapDown(minute), 0, 1440 - SNAP);
    begin(
      ev,
      () => ({ kind: "create", date, anchor, current: anchor + SNAP }),
      // A mouse click on an empty slot proposes one hour there.
      ev.pointerType === "touch" ? null : () => propsRef.current.onCreate(date, anchor, Math.min(1440, anchor + 60)),
    );
    if (ev.pointerType !== "touch") ev.preventDefault();
  }

  // Enter or Space on the entry itself opens it; keys on the Asana link inside it do not.
  /** The saved entry, not the copy drawn from midnight when it has no clock yet. */
  function storedEntry(entry: Entry): Entry {
    return propsRef.current.entries.find((x) => x.id === entry.id) ?? entry;
  }

  function openOnKey(ev: ReactKeyboardEvent<HTMLElement>, entry: Entry) {
    if (ev.target !== ev.currentTarget || (ev.key !== "Enter" && ev.key !== " ")) return;
    ev.preventDefault();
    propsRef.current.onOpen(storedEntry(entry));
  }

  function onEntryPointerDown(ev: ReactPointerEvent<HTMLElement>, drawn: Entry) {
    const entry = storedEntry(drawn);
    if (entry.id.startsWith("tmp-")) return;
    // An entry over 24 hours does not fit a day column: a tap opens it, and it never drags.
    if (isLongEntry(entry.minutes)) {
      begin(ev, () => null, () => propsRef.current.onOpen(entry));
      return;
    }
    const isHandle = (ev.target as HTMLElement).dataset.handle === "resize";
    if (isHandle && entry.start !== null) {
      ev.stopPropagation();
      begin(ev, () => ({ kind: "resize", entry, end: entry.end ?? entry.start! + entry.minutes }), null);
      return;
    }
    const origin = entry.start ?? 0;
    const grab = minuteInColumn(entry.entryDate, ev.clientY) - origin;
    begin(
      ev,
      () => ({ kind: "move", entry, grab: Math.max(0, grab), date: entry.entryDate, start: origin }),
      () => propsRef.current.onOpen(entry),
    );
  }

  // Entries as they should draw right now, with the dragged entry at its preview place.
  const shown = useMemo(() => {
    if (!drag || drag.kind === "create") return entries;
    const patch = patchFor(drag);
    if (!patch) return entries;
    return entries.map((e) => (e.id === drag.entry.id ? { ...e, ...patch } : e));
  }, [entries, drag]);

  // One visible day steps by a day; a multi-day grid steps by a week.
  const periodStep = days.length === 1 ? 1 : 7;
  const prevDays = useMemo(() => days.map((d) => addDays(d, -periodStep)), [days, periodStep]);
  const nextDays = useMemo(() => days.map((d) => addDays(d, periodStep)), [days, periodStep]);
  const pageDays = useMemo(() => [prevDays, days, nextDays], [prevDays, days, nextDays]);
  const byDay = useMemo(() => {
    const map = new Map<string, ReturnType<typeof layoutDay<Entry>>>();
    // Entries shorter than one 15-minute slot are drawn one slot tall. An old entry without a
    // clock is drawn from midnight so it stays on the day; saving it asks for a start time.
    for (const day of pageDays.flat()) {
      const list = shown
        .filter((e) => e.entryDate === day)
        .map((e) => {
          if (e.start !== null && e.end !== null) return e;
          const span = Math.min(Math.max(e.minutes, SLOT), 1440);
          return { ...e, start: 0, end: span };
        });
      map.set(day, layoutDay(list, { minMinutes: SLOT }));
    }
    return map;
  }, [pageDays, shown]);

  const suggestionsByDay = useMemo(() => {
    const map = new Map<string, ReturnType<typeof placeSuggestions>>();
    for (const day of pageDays.flat()) {
      const list = (props.suggestions ?? []).filter((x) => x.date === day && x.start !== null);
      map.set(day, placeSuggestions(list, byDay.get(day)!.timed));
    }
    return map;
  }, [pageDays, byDay, props.suggestions]);

  const headTrackRef = useRef<HTMLDivElement>(null);
  const bodyTrackRef = useRef<HTMLDivElement>(null);
  const clipRef = useRef<HTMLDivElement>(null);
  const resetSwipe = useRef<(() => void) | null>(null);
  const onTurnRef = useRef(props.onTurn);
  const pageKey = days.join(",");
  const seenPage = useRef(pageKey);
  const daysLenRef = useRef(days.length);
  const headFirstRects = useRef<Map<string, DOMRect>>(new Map());
  const bodyFirstRects = useRef<Map<string, DOMRect>>(new Map());
  const viewZoomTimer = useRef(0);

  useLayoutEffect(() => {
    onTurnRef.current = props.onTurn;
  });

  useEffect(() => {
    const listen = rootRef.current;
    const measure = clipRef.current;
    const head = headTrackRef.current;
    const body = bodyTrackRef.current;
    if (!listen || !measure || !head || !body) return;
    const binding = bindPeriodSwipe(listen, measure, [head, body], (dir) => onTurnRef.current?.(dir), () => listen.hasAttribute("data-dragging"));
    resetSwipe.current = binding.reset;
    return () => {
      binding.destroy();
      resetSwipe.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    if (seenPage.current === pageKey) return;
    seenPage.current = pageKey;
    resetSwipe.current?.();
  }, [pageKey]);

  // FLIP only when the column count changes (Tag ↔ 5 ↔ 7), not when the period slides.
  useLayoutEffect(() => {
    const head = headTrackRef.current;
    const body = bodyTrackRef.current;
    if (!head || !body) return;

    const store = () => {
      headFirstRects.current = measureDayRects(head);
      bodyFirstRects.current = measureDayRects(body);
    };

    const prevLen = daysLenRef.current;
    if (prevLen === days.length) {
      store();
      return;
    }
    daysLenRef.current = days.length;

    if (prefersReducedMotion()) {
      store();
      return;
    }

    const lastHead = measureDayRects(head);
    const lastBody = measureDayRects(body);
    playViewZoom(head.querySelectorAll<HTMLElement>("[data-day]"), headFirstRects.current, lastHead);
    playViewZoom(body.querySelectorAll<HTMLElement>("[data-day]"), bodyFirstRects.current, lastBody);

    window.clearTimeout(viewZoomTimer.current);
    viewZoomTimer.current = window.setTimeout(store, VIEW_ZOOM_MS + 40);

    return () => window.clearTimeout(viewZoomTimer.current);
  }, [days.length, pageKey]);

  const capAt = (list: string[], index: number) => (props.capacityOf ? props.capacityOf(list[index]) : (capacities[index] ?? 0));
  const templateFor = (list: string[]) => list.map((_, i) => (capAt(list, i) > 0 ? "minmax(0, 1fr)" : "minmax(0, 0.6fr)")).join(" ");
  const draggingId = drag && drag.kind !== "create" ? drag.entry.id : null;

  return (
    <div
      ref={rootRef}
      className={styles.calendar}
      style={{
        ["--days" as string]: String(days.length),
        ["--hour-height" as string]: `${hourPx}px`,
        ["--mark-half" as string]: String(markHalf),
        ["--mark-quarter" as string]: String(markQuarter),
        ["--mark-five" as string]: String(markFive),
      }}
      data-dragging={drag ? "" : undefined}
    >
      <div className={styles.zoom} data-on={zoomOn ? "" : undefined} aria-hidden="true">
        {zoomLabel(hoursInView)}
      </div>
      <div className={styles.scroller} ref={scrollerRef}>
        <div className={styles.stickyHead}>
          <div className={styles.corner} />
          <div className={styles.slideClip}>
            <div className={styles.slideTrack} ref={headTrackRef}>
              {pageDays.map((list, page) => (
                <div key={list[0] ?? page} className={styles.slidePage} style={{ gridTemplateColumns: templateFor(list) }} inert={page === 1 ? undefined : true} aria-hidden={page === 1 ? undefined : true}>
                  {list.map((day, i) => {
              const total = totals[day] ?? 0;
              const cap = capAt(list, i);
              const ratio = cap ? Math.min(total / cap, 1) : 0;
              return (
                <button
                  key={day}
                  type="button"
                  className={styles.dayHead}
                  data-day={page === 1 ? day : undefined}
                  data-today={day === today ? "" : undefined}
                  data-selected={day === selected ? "" : undefined}
                  data-off={cap === 0 ? "" : undefined}
                  aria-pressed={day === selected}
                  onClick={() => page === 1 && props.onSelectDay(day)}
                >
                  <span className={styles.dayName}>
                    <span className={styles.dayAbbrev}>{weekdayShort(day)}</span>
                    <span className={styles.dayDate}>{dayOfMonth(day)}</span>
                  </span>
                  <span className={styles.dayTotal}>
                    {cap ? (
                      <>
                        <span className={styles.logged}>{formatDuration(total)}</span>
                        <span className={styles.capacity}> / {formatDuration(cap)}</span>
                      </>
                    ) : (
                      <span className={total ? styles.logged : styles.capacity}>{total ? formatDuration(total) : "frei"}</span>
                    )}
                  </span>
                  <span className={styles.meter} aria-hidden="true">
                    <span style={{ width: `${Math.round(ratio * 100)}%` }} />
                  </span>
                </button>
                  );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className={styles.body} style={{ height: 24 * hourPx }}>
          <div className={styles.gutter} aria-hidden="true">
            {Array.from({ length: 23 }, (_, k) => k + 1).map((h) => (
              <div key={h} className={styles.hour} style={{ top: h * hourPx }}>
                {hourLabel(h)}
              </div>
            ))}
          </div>
          <div className={styles.slideClip} ref={clipRef}>
            <div className={styles.slideTrack} ref={bodyTrackRef}>
              {pageDays.map((list, page) => (
                <div key={list[0] ?? page} className={styles.slidePage} style={{ gridTemplateColumns: templateFor(list) }} inert={page === 1 ? undefined : true} aria-hidden={page === 1 ? undefined : true}>
          {list.map((day, i) => {
            const layout = byDay.get(day)!;
            const isCreate = drag?.kind === "create" && drag.date === day;
            const ghost = isCreate ? createRange(drag) : null;
            return (
              <div
                key={day}
                ref={
                  page === 1
                    ? (el) => {
                        columnRefs.current[i] = el;
                      }
                    : undefined
                }
                className={styles.column}
                data-day={page === 1 ? day : undefined}
                data-off={capAt(list, i) === 0 ? "" : undefined}
                data-selected={day === selected ? "" : undefined}
                data-today={day === today ? "" : undefined}
                onPointerDown={page === 1 ? (ev) => onGridPointerDown(ev, day) : undefined}
              >
                {props.suggestionActions
                  ? suggestionsByDay.get(day)!.places.map((p) => {
                      const height = ((p.drawnEnd - p.start) / 60) * hourPx;
                      const top = (p.start / 60) * hourPx + 1;
                      const h = height < 20 ? Math.max(height - 1, 10) : Math.max(height - 2, 14);
                      const style = p.narrow
                        ? { top, height: h, right: 2 + p.column * (STRIP + STRIP_GAP), width: STRIP }
                        : { top, height: h, left: `calc(${(p.column * 100) / p.columns}% + 2px)`, width: `calc(${100 / p.columns}% - ${p.columns > 1 ? 3 : 6}px)` };
                      return <SuggestionBlock key={p.s.key} s={p.s} labels={labels} style={style} height={height} narrow={p.narrow} actions={props.suggestionActions!} />;
                    })
                  : null}
                {layout.timed.map((p) => {
                  const e = p.entry;
                  const inset = suggestionsByDay.get(day)!.inset.get(e.id) ?? 0;
                  const label = e.projectId ? labels.projects[e.projectId] : undefined;
                  const height = ((p.drawnEnd - p.start) / 60) * hourPx;
                  const width = 100 / p.columns;
                  // Under one slot: the title only, with the duration in the tooltip.
                  const short = p.end - p.start < SLOT;
                  const long = isLongEntry(e.minutes);
                  const missingClock = entries.find((x) => x.id === e.id)?.start == null;
                  const name = e.projectId
                    ? `${label?.name ?? "Projekt"}, ${e.taskId ? (labels.tasks[e.taskId] ?? "Tätigkeit") : "Keine Tätigkeit"}`
                    : "Ohne Projekt";
                  const when = missingClock ? "" : `, ${clock(p.start)} bis ${p.end >= 1440 ? "24:00" : clock(p.end)}`;
                  const block = (
                    <div
                      key={e.id}
                      role="button"
                      tabIndex={page === 1 ? 0 : -1}
                      className={styles.block}
                      data-size={short ? "tiny" : height < 20 ? "xs" : height < 36 ? "sm" : height < 52 ? "md" : undefined}
                      data-dragging={e.id === draggingId ? "" : undefined}
                      data-pending={e.id.startsWith("tmp-") ? "" : undefined}
                      data-long={long ? "" : undefined}
                      style={{
                        ...projectColorStyle(label?.color ?? 10),
                        top: (p.start / 60) * hourPx + 1,
                        // One slot is 11px: a block that short keeps a 1px gap to the next slot instead of growing into it.
                        height: height < 20 ? Math.max(height - 1, 10) : Math.max(height - 2, 14),
                        left: `calc(${p.column * width}% + 2px - ${(p.column * inset) / p.columns}px)`,
                        width: `calc(${width}% - ${(p.columns > 1 ? 3 : 6) + inset / p.columns}px)`,
                      }}
                      data-narrow={p.columns > 1 ? "" : undefined}
                      title={long ? undefined : `${short ? `${name}, ${formatDuration(e.minutes)}` : name}${e.note ? `: ${e.note}` : ""}${taskTip(labels, e.taskId)}`}
                      aria-label={`${name}${when}, ${formatDuration(e.minutes)}${long ? ", über 24 Stunden" : ""}`}
                      onPointerDown={page === 1 ? (ev) => onEntryPointerDown(ev, e) : undefined}
                      onKeyDown={page === 1 ? (ev) => openOnKey(ev, e) : undefined}
                    >
                      <span className={styles.blockTop}>
                        <span className={styles.blockProject}>{label?.name ?? (e.projectId ? "Projekt" : "Ohne Projekt")}</span>
                        {props.changed?.has(e.id) ? (
                          <IconNoticeSoon size={12} aria-label="Termin geändert" className={styles.blockChanged} />
                        ) : null}
                        {short ? null : <span className={styles.blockDuration}>{formatDuration(e.minutes)}</span>}
                      </span>
                      <span className={styles.blockMeta}>
                        {label?.clientName ? <Logo name={label.clientName} src={label.clientLogoUrl} size={16} letter={false} /> : null}
                        <span className={styles.blockMetaText}>
                          {label?.clientName ? `${label.clientName}, ` : ""}
                          {e.taskId ? (labels.tasks[e.taskId] ?? "") : ""}
                        </span>
                        {e.asana ? <AsanaTaskLink task={e.asana} size={12} /> : null}
                      </span>
                      {e.note ? <span className={styles.blockNote}>{e.note}</span> : null}
                      {long ? null : <span className={styles.handle} data-handle="resize" aria-hidden="true" />}
                    </div>
                  );
                  return long ? (
                    <Tooltip key={e.id} label={LONG_ENTRY_TIP} side="bottom" wrap>
                      {block}
                    </Tooltip>
                  ) : (
                    block
                  );
                })}
                {ghost ? (
                  <div
                    className={styles.ghost}
                    style={{ top: (ghost.start / 60) * hourPx + 1, height: ((ghost.end - ghost.start) / 60) * hourPx - 2 }}
                  >
                    <span>
                      {clock(ghost.start)} bis {clock(ghost.end)}
                    </span>
                    <span className={styles.blockDuration}>{formatDuration(ghost.end - ghost.start)}</span>
                  </div>
                ) : null}
                {day === today ? (
                  <div className={styles.now} style={{ top: (nowMinutes / 60) * hourPx }} role="presentation" />
                ) : null}
              </div>
            );
          })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
