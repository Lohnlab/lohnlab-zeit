"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { capacityOn } from "@/domain/calendar";
import { formatDuration } from "@/domain/duration";
import { todayIn, weekOf, workdaysOf } from "@/domain/week";
import { addDays, isIsoDate, utcToZoned, zonedToUtc } from "@/domain/zoned";
import { deleteEntry, listEntries, pickerFor, saveEntry } from "@/server/entries";
import type { Entry, Labels, Person, PickerProject, SaveEntryInput } from "@/server/time-types";
import { Avatar } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { IconButton } from "@/ui/IconButton";
import { IconCalendarUp, IconExpenses, IconMarkAllRead, IconNext, IconPrevious } from "@/ui/icons";
import Link from "next/link";
import type { Suggestion } from "@/domain/gcal/suggest";
import { applyCalendarChange, dismissCalendarEvent, hideCalendarTitle, logCalendarEvents } from "@/server/calendar/actions";
import type { CalendarData, LogItem } from "@/server/calendar/types";
import { GoogleMark } from "./calendar/GoogleMark";
import { OutlookMark } from "./calendar/OutlookMark";
import { LogAllDialog } from "./calendar/LogAllDialog";
import { SuggestionPanel, type LogValues } from "./calendar/SuggestionPanel";
import type { SuggestionActions } from "./calendar/SuggestionBlock";
import { useCalendar } from "./calendar/useCalendar";
import { ActivityBanner } from "./activity/ActivityBanner";
import { ActivityPanel, type ActivityLogValues } from "./activity/ActivityPanel";
import { useActivity } from "./activity/useActivity";
import type { ActivitySuggestionView } from "@/server/activity/actions";
import calStyles from "./calendar/calendar.module.css";
import { HeaderSlot } from "@/ui/HeaderSlot";
import { Select } from "@/ui/Select";
import { Tabs } from "@/ui/Tabs";
import { useToast } from "@/ui/Toast";
import { ASSISTANT_ENTRIES_EVENT, type AssistantEntriesDetail } from "../assistant/AssistantProvider";
import { TIMER_ENTRY_EVENT, useTimer } from "../timer/Timer";
import { EntryDialog, type DialogState, type EntryValues } from "./EntryDialog";
import { DemoReadOnly } from "../_demo/DemoContext";
import { taskForProject } from "./TaskPicker";
import { WeekCalendar, type EntryPatch } from "./WeekCalendar";
import { bindPeriodSwipe } from "./periodSwipe";
import { addMonthsTo, dayHeading, dayHeadingCompact, dayTitle, monthGrid, monthTitle, monthTitleCompact, rangeTitle, rangeTitleCompact } from "./format";
import { HolidayNotice } from "./HolidayNotice";
import { MonthCalendar } from "./MonthCalendar";
import { ExpenseDialog, type ExpenseCategoryOption, type ExpenseDialogState } from "../expenses/ExpenseDialog";
import styles from "./time.module.css";

export type View = "day" | "work" | "week" | "month";

type Picker = { projects: PickerProject[]; labels: Labels };

type Props = {
  slug: string;
  timezone: string;
  weekStartsOn: 0 | 1;
  notesRequired: boolean;
  today: string;
  viewerId: string;
  people: Person[];
  canPickPerson: boolean;
  initial: { date: string; view: View | null; personId: string; entries: Entry[]; picker: Picker };
  /** The workspace's holidays by date, for the month view. */
  holidays?: Record<string, string>;
  /** The person's Google Calendar data for the first week, or null when the feature is off. */
  calendar: CalendarData | null;
  /** The expense categories while the Expenses module is on: the header offers Add expense for the day. */
  expenses?: { categories: ExpenseCategoryOption[]; canSetBillableAll: boolean } | null;
  /** The Invoices module is on: the entry dialog says which invoice an entry is billed on. */
  invoicesOn?: boolean;
};

const CALENDAR_MESSAGES: Record<string, { message: string; tone?: "error" }> = {
  connected: { message: "Google Kalender verbunden." },
  denied: { message: "Google Kalender wurde nicht verbunden." },
  scope: { message: "Google Kalender wurde nicht verbunden: Erlaub auf dem Google-Bildschirm das Lesen von Kalendereinträgen.", tone: "error" },
  failed: { message: "Google Kalender konnte nicht verbunden werden. Bitte versuch es erneut.", tone: "error" },
  "ms-connected": { message: "Outlook Kalender verbunden." },
  "ms-denied": { message: "Outlook Kalender wurde nicht verbunden." },
  "ms-scope": { message: "Outlook Kalender wurde nicht verbunden: Erlaub auf dem Microsoft-Bildschirm das Lesen des Kalenders.", tone: "error" },
  "ms-failed": { message: "Outlook Kalender konnte nicht verbunden werden. Bitte versuch es erneut.", tone: "error" },
};

const PHONE = "(max-width: 767px)";
const EMPTY_HOLIDAYS: Record<string, string> = {};

