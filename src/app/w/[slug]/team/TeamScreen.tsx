"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { matchWords } from "@/domain/search";
import type { Role } from "@/lib/session";
import type { TeamListRow } from "@/server/lists";
import { formatHours, formatMoney, parseMoney } from "@/domain/money";
import { archiveMember, inviteMember, resendInvitation, updateMember } from "@/server/members";
import { invitationNote, type InvitationOutcome } from "@/server/invitations/send";
import { RemovePersonDialog } from "../_deletion/RemovePerson";
import { addMemberRate } from "@/server/rates";
import { Avatar } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { IconCopy, IconEdit, IconInvite, IconLink, IconNext, IconPrevious, IconRates, IconResendInvite, IconTime } from "@/ui/icons";
import { useToast } from "@/ui/Toast";
import { IconButton } from "@/ui/IconButton";
import Link from "next/link";
import { addDays } from "@/domain/zoned";
import type { MissingTimeRow } from "@/server/reports/capacity";
import { Dialog } from "@/ui/Dialog";
import { EmptyState } from "@/ui/EmptyState";
import { HelpButton, HelpTextLink } from "@/app/help/HelpLink";
import { Field, Input } from "@/ui/Field";
import { Select } from "@/ui/Select";
import { Switch } from "@/ui/Switch";
import { Tabs } from "@/ui/Tabs";
import { Tooltip } from "@/ui/Tooltip";
import tableStyles from "@/ui/Table.module.css";
import { HeadCell, SizedTable } from "@/ui/columns/SizedTable";
import { useColumnSizing, type ColumnSpec } from "@/ui/columns/useColumnSizing";
import { countText, onRowsKeyDown, RowMenu, SearchField, SortHead, useStickyHead, useUrlState, type MenuItem, type SortDir } from "../_lists/parts";
import styles from "../_lists/lists.module.css";
import manageStyles from "../_manage/manage.module.css";
import { FormError, ROLE_LABELS, formatDate, useRun } from "../_manage/shared";
import { TeamsTab, type TeamView } from "./TeamsTab";
import { GroupTags } from "@/ui/GroupTag";

export type TeamRow = TeamListRow;

/** This week's logged time per person, from listMissingTime. */
export type WeekTimeData =
  | { ok: true; weekStart: string; weekEnd: string; today: string; people: MissingTimeRow[] }
  | { ok: false; error: string; weekStart: string };

const shortDate = (d: string, opts: Intl.DateTimeFormatOptions) => new Date(`${d}T00:00:00Z`).toLocaleDateString("de-DE", { timeZone: "UTC", ...opts });

export type TeamRate = { id: string; memberId: string; kind: "billable" | "cost"; cents: number; effectiveFrom: string };

/** The newest invitation email to a person: when, and whether it reached the provider. */
export type TeamInvitation = { at: string; sent: boolean };

const sentDate = (iso: string) => new Date(iso).toLocaleDateString("de-DE", { month: "short", day: "numeric" });

/** Copies text, with a toast either way. */
function useCopy() {
  const toast = useToast();
  return async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.show({ message: done });
    } catch {
      toast.show({ message: "Kopieren wurde abgelehnt. Markiere den Link und kopiere ihn manuell.", tone: "error" });
    }
  };
}

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function currentRate(rates: TeamRate[], memberId: string, kind: "billable" | "cost"): TeamRate | null {
  const now = today();
  // rates arrive newest first
  return rates.find((r) => r.memberId === memberId && r.kind === kind && r.effectiveFrom <= now) ?? null;
}

function roleOptions(callerRole: Role) {
  const roles: Role[] = callerRole === "owner" ? ["owner", "admin", "manager", "member"] : ["admin", "manager", "member"];
  return roles.map((r) => ({ value: r, label: ROLE_LABELS[r] }));
}

const ROLE_ORDER: Record<string, number> = { owner: 0, admin: 1, manager: 2, member: 3 };
const byText = (a: string, b: string) => a.localeCompare(b, "de", { sensitivity: "base" });