function subscribePhone(cb: () => void) {
  const mq = window.matchMedia(PHONE);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

function useIsPhone() {
  return useSyncExternalStore(
    subscribePhone,
    () => window.matchMedia(PHONE).matches,
    () => false,
  );
}

function isTyping(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.closest("dialog[open]") !== null;
}

let tempId = 0;

function valuesOf(entry: Entry): EntryValues {
  return {
    projectId: entry.projectId,
    taskId: entry.taskId,
    entryDate: entry.entryDate,
    minutes: entry.minutes,
    note: entry.note,
    start: entry.start,
    end: entry.end,
  };
}

export function TimeScreen(props: Props) {
  const { slug, timezone, weekStartsOn, notesRequired, viewerId, people, canPickPerson, initial, invoicesOn = false } = props;
  const toast = useToast();
  const isPhone = useIsPhone();
  // The running timer's stop button is the screen's one lime action while it runs.
  const timerApi = useTimer();
  const timerRunning = Boolean(timerApi?.timer);
  const setTimerQuick = timerApi?.setQuick;

  const [date, setDate] = useState(initial.date);
  const [viewParam, setViewParam] = useState<View | null>(initial.view);
  const [personId, setPersonId] = useState(initial.personId);
  const [entries, setEntries] = useState<Entry[]>(initial.entries);
  const [picker, setPicker] = useState<Picker>(initial.picker);
  const [loading, setLoading] = useState(false);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [expenseDialog, setExpenseDialog] = useState<ExpenseDialogState | null>(null);
  const [quickProject, setQuickProject] = useState<string | null>(null);
  const [quickTask, setQuickTask] = useState<string | null>(null);
  const [today, setToday] = useState(props.today);
  const [nowMinutes, setNowMinutes] = useState(() => utcToZoned(new Date().toISOString(), timezone).minutes);

  const view: View = viewParam ?? (isPhone ? "day" : "work");
  const days = useMemo(() => weekOf(date, weekStartsOn), [date, weekStartsOn]);
  // Day is one full-width column; work hides the weekend; week shows all seven.
  const gridDays = useMemo(() => {
    if (view === "day") return [date];
    if (view === "week") return days;
    return workdaysOf(days);
  }, [view, date, days]);
  // The days whose entries are loaded: the week, or in month view the month's whole weeks.
  const range = useMemo(() => (view === "month" ? monthGrid(date, weekStartsOn) : days), [view, date, weekStartsOn, days]);
  const loadFrom = view === "month" ? monthGrid(addMonthsTo(date, -1), weekStartsOn)[0] : addDays(range[0], -7);
  const loadTo = view === "month" ? monthGrid(addMonthsTo(date, 1), weekStartsOn).at(-1)! : addDays(range[range.length - 1], 7);
  const covered = useRef({ from: range[0], to: range[range.length - 1], personId });
  const loadedPerson = useRef(personId);
  const request = useRef(0);

  const person = people.find((p) => p.id === personId);
  const weekly = person?.weeklyCapacityMinutes ?? 2400;
  const holidays = props.holidays ?? EMPTY_HOLIDAYS;
  const capacities = useMemo(() => days.map((d) => (holidays[d] ? 0 : capacityOn(d, weekly))), [days, weekly, holidays]);
  const gridCaps = useMemo(
    () => gridDays.map((d) => (holidays[d] ? 0 : capacityOn(d, weekly))),
    [gridDays, holidays, weekly],
  );

  const totals = useMemo(() => {
    const t: Record<string, number> = {};
    for (const e of entries) t[e.entryDate] = (t[e.entryDate] ?? 0) + e.minutes;
    return t;
  }, [entries]);
  const weekEntries = entries.filter((e) => e.entryDate >= days[0] && e.entryDate <= days[6]);
  const monthKey = date.slice(0, 7);
  const monthEntries = view === "month" ? entries.filter((e) => e.entryDate.startsWith(monthKey)) : weekEntries;
  const weekTotal = (
    view === "month"
      ? monthEntries
      : view === "day"
        ? weekEntries.filter((e) => e.entryDate === date)
        : view === "work"
          ? weekEntries.filter((e) => gridDays.includes(e.entryDate))
          : weekEntries
  ).reduce((s, e) => s + e.minutes, 0);
  const weekCapacity =
    view === "month"
      ? range.filter((d) => d.startsWith(monthKey) && !holidays[d]).reduce((s, d) => s + capacityOn(d, weekly), 0)
      : view === "day"
        ? holidays[date]
          ? 0
          : capacityOn(date, weekly)
        : view === "work"
          ? gridCaps.reduce((s, c) => s + c, 0)
          : capacities.reduce((s, c) => s + c, 0);

  // ---- Google Calendar suggestions: the viewer's own events, on their own screen only.
  const ownScreen = personId === viewerId;
  const cal = useCalendar({
    slug,
    from: loadFrom,
    to: loadTo,
    active: ownScreen && props.calendar !== null,
    timezone,
    entries,
    projects: picker.projects,
    initial: props.calendar,
  });
  const calStatus = props.calendar === null ? "off" : (cal.data?.status ?? "disconnected");
  const googleStatus = props.calendar === null ? "off" : (cal.data?.googleStatus ?? calStatus);
  const outlookStatus = props.calendar === null ? "off" : (cal.data?.outlookStatus ?? "off");
  const [panel, setPanel] = useState<{ s: Suggestion; rect: DOMRect; el: HTMLElement } | null>(null);
  const [activityPanel, setActivityPanel] = useState<{ s: ActivitySuggestionView; rect: DOMRect; el: HTMLElement } | null>(null);
  const [logAll, setLogAll] = useState(false);
  const activity = useActivity({
    slug,
    from: loadFrom,
    to: loadTo,
    day: date,
    active: ownScreen,
  });
  const [logAllErrors, setLogAllErrors] = useState<Record<string, string>>({});
  const [logAllBusy, setLogAllBusy] = useState(false);
  const [activityLogBusy, setActivityLogBusy] = useState(false);
  const changedIds = useMemo(() => new Set(cal.changes.keys()), [cal.changes]);
  const recentProjectIds = useMemo(() => picker.projects.filter((p) => (p.recentTaskIds?.length ?? 0) > 0).map((p) => p.id), [picker.projects]);

  // The last project from the entry dialog prefills the header's start dialog.
  useEffect(() => {
    if (!setTimerQuick) return;
    setTimerQuick({ projectId: quickProject, taskId: quickTask });
  }, [setTimerQuick, quickProject, quickTask]);
  useEffect(() => () => setTimerQuick?.(null), [setTimerQuick]);

  // Deep link from the extension popup: /time?activity=1 scrolls to the browser block.
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!new URLSearchParams(window.location.search).has("activity")) return;
    const el = document.getElementById("activity-review");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [activity.segmentCount, activity.suggestions.length]);

  // The clock: the now line and "today" follow the workspace zone.
  useEffect(() => {
    const tick = () => {
      const now = utcToZoned(new Date().toISOString(), timezone);
      setNowMinutes(now.minutes);
      setToday(todayIn(timezone));
    };
    const id = window.setInterval(tick, 30_000);
    return () => window.clearInterval(id);
  }, [timezone]);

  // The URL holds the selected day, the view and the person, so a reload or a link shows the same screen.
  const writeUrl = useCallback(
    (next: { date: string; view: View | null; personId: string }, mode: "push" | "replace" = "push") => {
      const params = new URLSearchParams();
      params.set("week", next.date);
      if (next.view) params.set("view", next.view);
      if (next.personId !== viewerId) params.set("person", next.personId);
      const url = `?${params.toString()}`;
      if (mode === "push") window.history.pushState(null, "", url);
      else window.history.replaceState(null, "", url);
    },
    [viewerId],
  );

  const go = useCallback(
    (next: Partial<{ date: string; view: View | null; personId: string }>, mode: "push" | "replace" = "push") => {
      const state = { date: next.date ?? date, view: next.view !== undefined ? next.view : viewParam, personId: next.personId ?? personId };
      setDate(state.date);
      setViewParam(state.view);
      setPersonId(state.personId);
      writeUrl(state, mode);
    },
    [date, viewParam, personId, writeUrl],
  );

  useEffect(() => {
    function onPop() {
      const q = new URLSearchParams(window.location.search);
      const w = q.get("week");
      const v = q.get("view");
      const p = q.get("person");
      setDate(w && isIsoDate(w) ? w : props.today);
      setViewParam(v === "day" || v === "work" || v === "week" || v === "month" ? v : null);
      setPersonId(p && people.some((x) => x.id === p) ? p : viewerId);
    }
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [people, viewerId, props.today]);

  // Load the visible span plus the page on either side, so a swipe already has its entries.
  useEffect(() => {
    const samePerson = covered.current.personId === personId;
    const visibleCovered = samePerson && range[0] >= covered.current.from && range[range.length - 1] <= covered.current.to;
    if (samePerson && loadFrom >= covered.current.from && loadTo <= covered.current.to) return;
    const id = ++request.current;
    const personChanged = loadedPerson.current !== personId;
    if (!visibleCovered) setLoading(true);
    Promise.all([
      listEntries(slug, personId, loadFrom, loadTo),
      personChanged ? pickerFor(slug, personId) : Promise.resolve(null),
    ]).then(([list, nextPicker]) => {
      if (id !== request.current) return;
      setLoading(false);
      if (!list.ok) {
        toast.show({ message: list.error, tone: "error" });
        return;
      }
      covered.current = { from: loadFrom, to: loadTo, personId };
      setEntries(list.entries);
      if (nextPicker) {
        loadedPerson.current = personId;
        if (nextPicker.ok) {
          setPicker({ projects: nextPicker.projects, labels: nextPicker.labels });
          setQuickProject(null);
          setQuickTask(null);
        } else toast.show({ message: nextPicker.error, tone: "error" });
      }
    });
  }, [loadFrom, loadTo, personId, range, slug, toast]);

  // A stopped timer (this tab or another) adds its entry when it belongs to the shown person.
  useEffect(() => {
    function onTimerEntry(e: Event) {
      const entry = (e as CustomEvent<Entry>).detail;
      if (!entry || entry.memberId !== personId) return;
      setEntries((list) => (list.some((x) => x.id === entry.id) ? list : [...list, entry]));
    }
    window.addEventListener(TIMER_ENTRY_EVENT, onTimerEntry);
    return () => window.removeEventListener(TIMER_ENTRY_EVENT, onTimerEntry);
  }, [personId]);

  // Entries the person confirmed in the assistant panel: add or replace, and remove deleted ones.
  useEffect(() => {
    function onAssistant(e: Event) {
      const detail = (e as CustomEvent<AssistantEntriesDetail>).detail;
      if (!detail) return;
      const saved = detail.saved.filter((x) => x.memberId === personId && days.includes(x.entryDate));
      const gone = new Set([...detail.deletedIds, ...detail.saved.map((x) => x.id)]);
      setEntries((list) => [
        ...list.filter((x) => !gone.has(x.id)),
        ...saved,
      ]);
    }
    window.addEventListener(ASSISTANT_ENTRIES_EVENT, onAssistant);
    return () => window.removeEventListener(ASSISTANT_ENTRIES_EVENT, onAssistant);
  }, [personId, days]);

  // ---- Writes. Each one changes the screen first and puts it back with a toast if the server refuses.

  const toInput = useCallback(
    (values: EntryValues, id?: string): SaveEntryInput => ({
      id,
      memberId: personId,
      projectId: values.projectId,
      taskId: values.taskId,
      entryDate: values.entryDate,
      minutes: values.minutes,
      note: values.note,
      startsAt: values.start !== null ? zonedToUtc(values.entryDate, values.start, timezone) : undefined,
      endsAt: values.start !== null && values.end !== null ? zonedToUtc(values.entryDate, values.end, timezone) : undefined,
      ...(values.asana !== undefined ? { asanaTaskGid: values.asana?.gid ?? null } : {}),
      ...(values.billable !== undefined ? { billable: values.billable } : {}),
    }),
    [personId, timezone],
  );

  const create = useCallback(
    async (values: EntryValues) => {
      const tmp: Entry = { ...values, id: `tmp-${++tempId}`, memberId: personId };
      setEntries((list) => [...list, tmp]);
      const res = await saveEntry(slug, toInput(values));
      if (res.ok) {
        setEntries((list) => list.map((e) => (e.id === tmp.id ? res.entry : e)));
      } else {
        setEntries((list) => list.filter((e) => e.id !== tmp.id));
        toast.show({ message: res.error, tone: "error" });
      }
      return res.ok;
    },
    [personId, slug, toInput, toast],
  );

  const update = useCallback(
    async (previous: Entry, values: EntryValues) => {
      const next: Entry = { ...previous, ...values };
      setEntries((list) => list.map((e) => (e.id === previous.id ? next : e)));
      const res = await saveEntry(slug, toInput(values, previous.id));
      if (res.ok) {
        setEntries((list) => list.map((e) => (e.id === previous.id ? res.entry : e)));
      } else {
        setEntries((list) => list.map((e) => (e.id === previous.id ? previous : e)));
        toast.show({ message: res.error, tone: "error" });
      }
    },
    [slug, toInput, toast],
  );

  const remove = useCallback(
    async (entry: Entry) => {
      setEntries((list) => list.filter((e) => e.id !== entry.id));
      const res = await deleteEntry(slug, entry.id);
      if (!res.ok) {
        setEntries((list) => [...list, entry]);
        toast.show({ message: res.error, tone: "error" });
        return;
      }
      const values = valuesOf(entry);
      toast.show({
        message: "Eintrag gelöscht.",
        duration: 6000,
        action: { label: "Rückgängig", onClick: () => void create(values) },
      });
    },
    [slug, toast, create],
  );

  /**
   * Logs calendar events. Each one shows at once as an entry linked to its event, so its
   * suggestion goes away; a refused one comes back with the reason.
   */
  const logEvents = useCallback(
    async (items: (LogItem & { key: string })[], show: (s: Suggestion) => EntryValues | null, list: Suggestion[]) => {
      const temps = new Map<string, Entry>();
      for (const item of items) {
        const sug = list.find((x) => x.key === item.key);
        const values = sug ? show(sug) : null;
        if (!sug || !values) continue;
        temps.set(item.key, { ...values, id: `tmp-${++tempId}`, memberId: personId, calendar: { calendarId: sug.calendarId, eventId: sug.eventId, startsAt: null, endsAt: null } });
      }
      setEntries((e) => [...e, ...temps.values()]);
      const res = await logCalendarEvents(
        slug,
        items.map((i) => ({ calendarId: i.calendarId, eventId: i.eventId, projectId: i.projectId, taskId: i.taskId, minutes: i.minutes, note: i.note, remember: i.remember })),
      );
      const tempIds = new Set([...temps.values()].map((t) => t.id));
      if (!res.ok) {
        setEntries((e) => e.filter((x) => !tempIds.has(x.id)));
        toast.show({ message: res.error, tone: "error" });
        return { added: [] as Entry[], errors: Object.fromEntries(items.map((i) => [i.key, res.error])) as Record<string, string> };
      }
      const added = res.results.flatMap((r) => (r.ok ? [r.entry] : []));
      const errors: Record<string, string> = {};
      for (const r of res.results) if (!r.ok) errors[r.key] = r.error;
      setEntries((e) => [...e.filter((x) => !tempIds.has(x.id)), ...added]);
      return { added, errors };
    },
    [slug, personId, toast],
  );

  const valuesFor = useCallback(
    (s: Suggestion, v: { projectId: string; taskId: string; minutes: number; note: string }): EntryValues => ({
      projectId: v.projectId,
      taskId: v.taskId,
      entryDate: s.date,
      minutes: v.minutes,
      note: v.note,
      start: s.start,
      end: s.start !== null ? Math.min(1440, s.start + v.minutes) : null,
    }),
    [],
  );

  const undoAdded = useCallback(
    (added: Entry[]) => {
      for (const entry of added) {
        setEntries((list) => list.filter((e) => e.id !== entry.id));
        void deleteEntry(slug, entry.id).then((r) => {
          if (!r.ok) {
            setEntries((list) => [...list, entry]);
            toast.show({ message: r.error, tone: "error" });
          }
        });
      }
    },
    [slug, toast],
  );

  const logOne = useCallback(
    async (s: Suggestion, v: LogValues | null) => {
      const choice = v ?? (s.rule && s.minutes !== null ? { projectId: s.rule.projectId, taskId: s.rule.taskId, minutes: s.minutes, note: s.note, remember: false } : null);
      if (!choice) return;
      const item = { key: s.key, calendarId: s.calendarId, eventId: s.eventId, projectId: choice.projectId, taskId: choice.taskId, minutes: choice.minutes, note: choice.note, remember: choice.remember };
      const { added, errors } = await logEvents([item], (x) => valuesFor(x, choice), [s]);
      if (errors[s.key]) {
        toast.show({ message: errors[s.key], tone: "error" });
        return;
      }
      if (choice.remember) void cal.reload();
      const label = picker.labels.projects[choice.projectId]?.name ?? "dem Projekt";
      toast.show({
        message: `${formatDuration(choice.minutes)} auf ${label} erfasst.`,
        duration: 6000,
        action: { label: "Rückgängig", onClick: () => undoAdded(added) },
      });
    },
    [logEvents, valuesFor, toast, picker.labels, undoAdded, cal],
  );

  /** Sets "Not work" on one event, on screen first. Returns false when the server refused. */
  const setDismissed = useCallback(
    async (s: Suggestion, dismissed: boolean) => {
      const set = (value: boolean) =>
        cal.patch((d) => ({ ...d, events: d.events.map((e) => (e.calendarId === s.calendarId && e.googleEventId === s.eventId ? { ...e, dismissed: value } : e)) }));
      set(dismissed);
      const r = await dismissCalendarEvent(slug, s.calendarId, s.eventId, dismissed);
      if (r.ok) return true;
      set(!dismissed);
      toast.show({ message: r.error, tone: "error" });
      return false;
    },
    [cal, slug, toast],
  );

  const dismissOne = useCallback(
    async (s: Suggestion) => {
      if (await setDismissed(s, true)) {
        toast.show({ message: "Termin ausgeblendet.", duration: 6000, action: { label: "Rückgängig", onClick: () => void setDismissed(s, false) } });
      }
    },
    [setDismissed, toast],
  );

  /** "Never suggest events named X", or its undo. */
  const setHidden = useCallback(
    async (s: Suggestion, hidden: boolean) => {
      const r = await hideCalendarTitle(slug, s.title, hidden);
      if (!r.ok) {
        toast.show({ message: r.error, tone: "error" });
        return false;
      }
      await cal.reload();
      return true;
    },
    [cal, slug, toast],
  );

  const hideName = useCallback(
    async (s: Suggestion) => {
      if (!(await setHidden(s, true))) return;
      toast.show({
        message: `Termine mit dem Namen „${s.title.length > 40 ? `${s.title.slice(0, 37)}...` : s.title}“ sind ausgeblendet.`,
        duration: 6000,
        action: { label: "Rückgängig", onClick: () => void setHidden(s, false) },
      });
    },
    [setHidden, toast],
  );

  const suggestionActions: SuggestionActions = {
    onOpen: (s, el) => setPanel({ s, el, rect: el.getBoundingClientRect() }),
    onLog: (s) => void logOne(s, null),
    onDismiss: (s) => void dismissOne(s),
  };

  // The person comes back from Google's consent screen with ?calendar=...: say what happened once.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const result = params.get("calendar");
    if (!result) return;
    params.delete("calendar");
    const rest = params.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${rest ? `?${rest}` : ""}`);
    const m = CALENDAR_MESSAGES[result];
    if (m) toast.show({ message: m.message, tone: m.tone });
  }, [toast]);

  /** Reads the person's projects again, after a project is created from a picker. */
  const refreshPicker = useCallback(async () => {
    const r = await pickerFor(slug, personId);
    if (!r.ok) return null;
    setPicker({ projects: r.projects, labels: r.labels });
    return r.projects;
  }, [slug, personId]);

  // ---- Dialog

  const openNew = useCallback(
    (day: string, start: number | null = null, end: number | null = null) => {
      const p = picker.projects.find((x) => x.id === quickProject);
      // A click on the grid brings its own range. Every other new entry starts at the current time.
      const clockStart = start ?? utcToZoned(new Date().toISOString(), timezone).minutes;
      setDialog({
        entry: null,
        projectId: p?.id ?? null,
        taskId: p && quickTask && p.tasks.some((t) => t.id === quickTask) ? quickTask : (p?.tasks[0]?.id ?? null),
        date: day,
        minutes: start !== null && end !== null ? end - start : null,
        start: clockStart,
        note: "",
      });
    },
    [picker.projects, quickProject, quickTask, timezone],
  );

  // "Add time" on a project row and "New entry" in the command menu open here with ?new=1 and an
  // optional project; the query is removed once the dialog opens.
  const openedFromUrl = useRef(false);
  useEffect(() => {
    if (openedFromUrl.current) return;
    openedFromUrl.current = true;
    const params = new URLSearchParams(window.location.search);
    if (params.get("new") !== "1") return;
    const p = picker.projects.find((x) => x.id === params.get("project"));
    params.delete("new");
    params.delete("project");
    const rest = params.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${rest ? `?${rest}` : ""}`);
    if (p) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- opens the dialog the URL asked for, once
      setDialog({ entry: null, projectId: p.id, taskId: taskForProject(p, null), date: today, minutes: null, start: utcToZoned(new Date().toISOString(), timezone).minutes, note: "" });
    } else openNew(today);
  }, [picker.projects, today, openNew, timezone]);

  const openEdit = useCallback((entry: Entry) => {
    setDialog({
      entry,
      projectId: entry.projectId,
      taskId: entry.taskId,
      date: entry.entryDate,
      minutes: entry.minutes,
      start: entry.start,
      note: entry.note,
    });
  }, []);

  function onDialogSave(values: EntryValues, entry: Entry | null) {
    setDialog(null);
    setQuickProject(values.projectId);
    setQuickTask(values.taskId);
    if (entry) void update(entry, values);
    else void create(values);
  }

  function onDuplicate(values: EntryValues) {
    setDialog(null);
    // The copy starts when the original ends. If that would pass midnight, it ends at midnight instead.
    const after = values.end !== null && values.end + values.minutes <= 1440 ? values.end : Math.max(0, 1440 - Math.min(values.minutes, 1440));
    const minutes = Math.min(values.minutes, 1440 - after);
    void create({ ...values, start: after, end: after + minutes, minutes });
    toast.show({ message: "Eintrag dupliziert." });
  }

  function onCalendarChange(entry: Entry, patch: EntryPatch) {
    void update(entry, { ...valuesOf(entry), ...patch });
  }

  // ---- Navigation

  const step = useCallback(
    (direction: 1 | -1) => {
      if (view === "day") go({ date: addDays(date, direction) });
      else if (view === "month") go({ date: addMonthsTo(date, direction) });
      else go({ date: addDays(date, 7 * direction) });
    },
    [view, date, go],
  );
  const stepRef = useRef(step);
  const dialogRef = useRef(dialog);
  const monthClip = useRef<HTMLDivElement>(null);
  const monthTrack = useRef<HTMLDivElement>(null);
  const resetPeriod = useRef<(() => void) | null>(null);
  const stageKind = view === "month" ? "month" : "grid";

  useLayoutEffect(() => {
    stepRef.current = step;
    dialogRef.current = dialog;
  });

  // Month slides inside its frame. Day/work/week swipe inside the week card.
  useEffect(() => {
    if (view !== "month") return;
    const clip = monthClip.current;
    const track = monthTrack.current;
    if (!clip || !track) return;
    const binding = bindPeriodSwipe(clip, clip, [track], (dir) => stepRef.current(dir), () => dialogRef.current !== null);
    resetPeriod.current = binding.reset;
    return () => {
      binding.destroy();
      resetPeriod.current = null;
    };
  }, [view]);

  useLayoutEffect(() => {
    resetPeriod.current?.();
  }, [date, view]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || isTyping(e.target)) return;
      const key = e.key.toLowerCase();
      if (key === "n") {
        e.preventDefault();
        openNew(days.includes(date) ? date : today);
      } else if (key === "t") {
        go({ date: today });
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        step(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        step(1);
      } else if (key === "d") {
        go({ view: "day" }, "replace");
      } else if (key === "w") {
        go({ view: "week" }, "replace");
      } else if (key === "m") {
        go({ view: "month" }, "replace");
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openNew, go, step, days, date, today]);

  // "Log all" covers what is on screen: the week, or the selected day in day view.
  const visibleSuggestions = view === "day" ? cal.suggestions.filter((x) => x.date === date) : view === "work" ? cal.suggestions.filter((x) => gridDays.includes(x.date)) : cal.suggestions;
  const rememberedCount = visibleSuggestions.filter((x) => x.rule && x.minutes !== null).length;

  async function submitLogAll(items: (LogItem & { key: string })[]) {
    setLogAllBusy(true);
    const { added, errors } = await logEvents(
      items,
      (x) => {
        const item = items.find((i) => i.key === x.key)!;
        return valuesFor(x, { projectId: item.projectId, taskId: item.taskId, minutes: x.minutes ?? 0, note: item.note });
      },
      visibleSuggestions,
    );
    setLogAllBusy(false);
    setLogAllErrors(errors);
    if (items.some((i) => i.remember)) void cal.reload();
    const failed = Object.keys(errors).length;
    if (failed === 0) setLogAll(false);
    if (added.length > 0) {
      toast.show({
        message: `${added.length} ${added.length === 1 ? "Zeit" : "Zeiten"} erfasst.${failed ? ` ${failed} nicht erfasst.` : ""}`,
        duration: 6000,
        action: { label: "Rückgängig", onClick: () => undoAdded(added) },
      });
    }
  }

  const stepPrev = view === "day" ? "Vorheriger Tag" : view === "month" ? "Vorheriger Monat" : "Vorherige Woche";
  const stepNext = view === "day" ? "Nächster Tag" : view === "month" ? "Nächster Monat" : "Nächste Woche";
  const periodFull = view === "day" ? dayHeading(date) : view === "month" ? monthTitle(date) : rangeTitle(days);
  const periodCompact = view === "day" ? dayHeadingCompact(date) : view === "month" ? monthTitleCompact(date) : rangeTitleCompact(days);
  const timeOffProjects = new Set(picker.projects.filter((p) => p.type === "time_off").map((p) => p.id));
  const suggestionCounts: Record<string, number> = {};
  for (const x of cal.suggestions) suggestionCounts[x.date] = (suggestionCounts[x.date] ?? 0) + 1;

  return (
    <section className={styles.screen} data-fill="" aria-busy={loading || undefined}>
      <header className={styles.toolbar}>
        <div className={styles.period}>
          <button type="button" className={styles.todayJump} onClick={() => go({ date: today })}>
            <IconCalendarUp size={16} />
            Heute
          </button>
          <div className={styles.segment} role="group" aria-label="Zeitraum">
            <button type="button" className={styles.segmentBtn} aria-label={stepPrev} onClick={() => step(-1)}>
              <IconPrevious size={16} />
            </button>
            <button type="button" className={styles.segmentBtn} aria-label={stepNext} onClick={() => step(1)}>
              <IconNext size={16} />
            </button>
          </div>
          <PeriodTitle full={periodFull} compact={periodCompact} />
        </div>
        {canPickPerson ? (
          <HeaderSlot>
            <Select
              aria-label="Person"
              className={styles.headerPerson}
              options={people.map((p) => ({ value: p.id, label: p.id === viewerId ? `${p.name} (du)` : p.name }))}
              leading={person ? <Avatar name={person.name} src={person.avatarUrl} size={20} /> : undefined}
              value={personId}
              onChange={(e) => go({ personId: e.target.value })}
            />
          </HeaderSlot>
        ) : null}
        <p className={styles.figure}>
          <span className={styles.figureValue} data-testid="week-total">
            {formatDuration(weekTotal)}
          </span>
          <span className={styles.figureMeter} aria-hidden="true">
            <span style={{ width: `${weekCapacity ? Math.min(100, Math.round((weekTotal / weekCapacity) * 100)) : 0}%` }} />
          </span>
          <span className={styles.figureLabel}>
            erfasst, Soll <span className="tabular">{formatDuration(weekCapacity)}</span>
            {view === "month" ? " in diesem Monat" : ""}
          </span>
        </p>
        <div className={styles.controls}>
          <div className={styles.views}>
            <Tabs
              aria-label="Kalenderansicht"
              value={view}
              onChange={(v) => go({ view: v as View }, "replace")}
              items={[
                { value: "day", label: "Tag" },
                { value: "work", label: "5 Tage" },
                { value: "week", label: "7 Tage" },
                { value: "month", label: "Monat" },
              ]}
            />
          </div>
          <div className={styles.trail}>
            <div className={styles.iconGroup}>
              <DemoReadOnly>
                {props.expenses ? (
                  <IconButton
                    variant="quiet"
                    icon={<IconExpenses size={16} />}
                    label={`Ausgabe am ${dayTitle(date)} hinzufügen`}
                    onClick={() => setExpenseDialog({ expense: null, date, memberId: personId !== viewerId ? personId : undefined })}
                  />
                ) : null}
                {calStatus === "connected" && ownScreen && rememberedCount >= 2 && view !== "month" ? (
                  <IconButton
                    variant="quiet"
                    icon={<IconMarkAllRead size={16} />}
                    label={`Alle ${rememberedCount} Termine erfassen`}
                    onClick={() => {
                      setLogAllErrors({});
                      setLogAll(true);
                    }}
                  />
                ) : null}
              </DemoReadOnly>
            </div>
            <DemoReadOnly>
              <Button
                variant={timerRunning ? "quiet" : "primary"}
                className={styles.newEntry}
                shortcut="N"
                onClick={() => openNew(date)}
              >
                Zeit erfassen
              </Button>
            </DemoReadOnly>
          </div>
        </div>
      </header>

      {googleStatus === "reconnect" && ownScreen ? (
        <p className={calStyles.notice}>
          <GoogleMark size={14} className={calStyles.gMark} />
          <span>Google Kalender teilt deine Termine nicht mehr mit dieser App.</span>
          <Link href={`/w/${slug}/calendar`}>Kalendereinstellungen</Link>
        </p>
      ) : null}
      {outlookStatus === "reconnect" && ownScreen ? (
        <p className={calStyles.notice}>
          <OutlookMark size={14} className={calStyles.gMark} />
          <span>Outlook teilt deine Termine nicht mehr mit dieser App.</span>
          <Link href={`/w/${slug}/calendar`}>Kalendereinstellungen</Link>
        </p>
      ) : null}

      <HolidayNotice
        holidays={holidays}
        visible={view === "month" ? range.filter((d) => d.startsWith(monthKey)) : view === "day" ? [date] : gridDays}
      />

      {ownScreen ? (
        <ActivityBanner
          slug={slug}
          suggestions={activity.suggestions}
          segmentCount={activity.segmentCount}
          trackedMinutes={activity.trackedMinutes}
          clients={activity.clients}
          day={date}
          labels={picker.labels}
          projects={picker.projects}
          aiBusy={activity.aiBusy}
          logBusy={activityLogBusy}
          onSummarize={() => {
            void activity.summarize().then((r) => {
              if (!r.ok) toast.show({ message: r.error, tone: "error" });
              else toast.show({ message: r.created ? `${r.created} KI-Vorschläge erstellt.` : "Keine neuen KI-Vorschläge." });
            });
          }}
          onLogReady={() => {
            const ready = activity.suggestions.filter(
              (s) => s.date === date && s.projectId && s.taskId && picker.projects.some((p) => p.id === s.projectId),
            );
            if (ready.length === 0) return;
            setActivityLogBusy(true);
            void activity
              .log(
                ready.map((s) => ({
                  key: s.key,
                  projectId: s.projectId!,
                  taskId: s.taskId!,
                  minutes: Math.max(1, Math.round((Date.parse(s.endsAt) - Date.parse(s.startsAt)) / 60_000)),
                  note: s.note,
                  startsAt: s.startsAt,
                  endsAt: s.endsAt,
                  segmentIds: s.segmentIds,
                  suggestionId: s.suggestionId,
                  rememberHost: s.host,
                })),
              )
              .then(async (r) => {
                setActivityLogBusy(false);
                if (!r.ok) {
                  toast.show({ message: r.error, tone: "error" });
                  return;
                }
                const failed = r.results.filter((x) => !x.ok);
                if (failed.length) toast.show({ message: `${failed.length} Einträge fehlgeschlagen.`, tone: "error" });
                else toast.show({ message: `${ready.length} Aktivitäten erfasst.` });
                const listed = await listEntries(slug, personId, loadFrom, loadTo);
                if (listed.ok) setEntries(listed.entries);
              });
          }}
          onLog={(s) => {
            if (!s.projectId || !s.taskId) {
              setActivityPanel({ s, el: document.body, rect: document.body.getBoundingClientRect() });
              return;
            }
            void activity
              .log([
                {
                  key: s.key,
                  projectId: s.projectId,
                  taskId: s.taskId,
                  minutes: Math.max(1, Math.round((Date.parse(s.endsAt) - Date.parse(s.startsAt)) / 60_000)),
                  note: s.note,
                  startsAt: s.startsAt,
                  endsAt: s.endsAt,
                  segmentIds: s.segmentIds,
                  suggestionId: s.suggestionId,
                  rememberHost: s.host,
                },
              ])
              .then(async (r) => {
                if (!r.ok) {
                  toast.show({ message: r.error, tone: "error" });
                  return;
                }
                const failed = r.results.find((x) => !x.ok);
                if (failed && !failed.ok) toast.show({ message: failed.error, tone: "error" });
                else {
                  toast.show({ message: "Aktivität erfasst." });
                  const listed = await listEntries(slug, personId, loadFrom, loadTo);
                  if (listed.ok) setEntries(listed.entries);
                }
              });
          }}
          onDismiss={(s) => {
            void activity.dismiss(s).then((r) => {
              if (!r.ok) toast.show({ message: r.error, tone: "error" });
            });
          }}
          onOpen={(s, el) => setActivityPanel({ s, el, rect: el.getBoundingClientRect() })}
        />
      ) : null}

      <div className={styles.stage} data-surface={stageKind}>
        {/* Remount on raster ↔ month so the enter animation runs; day/work/week keep one WeekCalendar. */}
        <div key={stageKind} className={styles.surface}>
          {view === "month" ? (
            <div ref={monthClip} className={styles.monthFrame}>
              <div ref={monthTrack} className={styles.pagerTrack}>
                {([-1, 0, 1] as const).map((shift) => {
                  const at = addMonthsTo(date, shift);
                  return (
                    <div key={shift} className={styles.pagerPage} inert={shift === 0 ? undefined : true} aria-hidden={shift === 0 ? undefined : true}>
                      <MonthCalendar
                        bare
                        days={shift === 0 ? range : monthGrid(at, weekStartsOn)}
                        month={at.slice(0, 7)}
                        today={today}
                        selected={date}
                        entries={entries}
                        labels={picker.labels}
                        capacityOf={(d) => (holidays[d] ? 0 : capacityOn(d, weekly))}
                        holidays={holidays}
                        timeOffProjects={timeOffProjects}
                        suggestionCounts={calStatus === "connected" && ownScreen ? suggestionCounts : null}
                        onSelect={(d) => go({ date: d }, "replace")}
                        onOpen={(d) => go({ date: d, view: "day" })}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className={styles.fill} data-view={view}>
              <WeekCalendar
                days={gridDays}
                today={today}
                nowMinutes={nowMinutes}
                selected={date}
                entries={entries}
                labels={picker.labels}
                capacities={gridCaps}
                totals={totals}
                capacityOf={(d) => (holidays[d] ? 0 : capacityOn(d, weekly))}
                onTurn={step}
                onSelectDay={(d) => go({ date: d }, "replace")}
                onCreate={(d, s, e) => openNew(d, s, e)}
                onOpen={openEdit}
                onChange={onCalendarChange}
                suggestions={cal.suggestions}
                suggestionActions={ownScreen ? suggestionActions : undefined}
                changed={changedIds}
              />
            </div>
          )}
        </div>
      </div>

      <EntryDialog
        billed={invoicesOn ? { slug } : null}
        state={dialog}
        projects={picker.projects}
        projectLabel={(id) => picker.labels.projects[id] ?? null}
        notesRequired={notesRequired}
        onClose={() => setDialog(null)}
        onSave={onDialogSave}
        onDuplicate={onDuplicate}
        onDelete={(entry) => {
          setDialog(null);
          void remove(entry);
        }}
        onProjectCreated={async () => {
          await refreshPicker();
        }}
        calendarChange={dialog?.entry ? (cal.changes.get(dialog.entry.id) ?? null) : null}
        timezone={timezone}
        onCalendarChange={async (entry, mode) => {
          const r = await applyCalendarChange(slug, entry.id, mode);
          if (!r.ok) {
            toast.show({ message: r.error, tone: "error" });
            return;
          }
          setEntries((list) => list.map((e) => (e.id === entry.id ? r.entry : e)));
          setDialog(null);
          toast.show({ message: mode === "update" ? "Eintrag an die Terminzeit angepasst." : "Eintrag unverändert belassen." });
        }}
      />

      {props.expenses ? (
        <ExpenseDialog
          slug={slug}
          state={expenseDialog}
          onClose={() => setExpenseDialog(null)}
          projects={picker.projects}
          categories={props.expenses.categories}
          canSetBillableAll={props.expenses.canSetBillableAll}
          onProjectCreated={refreshPicker}
        />
      ) : null}

      {panel ? (
        <SuggestionPanel
          key={panel.s.key}
          suggestion={panel.s}
          anchor={panel.rect}
          returnFocus={panel.el}
          projects={picker.projects}
          clientDomains={cal.data?.clientDomains ?? {}}
          recentProjectIds={recentProjectIds}
          notesRequired={notesRequired}
          onClose={() => setPanel(null)}
          onLog={(values) => {
            setPanel(null);
            void logOne(panel.s, values);
          }}
          onNotWork={() => {
            setPanel(null);
            void dismissOne(panel.s);
          }}
          onNeverSuggest={() => {
            setPanel(null);
            void hideName(panel.s);
          }}
        />
      ) : null}

      {activityPanel ? (
        <ActivityPanel
          key={activityPanel.s.key}
          suggestion={activityPanel.s}
          anchor={activityPanel.rect}
          returnFocus={activityPanel.el}
          projects={picker.projects}
          notesRequired={notesRequired}
          onClose={() => setActivityPanel(null)}
          onLog={(values: ActivityLogValues) => {
            const s = activityPanel.s;
            setActivityPanel(null);
            void activity
              .log([
                {
                  key: s.key,
                  projectId: values.projectId,
                  taskId: values.taskId,
                  minutes: values.minutes,
                  note: values.note,
                  startsAt: s.startsAt,
                  endsAt: s.endsAt,
                  segmentIds: s.segmentIds,
                  suggestionId: s.suggestionId,
                  rememberHost: values.remember ? s.host : null,
                },
              ])
              .then(async (r) => {
                if (!r.ok) {
                  toast.show({ message: r.error, tone: "error" });
                  return;
                }
                toast.show({ message: "Aktivität erfasst." });
                const listed = await listEntries(slug, personId, loadFrom, loadTo);
                if (listed.ok) setEntries(listed.entries);
              });
          }}
          onDismiss={() => {
            const s = activityPanel.s;
            setActivityPanel(null);
            void activity.dismiss(s);
          }}
          onHideHost={() => {
            const s = activityPanel.s;
            setActivityPanel(null);
            void activity.dismiss(s, true).then((r) => {
              if (r.ok) toast.show({ message: `Domain ${s.host} wird nicht mehr vorgeschlagen.` });
            });
          }}
        />
      ) : null}

      <LogAllDialog
        open={logAll}
        title={view === "day" ? `Kalendertermine am ${dayTitle(date)} erfassen` : "Kalendertermine dieser Woche erfassen"}
        suggestions={visibleSuggestions}
        labels={picker.labels}
        projects={picker.projects}
        clientDomains={cal.data?.clientDomains ?? {}}
        recentProjectIds={recentProjectIds}
        notesRequired={notesRequired}
        errors={logAllErrors}
        busy={logAllBusy}
        onClose={() => setLogAll(false)}
        onSubmit={(items) => void submitLogAll(items)}
      />
    </section>
  );
}

/** The period name. The month stays a word while the bar has room, and becomes a number when it does not. */
function PeriodTitle({ full, compact }: { full: string; compact: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  const [text, setText] = useState(full);

  useLayoutEffect(() => {
    const title = ref.current;
    const period = title?.parentElement;
    const bar = period?.parentElement;
    if (!title || !period || !bar) return;

    const widthOf = (value: string) => {
      const probe = document.createElement("span");
      const cs = getComputedStyle(title);
      probe.style.position = "absolute";
      probe.style.visibility = "hidden";
      probe.style.whiteSpace = "nowrap";
      probe.style.font = cs.font;
      probe.style.letterSpacing = cs.letterSpacing;
      probe.textContent = value;
      bar.appendChild(probe);
      const width = probe.offsetWidth;
      probe.remove();
      return width;
    };

    const pick = () => {
      const barGap = parseFloat(getComputedStyle(bar).columnGap || "0") || 0;
      const periodGap = parseFloat(getComputedStyle(period).columnGap || "0") || 0;
      let fixed = barGap * Math.max(0, bar.children.length - 1) + periodGap * Math.max(0, period.children.length - 1);
      for (const child of bar.children) fixed += (child as HTMLElement).offsetWidth;
      fixed -= title.offsetWidth;
      const room = bar.clientWidth - fixed;
      setText(widthOf(full) <= room ? full : compact);
    };

    pick();
    const obs = new ResizeObserver(pick);
    obs.observe(bar);
    return () => obs.disconnect();
  }, [full, compact]);

  return (
    <h1 ref={ref} className={styles.title}>
      {text}
    </h1>
  );
}