export function TeamScreen({
  slug,
  teams,
  rows,
  rates,
  role,
  seesRates,
  seesCost,
  week,
  currentWeek,
  workspaceName = "",
  invitations = {},
  emailOn = false,
  invitationLink = null,
}: {
  /** The newest invitation email per member id. */
  invitations?: Record<string, TeamInvitation>;
  /** The installation can send email. */
  emailOn?: boolean;
  /** The sign-in link for invited people; owner and admin only. */
  invitationLink?: string | null;
  /** For the Remove person dialog. */
  workspaceName?: string;
  slug: string;
  teams: TeamView[];
  rows: TeamRow[];
  rates: TeamRate[];
  role: Role;
  seesRates: boolean;
  /** Owner only: cost rates come from salaries. */
  seesCost: boolean;
  week: WeekTimeData;
  currentWeek: string;
}) {
  const router = useRouter();
  const pageRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  useStickyHead(pageRef, headRef);
  const [view, setView] = useUrlState({ q: "", status: "active", sort: "name", dir: "asc", tab: "people", team: "", in: "" });
  const [inviting, setInviting] = useState<number | null>(null);
  const [editing, setEditing] = useState<{ row: TeamRow; key: number } | null>(null);
  const [removing, setRemoving] = useState<TeamRow | null>(null);
  const [rating, setRating] = useState<{ row: TeamRow; key: number } | null>(null);
  const canManage = role === "owner" || role === "admin";
  const copy = useCopy();
  const toast = useToast();
  const resend = useRun();

  // "Invite person" in the command menu opens here with ?invite=1.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("invite") !== "1") return;
    params.delete("invite");
    const rest = params.toString();
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${rest ? `?${rest}` : ""}`);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- opens the dialog the URL asked for, once
    if (canManage) setInviting(Date.now());
  }, [canManage]);

  const logged = new Map(week.ok ? week.people.map((p) => [p.memberId, p]) : []);
  const isCurrentWeek = week.weekStart === currentWeek;
  const weekLabel = isCurrentWeek ? "Diese Woche" : `Woche ab ${shortDate(week.weekStart, { month: "short", day: "numeric" })}`;
  const goWeek = (start: string) => {
    const url = new URL(window.location.href);
    if (start === currentWeek) url.searchParams.delete("week");
    else url.searchParams.set("week", start);
    router.push(`${url.pathname}${url.search}`, { scroll: false });
  };
  const missingPeople = week.ok ? week.people.filter((p) => p.missingDays.length > 0).length : 0;

  const teamsOf = new Map<string, TeamView[]>();
  for (const t of teams) {
    if (t.archived) continue;
    for (const id of t.memberIds) teamsOf.set(id, [...(teamsOf.get(id) ?? []), t]);
  }
  const inTeam = teams.find((t) => t.id === view.in) ?? null;
  const matches = rows.filter(
    (r) => matchWords(view.q, r.name, r.email) && (!inTeam || inTeam.memberIds.includes(r.id)),
  );
  const active = matches.filter((r) => !r.archived);
  const archived = matches.filter((r) => r.archived);
  const canEditRow = (r: TeamRow) => canManage && (r.role !== "owner" || role === "owner");

  const rateOf = (r: TeamRow, kind: "billable" | "cost") => currentRate(rates, r.id, kind)?.cents ?? null;
  const value = (r: TeamRow): number | string | null => {
    switch (view.sort) {
      case "role":
        return ROLE_ORDER[r.role];
      case "week":
        return logged.get(r.id)?.loggedMinutes ?? 0;
      case "email":
        return r.email;
      case "teams":
        return (teamsOf.get(r.id) ?? []).map((t) => t.name).join(", ") || null;
      case "billable":
        return rateOf(r, "billable");
      case "cost":
        return rateOf(r, "cost");
      default:
        return r.name;
    }
  };
  const dir = view.dir === "desc" ? -1 : 1;
  const shown = [...(view.status === "archived" ? archived : active)].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    if ((va === null) !== (vb === null)) return va === null ? 1 : -1;
    if (va !== null && vb !== null && va !== vb) return (typeof va === "number" ? va - (vb as number) : byText(String(va), String(vb))) * dir;
    return byText(a.name, b.name);
  });

  const specs: ColumnSpec[] = [
    { key: "name", min: 220, sticky: true },
    { key: "role", width: 96, hide: "phone" },
    { key: "week", width: 248, min: 176 },
    ...(teams.length ? [{ key: "teams", width: 200, hide: "tablet" as const }] : []),
    { key: "email", width: 232, hide: "wide" },
    ...(seesRates ? [{ key: "billable", width: 112, hide: "narrow" as const }] : []),
    ...(seesRates && seesCost ? [{ key: "cost", width: 104, hide: "narrow" as const }] : []),
    { key: "menu", width: 52, resizable: false },
  ];
  const sizing = useColumnSizing(`team.list${teams.length ? ".teams" : ""}${seesCost ? ".cost" : seesRates ? ".rates" : ""}`, specs);
  const sort = (col: string, d: SortDir) => setView({ sort: col, dir: d });
  const openPerson = (r: TeamRow) => router.push(`/w/${slug}/time?person=${r.id}${isCurrentWeek ? "" : `&week=${week.weekStart}`}`);

  // Hours logged in the week against capacity, and the weekdays so far with no entries, each a
  // link to that day on the Time screen.
  const weekCell = (r: TeamRow) => {
    const p = logged.get(r.id);
    if (!p) return null;
    if (!p.tracksTime) {
      return (
        <Tooltip label="Erfasst keine Zeit: nicht in Kapazität und Auslastung">
          <span className={`${styles.week} ${styles.muted}`}>{p.loggedMinutes > 0 ? formatHours(p.loggedMinutes) : "Erfasst keine Zeit"}</span>
        </Tooltip>
      );
    }
    const cap = p.weeklyCapacityMinutes;
    const over = cap > 0 && p.loggedMinutes > cap;
    return (
      <span className={styles.week}>
        {p.missingDays.length ? (
          <span className={styles.missingDays} onClick={(e) => e.stopPropagation()}>
            {p.missingDays.map((d) => (
              <Tooltip key={d} label={`Keine Zeit am ${shortDate(d, { weekday: "long", month: "short", day: "numeric" })}`}>
                <Link className={styles.missingDay} href={`/w/${slug}/time?week=${d}&view=day&person=${p.memberId}`} aria-label={`${r.name} hat am ${shortDate(d, { weekday: "long", month: "long", day: "numeric" })} keine Zeit`}>
                  {shortDate(d, { weekday: "short" })}
                </Link>
              </Tooltip>
            ))}
          </span>
        ) : null}
        <span className={`${styles.monthFigure} ${over ? styles.monthOver : ""}`}>
          {formatHours(p.loggedMinutes)}
          {cap > 0 ? <span className={styles.monthOf}> / {formatHours(cap)}</span> : null}
        </span>
        {cap > 0 ? (
          <span className={styles.bar} data-over={over ? "" : undefined} role="img" aria-label={`${Math.round((p.loggedMinutes / cap) * 100)} % der Wochenkapazität`}>
            <span className={styles.barFill} style={{ width: `${Math.min(1, p.loggedMinutes / cap) * 100}%` }} />
          </span>
        ) : null}
      </span>
    );
  };

  return (
    <div className={styles.page} ref={pageRef}>
      <div className={styles.stickyHead} ref={headRef}>
        <div className={styles.headRow}>
          <h1 className={styles.title}>Team</h1>
          <div className={styles.headActions}>
            {view.tab === "people" ? (
              <span className={styles.weekStepper}>
                <IconButton size="sm" variant="secondary" label="Vorherige Woche" icon={<IconPrevious size={16} />} onClick={() => goWeek(addDays(week.weekStart, -7))} />
                <span className={styles.weekStepperLabel}>{weekLabel}</span>
                <IconButton size="sm" variant="secondary" label="Nächste Woche" icon={<IconNext size={16} />} onClick={() => goWeek(addDays(week.weekStart, 7))} />
              </span>
            ) : null}
            {canManage ? (
              <Button variant="primary" icon={<IconInvite />} onClick={() => setInviting(Date.now())}>
                Person einladen
              </Button>
            ) : null}
            <HelpButton topic="team" />
          </div>
        </div>
        <Tabs
          aria-label="Team-Bereiche"
          value={view.tab}
          onChange={(tab) => setView({ tab })}
          items={[
            { value: "people", label: "Personen", count: rows.filter((r) => !r.archived).length },
            { value: "teams", label: "Teams", count: teams.filter((t) => !t.archived).length },
          ]}
        />
        {view.tab === "people" ? (
        <div className={styles.toolbar} role="search" aria-label="Personen finden">
          <SearchField value={view.q} onChange={(q) => setView({ q })} label="Personen nach Name oder E-Mail suchen" placeholder="Personen suchen" />
          <Tabs
            aria-label="Personenstatus"
            size="sm"
            value={view.status}
            onChange={(status) => setView({ status })}
            items={[
              { value: "active", label: "Aktiv", count: active.length },
              { value: "archived", label: "Archiviert", count: archived.length },
            ]}
          />
          {teams.length ? (
            <Select
              size="sm"
              className={styles.filter}
              aria-label="Team"
              value={view.in}
              onChange={(e) => setView({ in: e.target.value })}
              options={[{ value: "", label: "Alle Teams" }, ...teams.filter((t) => !t.archived || t.id === view.in).map((t) => ({ value: t.id, label: t.name }))]}
            />
          ) : null}
          <div className={styles.toolbarEnd}>
            <span className={styles.count} aria-live="polite">
              {countText(shown.length, "Person", "Personen")}
              {week.ok && missingPeople > 0 ? `, ${missingPeople} ohne Zeit an Wochentagen` : ""}
            </span>
          </div>
        </div>
        ) : null}
      </div>

      {view.tab === "teams" ? (
        <TeamsTab slug={slug} teams={teams} people={rows} canManage={canManage} selected={view.team} onSelect={(team) => setView({ team })} />
      ) : shown.length ? (
        <SizedTable sizing={sizing} cardClassName={tableStyles.scroller} className={`${tableStyles.table} ${tableStyles.clickable} ${styles.table}`} caption="Personen">
          <thead>
            <tr>
              <SortHead sizing={sizing} col="name" label="Name" sort={view.sort} dir={view.dir as SortDir} onSort={sort} />
              <SortHead sizing={sizing} col="role" label="Rolle" sort={view.sort} dir={view.dir as SortDir} onSort={sort} />
              <SortHead
                sizing={sizing}
                col="week"
                label={weekLabel}
                title="In der Woche gebuchte Stunden, inklusive Abwesenheit, gegen die Wochenkapazität, und Wochentage bis heute ohne Zeit."
                numeric
                firstDir="desc"
                sort={view.sort}
                dir={view.dir as SortDir}
                onSort={sort}
              />
              {teams.length ? <SortHead sizing={sizing} col="teams" label="Teams" sort={view.sort} dir={view.dir as SortDir} onSort={sort} /> : null}
              <SortHead sizing={sizing} col="email" label="Email" sort={view.sort} dir={view.dir as SortDir} onSort={sort} />
              {seesRates ? <SortHead sizing={sizing} col="billable" label="Abrechenbarer Satz" numeric firstDir="desc" sort={view.sort} dir={view.dir as SortDir} onSort={sort} /> : null}
              {seesRates && seesCost ? <SortHead sizing={sizing} col="cost" label="Kostensatz" numeric firstDir="desc" sort={view.sort} dir={view.dir as SortDir} onSort={sort} /> : null}
              <HeadCell sizing={sizing} col="menu" label="Aktionen">
                <span className="visually-hidden">Aktionen</span>
              </HeadCell>
            </tr>
          </thead>
          <tbody onKeyDown={onRowsKeyDown}>
            {shown.map((r, i) => {
              const billable = rateOf(r, "billable");
              const cost = rateOf(r, "cost");
              const items: MenuItem[] = [{ kind: "link", label: "Einträge anzeigen", href: `/w/${slug}/time?person=${r.id}`, icon: <IconTime size={16} /> }];
              if (canEditRow(r)) {
                items.push(
                  { kind: "button", label: "Bearbeiten", icon: <IconEdit size={16} />, onSelect: () => setEditing({ row: r, key: Date.now() }) },
                  { kind: "button", label: "Sätze", icon: <IconRates size={16} />, onSelect: () => setRating({ row: r, key: Date.now() }) },
                );
              }
              const invite = r.invited && !r.archived ? invitations[r.id] ?? null : null;
              const sendAgain = () =>
                resend.run(() => resendInvitation(slug, r.id), {
                  onOk: () => toast.show({ message: `Einladung an ${r.email} gesendet.` }),
                });
              const copyLink = () => invitationLink && void copy(invitationLink, `Einladungslink kopiert. Sende ihn an ${r.email}.`);
              if (canManage && r.invited && !r.archived) {
                if (emailOn) items.push({ kind: "button", label: invite ? "Einladung erneut senden" : "Einladung senden", icon: <IconResendInvite size={16} />, onSelect: sendAgain });
                if (invitationLink) items.push({ kind: "button", label: "Einladungslink kopieren", icon: <IconLink size={16} />, onSelect: copyLink });
              }
              return (
                <tr
                  key={r.id}
                  className={styles.row}
                  data-list-row=""
                  data-muted={r.archived ? "" : undefined}
                  tabIndex={i === 0 ? 0 : -1}
                  onClick={() => openPerson(r)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && e.target === e.currentTarget) openPerson(r);
                  }}
                >
                  <td {...sizing.cell("name")}>
                    <span className={styles.nameCell}>
                      <span className={styles.rowLogo}>
                        <Avatar name={r.name} src={r.avatarUrl} size={20} />
                      </span>
                      <Tooltip label={r.name} ifTruncated>
                        <span className={styles.primary} data-truncate="">
                          {r.name}
                        </span>
                      </Tooltip>
                      {r.isMe ? <span className={styles.flag}>du</span> : null}
                      {r.invited ? (
                        <span className={styles.flag}>
                          {invite ? (
                            <>
                              <span className={styles.flagLong}>{invite.sent ? `Einladung gesendet ${sentDate(invite.at)}` : "Einladung nicht gesendet"}</span>
                              <span className={styles.flagShort}>{invite.sent ? "Eingeladen" : "Nicht gesendet"}</span>
                            </>
                          ) : (
                            "Eingeladen"
                          )}
                        </span>
                      ) : null}
                      {canManage && r.invited && !r.archived ? (
                        <span className={styles.inviteActions} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                          {emailOn ? (
                            <IconButton
                              size="sm"
                              label={invite ? "Erneut senden" : "Einladung senden"}
                              icon={<IconResendInvite size={16} />}
                              loading={resend.pending}
                              onClick={sendAgain}
                            />
                          ) : null}
                          {invitationLink ? <IconButton size="sm" label="Einladungslink kopieren" icon={<IconLink size={16} />} onClick={copyLink} /> : null}
                        </span>
                      ) : null}
                    </span>
                  </td>
                  <td {...sizing.cell("role")}>
                    <span className={styles.muted}>{ROLE_LABELS[r.role]}</span>
                  </td>
                  <td {...sizing.cell("week", tableStyles.numeric)}>
                    {weekCell(r)}
                  </td>
                  {teams.length ? (
                    <td {...sizing.cell("teams")}>
                      <GroupTags groups={teamsOf.get(r.id) ?? []} max={2} />
                    </td>
                  ) : null}
                  <td {...sizing.cell("email")}>
                    <span className={styles.muted}>{r.email}</span>
                  </td>
                  {seesRates ? <td {...sizing.cell("billable", tableStyles.numeric)}>{billable !== null ? formatMoney(billable) : null}</td> : null}
                  {seesRates && seesCost ? <td {...sizing.cell("cost", tableStyles.numeric)}>{cost !== null ? formatMoney(cost) : null}</td> : null}
                  <td {...sizing.cell("menu")}>
                    <RowMenu label={`Aktionen für ${r.name}`} items={items} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </SizedTable>
      ) : view.q ? (
        <EmptyState title="Keine passenden Personen" description={"Kein Name oder keine E-Mail passt zu „" + view.q + "“."} />
      ) : inTeam ? (
        <EmptyState title={`Keine Personen in ${inTeam.name}`} description="Füg auf dem Tab Teams Personen zum Team hinzu." />
      ) : view.status === "active" ? (
        <EmptyState
          title="Keine Personen"
          description="Lade Personen per E-Mail ein. Jede Person tritt bei, wenn sie sich mit Google unter dieser Adresse anmeldet."
          footnote={<HelpTextLink topic="team" />}
        />
      ) : (
        <EmptyState title="Keine archivierten Personen" description="Personen, die du archivierst, erscheinen hier und können wiederhergestellt werden." />
      )}

      {view.tab === "people" && !week.ok ? (
        <p className={styles.weekError} role="alert">
          {week.error}
        </p>
      ) : null}

      {inviting !== null ? <InviteDialog key={inviting} slug={slug} role={role} onClose={() => setInviting(null)} /> : null}
      {editing ? (
        <EditDialog
          key={editing.key}
          slug={slug}
          role={role}
          row={editing.row}
          onClose={() => setEditing(null)}
          onRemove={() => {
            setRemoving(editing.row);
            setEditing(null);
          }}
        />
      ) : null}
      {removing ? (
        <RemovePersonDialog slug={slug} workspaceName={workspaceName} memberId={removing.id} callerRole={role} onClose={() => setRemoving(null)} />
      ) : null}
      {rating ? (
        <RatesDialog
          key={rating.key}
          slug={slug}
          row={rating.row}
          rates={rates.filter((r) => r.memberId === rating.row.id)}
          seesCost={seesCost}
          onClose={() => setRating(null)}
        />
      ) : null}
    </div>
  );
}

function InviteDialog({ slug, role, onClose }: { slug: string; role: Role; onClose: () => void }) {
  const { run, pending } = useRun();
  const toast = useToast();
  const copy = useCopy();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [newRole, setNewRole] = useState<Role>("member");
  const [error, setError] = useState<string | null>(null);
  // After the invite, when no email went out: the link to send by hand.
  const [handOff, setHandOff] = useState<{ who: string; address: string; invitation: InvitationOutcome } | null>(null);

  if (handOff) {
    const inv = handOff.invitation;
    return (
      <Dialog
        open
        onClose={onClose}
        title={inv.link ? "Sende diesen Link" : "Einladungs-E-Mail nicht gesendet"}
        description={`${handOff.who} ist eingeladen. ${invitationNote(inv)} Die Anmeldung erfolgt mit Google unter ${handOff.address}.`}
        footer={
          <Button variant="primary" onClick={onClose}>
            Fertig
          </Button>
        }
      >
        {inv.link ? (
          <div className={manageStyles.form}>
            <Field label="Einladungslink">
              <span className={styles.linkRow}>
                <Input value={inv.link} readOnly onFocus={(e) => e.currentTarget.select()} data-autofocus />
                <Button variant="secondary" icon={<IconCopy size={16} />} onClick={() => inv.link && void copy(inv.link, "Einladungslink kopiert.")}>
                  Kopieren
                </Button>
              </span>
            </Field>
          </div>
        ) : null}
      </Dialog>
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Person einladen"
      description="Die Person tritt diesem Workspace bei, wenn sie sich mit Google unter dieser E-Mail-Adresse anmeldet."
      footer={
        <>
          <Button variant="quiet" onClick={onClose}>
            Abbrechen
          </Button>
          <Button variant="primary" type="submit" form="invite-form" loading={pending}>
            Person einladen
          </Button>
        </>
      }
    >
      <form
        id="invite-form"
        className={manageStyles.form}
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          const who = name.trim() || email.trim();
          const address = email.trim().toLowerCase();
          run(() => inviteMember(slug, email, name, newRole), {
            onOk: (r) => {
              if (r.invitation.status === "sent") {
                toast.show({ message: `${who} eingeladen. Einladung gesendet an ${address}.` });
                onClose();
              } else {
                setHandOff({ who, address, invitation: r.invitation });
              }
            },
            onError: setError,
          });
        }}
      >
        <Field label="E-Mail">
          <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} data-autofocus autoComplete="off" />
        </Field>
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
        </Field>
        <Field label="Rolle">
          <Select value={newRole} onChange={(e) => setNewRole(e.target.value as Role)} options={roleOptions(role)} />
        </Field>
        <FormError error={error} />
      </form>
    </Dialog>
  );
}

function EditDialog({ slug, role, row, onClose, onRemove }: { slug: string; role: Role; row: TeamRow; onClose: () => void; onRemove: () => void }) {
  // Owners and admins remove people; an admin cannot remove an owner. A person leaves from the account menu.
  const canRemove = !row.isMe && (role === "owner" || (role === "admin" && row.role !== "owner"));
  const { run, pending } = useRun();
  const [name, setName] = useState(row.name);
  const [newRole, setNewRole] = useState<Role>(row.role);
  const [hours, setHours] = useState(formatHours(row.weeklyMinutes).replace(/,/g, ""));
  const [tracks, setTracks] = useState(row.tracksTime);
  const [error, setError] = useState<string | null>(null);

  return (
    <Dialog
      open
      onClose={onClose}
      title={`${row.name} bearbeiten`}
      description={row.email}
      footer={
        <div className={manageStyles.footerSplit}>
          <div className={manageStyles.footerEnd}>
          {row.isMe ? null : (
            <Button
              variant="quiet"
              disabled={pending}
              onClick={() => {
                setError(null);
                run(() => archiveMember(slug, row.id, !row.archived), {
                  success: row.archived ? `${row.name} wiederhergestellt.` : `${row.name} archiviert.`,
                  onOk: onClose,
                  onError: setError,
                });
              }}
            >
              {row.archived ? "Person wiederherstellen" : "Person archivieren"}
            </Button>
          )}
          {canRemove ? (
            <Button variant="dangerQuiet" disabled={pending} onClick={onRemove}>
              Person entfernen
            </Button>
          ) : null}
          </div>
          <div className={manageStyles.footerEnd}>
            <Button variant="quiet" onClick={onClose}>
              Abbrechen
            </Button>
            <Button variant="primary" type="submit" form="member-form" loading={pending}>
              Speichern
            </Button>
          </div>
        </div>
      }
    >
      <form
        id="member-form"
        className={manageStyles.form}
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          run(() => updateMember(slug, row.id, { name, role: newRole, weeklyHours: hours, tracksTime: tracks }), {
            success: "Person gespeichert.",
            onOk: onClose,
            onError: setError,
          });
        }}
      >
        <Field label="Name">
          <Input value={name} onChange={(e) => setName(e.target.value)} data-autofocus autoComplete="off" />
        </Field>
        <div className={manageStyles.formRow}>
          <Field label="Rolle">
            <Select value={newRole} onChange={(e) => setNewRole(e.target.value as Role)} options={roleOptions(role)} />
          </Field>
          <Field label="Stunden pro Woche">
            <Input value={hours} onChange={(e) => setHours(e.target.value)} inputMode="decimal" />
          </Field>
        </div>
        <div className={manageStyles.stack}>
          <Switch checked={tracks} onChange={setTracks} label="Zeit erfassen" text="Zeit erfassen" />
          <p className={manageStyles.note}>
            Aus für Personen ohne Zeiterfassung, zum Beispiel einen Inhaber. Diese Personen zählen nicht in Kapazität, Auslastung und Wochentage ohne Zeit. Gebuchte Zeit zählt dennoch.
          </p>
        </div>
        <FormError error={error} />
      </form>
    </Dialog>
  );
}

function RatesDialog({ slug, row, rates, seesCost, onClose }: { slug: string; row: TeamRow; rates: TeamRate[]; seesCost: boolean; onClose: () => void }) {
  const { run, pending } = useRun();
  const [kind, setKind] = useState<"billable" | "cost">("billable");
  const [amount, setAmount] = useState("");
  const [from, setFrom] = useState(today());
  const [error, setError] = useState<string | null>(null);
  const now = today();

  const history = (k: "billable" | "cost") => {
    const list = rates.filter((r) => r.kind === k);
    const current = list.find((r) => r.effectiveFrom <= now);
    return (
      <div className={manageStyles.stack}>
        <h3 className={manageStyles.sectionTitle}>{k === "billable" ? "Abrechenbarer Satz" : "Kostensatz"}</h3>
        {list.length ? (
          <ul className={manageStyles.list}>
            {list.map((r) => (
              <li key={r.id} className={manageStyles.listRow}>
                <span className={manageStyles.listMain}>
                  <span className={manageStyles.numeric}>{formatMoney(r.cents)}</span>
                  {current?.id === r.id ? <span className={manageStyles.tag}>Aktuell</span> : null}
                  {r.effectiveFrom > now ? <span className={manageStyles.tag}>Geplant</span> : null}
                </span>
                <span className={manageStyles.status}>Ab {formatDate(r.effectiveFrom)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className={manageStyles.note}>Kein {k === "billable" ? "abrechenbarer Satz" : "Kostensatz"}.</p>
        )}
      </div>
    );
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Sätze für ${row.name}`}
      description="Ein neuer Satz gilt für Einträge ab seinem Datum, außer in geschlossenen Monaten."
      footer={
        <>
          <Button variant="quiet" onClick={onClose}>
            Schließen
          </Button>
          <Button variant="primary" type="submit" form="rate-form" loading={pending}>
            Satz hinzufügen
          </Button>
        </>
      }
    >
      <div className={manageStyles.form}>
        {history("billable")}
        {seesCost ? history("cost") : null}
        <form
          id="rate-form"
          className={manageStyles.form}
          onSubmit={(e) => {
            e.preventDefault();
            setError(null);
            const parsed = parseMoney(amount);
            if (!parsed.ok) {
              setError(parsed.error);
              return;
            }
            run(() => addMemberRate(slug, row.id, kind, parsed.value, from), {
              success: `${kind === "billable" ? "Abrechenbarer Satz" : "Kostensatz"} hinzugefügt.`,
              onOk: () => setAmount(""),
              onError: setError,
            });
          }}
        >
          <h3 className={manageStyles.sectionTitle}>Satz hinzufügen</h3>
          <div className={manageStyles.formRow}>
            {seesCost ? (
              <Field label="Satzart">
                <Select
                  value={kind}
                  onChange={(e) => setKind(e.target.value as "billable" | "cost")}
                  options={[
                    { value: "billable", label: "Abrechenbarer Satz" },
                    { value: "cost", label: "Kostensatz" },
                  ]}
                />
              </Field>
            ) : null}
            <Field label="Betrag pro Stunde">
              <Input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="0,00 €" data-autofocus />
            </Field>
          </div>
          <Field label="Gültig ab">
            <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <FormError error={error} />
        </form>
      </div>
    </Dialog>
  );
}
