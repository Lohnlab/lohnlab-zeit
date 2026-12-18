"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  deleteCalendarRule,
  disconnectCalendar,
  disconnectOutlook,
  getCalendarSettings,
  restoreCalendarRule,
  setCalendarPrefs,
  setCalendarSelection,
  updateCalendarRule,
} from "@/server/calendar/actions";
import type { CalendarSettings, RuleRow } from "@/server/calendar/types";
import type { CalendarPrefs } from "@/domain/gcal/suggest";
import type { Labels, PickerProject } from "@/server/time-types";
import { Button, buttonClass } from "@/ui/Button";
import { Combobox } from "@/ui/Combobox";
import { Dialog } from "@/ui/Dialog";
import { Field } from "@/ui/Field";
import { IconButton } from "@/ui/IconButton";
import { IconDelete, IconEdit } from "@/ui/icons";
import { Logo } from "@/ui/Logo";
import { Switch } from "@/ui/Switch";
import { useToast } from "@/ui/Toast";
import { Check, FormError, formatDate, useRun } from "../_manage/shared";
import styles from "../_manage/manage.module.css";
import { GoogleMark } from "../time/calendar/GoogleMark";
import { OutlookMark } from "../time/calendar/OutlookMark";
import { projectOptions } from "../time/projectOptions";
import { TaskPicker, taskForProject } from "../time/TaskPicker";
import own from "./calendar-settings.module.css";

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className={styles.section}>
      <div className={styles.sectionHead}>
        <h2 className={styles.sectionTitle}>{title}</h2>
        {note ? <p className={styles.note}>{note}</p> : null}
      </div>
      <div className={styles.sectionBody}>{children}</div>
    </section>
  );
}

const startUrl = (slug: string, calendars = false) => `/api/google/calendar/start?w=${encodeURIComponent(slug)}${calendars ? "&calendars=1" : ""}`;
const outlookUrl = (slug: string) => `/api/microsoft/calendar/start?w=${encodeURIComponent(slug)}`;

export function CalendarSettingsScreen({ slug, initial, projects, labels }: { slug: string; initial: CalendarSettings; projects: PickerProject[]; labels: Labels }) {
  const [settings, setSettings] = useState(initial);
  const toast = useToast();
  const router = useRouter();
  const { run, pending } = useRun();
  const [confirm, setConfirm] = useState(false);
  const [confirmOutlook, setConfirmOutlook] = useState(false);
  const [editing, setEditing] = useState<RuleRow | null>(null);

  async function reload() {
    const r = await getCalendarSettings(slug);
    if (r.ok) setSettings(r.settings);
  }

  // Back from Google's consent screen with ?calendar=...
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const result = params.get("calendar");
    if (!result) return;
    window.history.replaceState(window.history.state, "", window.location.pathname);
    const messages: Record<string, string> = {
      connected: "Google Kalender verbunden.",
      denied: "Google Kalender wurde nicht verbunden.",
      scope: "Google Kalender wurde nicht verbunden: Erlaub auf dem Google-Bildschirm das Lesen von Kalendereinträgen.",
      failed: "Google Kalender konnte nicht verbunden werden. Bitte versuch es erneut.",
    };
    if (messages[result]) toast.show({ message: messages[result], tone: result === "connected" || result === "denied" ? undefined : "error" });
  }, [toast]);

  const connected = settings.status === "connected";
  const assignments = settings.rules.filter((r) => !r.hidden);
  const hidden = settings.rules.filter((r) => r.hidden);

  function setPref(patch: Partial<CalendarPrefs>) {
    const before = settings.prefs;
    setSettings((s) => ({ ...s, prefs: { ...s.prefs, ...patch } }));
    run(() => setCalendarPrefs(slug, patch), { onError: (e) => (setSettings((s) => ({ ...s, prefs: before })), toast.show({ message: e, tone: "error" })) });
  }

  function toggleCalendar(id: string, on: boolean) {
    const cals = settings.calendars ?? [];
    const next = cals.filter((c) => (c.id === id ? on : c.selected)).map((c) => (c.primary ? "primary" : c.id));
    if (next.length === 0) {
      toast.show({ message: "Wähl mindestens einen Kalender.", tone: "error" });
      return;
    }
    setSettings((s) => ({ ...s, selected: next, calendars: cals.map((c) => (c.id === id ? { ...c, selected: on } : c)) }));
    run(() => setCalendarSelection(slug, next), { onError: (e) => (void reload(), toast.show({ message: e, tone: "error" })) });
  }

  return (
    <div className={styles.page}>
      <div className={styles.head}>
        <div className={styles.titleBlock}>
          <h1 className={styles.title}>Kalender</h1>
          <p className={styles.subtitle}>Termine aus Google und Outlook erscheinen auf der Zeitseite als Vorschläge. Nur du siehst sie.</p>
        </div>
      </div>
      <div className={styles.sections}>
        {settings.status !== "off" ? (
        <Section title="Google">
          {settings.status === "disconnected" ? (
            <div className={own.row}>
              <p className={styles.muted}>Nicht verbunden. Die App liest den Kalender nur und legt keine Termine an.</p>
              <a href={startUrl(slug)} className={buttonClass("secondary", "md")}>
                <GoogleMark size={16} />
                <span>Google Kalender verbinden</span>
              </a>
            </div>
          ) : (
            <div className={own.row}>
              <div className={own.account}>
                <GoogleMark size={20} />
                <div>
                  <p className={own.strong}>{settings.email ?? "Google-Konto"}</p>
                  <p className={styles.faint}>
                    {settings.status === "reconnect"
                      ? "Google teilt die Termine nicht mehr. Verbind den Kalender erneut."
                      : `Verbunden${settings.connectedAt ? ` seit ${formatDate(settings.connectedAt.slice(0, 10))}` : ""}. Nur zum Lesen.`}
                  </p>
                </div>
              </div>
              <div className={own.actions}>
                {settings.status === "reconnect" ? (
                  <a href={startUrl(slug)} className={buttonClass("secondary", "md")}>
                    Erneut verbinden
                  </a>
                ) : null}
                <Button variant="dangerQuiet" onClick={() => setConfirm(true)}>
                  Trennen
                </Button>
              </div>
            </div>
          )}
        </Section>
        ) : null}

        {settings.outlookStatus !== "off" ? (
          <Section title="Outlook">
            {settings.outlookStatus === "disconnected" ? (
              <div className={own.row}>
                <p className={styles.muted}>Nicht verbunden. Die App liest den Outlook-Kalender nur und legt keine Termine an.</p>
                <a href={outlookUrl(slug)} className={buttonClass("secondary", "md")}>
                  <OutlookMark size={16} />
                  <span>Outlook Kalender verbinden</span>
                </a>
              </div>
            ) : (
              <div className={own.row}>
                <div className={own.account}>
                  <OutlookMark size={20} />
                  <div>
                    <p className={own.strong}>{settings.outlookEmail ?? "Outlook"}</p>
                    <p className={styles.faint}>
                      {settings.outlookStatus === "reconnect"
                        ? "Outlook teilt die Termine nicht mehr. Verbind den Kalender erneut."
                        : "Verbunden. Nur der Standardkalender, nur zum Lesen."}
                    </p>
                  </div>
                </div>
                <div className={own.actions}>
                  {settings.outlookStatus === "reconnect" ? (
                    <a href={outlookUrl(slug)} className={buttonClass("secondary", "md")}>
                      Erneut verbinden
                    </a>
                  ) : null}
                  <Button variant="dangerQuiet" onClick={() => setConfirmOutlook(true)}>
                    Trennen
                  </Button>
                </div>
              </div>
            )}
          </Section>
        ) : null}

        {(settings.status === "connected" || settings.status === "reconnect") ? (
          <Section title="Kalender" note="Die Kalender, deren Termine als Vorschläge erscheinen.">
            {settings.calendars ? (
              <div className={styles.stack}>
                {settings.calendars.map((c) => (
                  <Check key={c.id} label={c.primary ? `${c.name} (Hauptkalender)` : c.name} checked={c.selected} disabled={!connected} onChange={(on) => toggleCalendar(c.id, on)} />
                ))}
              </div>
            ) : (
              <div className={styles.stack}>
                <Check label="Hauptkalender" checked disabled onChange={() => {}} />
                <div>
                  <a href={startUrl(slug, true)} className={buttonClass("secondary", "sm")}>
                    Weitere Kalender wählen
                  </a>
                  <p className={`${styles.faint} ${own.hint}`}>Google fragt noch einmal, damit die App die Kalenderliste lesen darf.</p>
                </div>
              </div>
            )}
          </Section>
        ) : null}

        <Section title="Vorschläge">
          <div className={styles.stack}>
            <div className={own.switchRow}>
              <Switch checked={settings.prefs.titleAsNote} onChange={(v) => setPref({ titleAsNote: v })} label="Termintitel als Notiz" text="Termintitel als Notiz" />
            </div>
            <div className={own.switchRow}>
              <Switch checked={settings.prefs.includeAllDay} onChange={(v) => setPref({ includeAllDay: v })} label="Ganztägige Termine vorschlagen" text="Ganztägige Termine vorschlagen" />
            </div>
            <div className={own.switchRow}>
              <Switch checked={settings.prefs.includeFree} onChange={(v) => setPref({ includeFree: v })} label="Freie Termine vorschlagen" text="Freie Termine vorschlagen" />
            </div>
            <p className={styles.faint}>Abgelehnte, abgesagte, Arbeitsort- und Abwesenheitstermine werden nicht vorgeschlagen, auch keine Termine über 8 Stunden.</p>
          </div>
        </Section>

        <Section title="Gemerkte Zuordnungen" note="Termine mit diesen Namen werden mit einem Klick auf dieses Projekt und diese Tätigkeit erfasst.">
          {assignments.length === 0 ? (
            <p className={styles.muted}>Noch keine. Erfass einen Termin und merk dir die Zuordnung, dann erscheint er hier.</p>
          ) : (
            <ul className={styles.list}>
              {assignments.map((r) => {
                const p = r.projectId ? labels.projects[r.projectId] : null;
                return (
                  <li key={r.id} className={`${styles.listRow} ${own.ruleRow}`}>
                    <div className={own.ruleMain}>
                      <p className={own.ruleName} title={r.label}>
                        {r.label}
                        {r.kind === "recurring" ? <span className={styles.faint}> (Serie)</span> : null}
                      </p>
                      <p className={own.ruleTarget}>
                        <Logo name={p?.clientName || "Projekt"} src={p?.clientLogoUrl} size={16} />
                        <span>
                          {p?.name ?? "Projekt"}, {r.taskId ? (labels.tasks[r.taskId] ?? "Tätigkeit") : "Tätigkeit"}
                        </span>
                      </p>
                      {r.ignored ? <p className={own.ignored}>Dieses Projekt ist archiviert oder für dich nicht mehr offen. Diese Termine fragen wieder nach.</p> : null}
                    </div>
                    <span className={`${styles.faint} ${own.uses}`}>{r.uses === 1 ? "Einmal verwendet" : `${r.uses} Mal verwendet`}</span>
                    <span className={styles.rowActions}>
                      <IconButton size="sm" label={`Zuordnung für ${r.label} ändern`} icon={<IconEdit />} onClick={() => setEditing(r)} />
                      <IconButton
                        size="sm"
                        label={`Zuordnung für ${r.label} löschen`}
                        icon={<IconDelete />}
                        onClick={() =>
                          run(() => deleteCalendarRule(slug, r.id), {
                            success: "Zuordnung gelöscht.",
                            optimistic: () => setSettings((s) => ({ ...s, rules: s.rules.filter((x) => x.id !== r.id) })),
                            onError: (e) => (void reload(), toast.show({ message: e, tone: "error" })),
                          })
                        }
                      />
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>

        <Section title="Ausgeblendete Namen" note="Termine mit diesen Namen werden nicht vorgeschlagen.">
          {hidden.length === 0 ? (
            <p className={styles.muted}>Keine.</p>
          ) : (
            <ul className={styles.list}>
              {hidden.map((r) => (
                <li key={r.id} className={styles.listRow}>
                  <span className={own.ruleName}>{r.label}</span>
                  <Button
                    size="sm"
                    variant="secondary"
                    aria-label={`Termine mit dem Namen ${r.label} wieder zeigen`}
                    onClick={() =>
                      run(() => restoreCalendarRule(slug, r.id), {
                        success: "Termine mit diesem Namen werden wieder vorgeschlagen.",
                        onOk: () => void reload(),
                      })
                    }
                  >
                    Wieder zeigen
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>

      <Dialog
        open={confirmOutlook}
        onClose={() => setConfirmOutlook(false)}
        title="Outlook trennen"
        description="Die gespeicherten Termine dieses Kalenders werden gelöscht. Gebuchte Zeiten und gemerkte Zuordnungen bleiben. Den Zugriff kannst du in deinem Microsoft-Konto zusätzlich entfernen."
        width="sm"
      >
        <div className={styles.footerEnd}>
          <Button variant="secondary" onClick={() => setConfirmOutlook(false)}>
            Abbrechen
          </Button>
          <Button
            variant="danger"
            loading={pending}
            onClick={() =>
              run(() => disconnectOutlook(slug), {
                onOk: () => {
                  setConfirmOutlook(false);
                  toast.show({ message: "Outlook Kalender getrennt." });
                  void reload();
                  router.refresh();
                },
              })
            }
          >
            Outlook trennen
          </Button>
        </div>
      </Dialog>

      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Google Kalender trennen"
        description="Der Zugriff wird bei Google widerrufen und die gespeicherten Termine werden gelöscht. Gemerkte Zuordnungen und erfasste Zeiten bleiben."
        width="sm"
      >
        <div className={styles.footerEnd}>
          <Button variant="secondary" onClick={() => setConfirm(false)}>
            Abbrechen
          </Button>
          <Button
            variant="danger"
            loading={pending}
            onClick={() =>
              run(() => disconnectCalendar(slug), {
                onOk: (r) => {
                  setConfirm(false);
                  toast.show({ message: r.revoked ? "Google Kalender getrennt." : "Google Kalender getrennt. Google hat den Widerruf nicht bestätigt. Entfern den Zugriff im Google-Konto, falls er dort noch steht." });
                  void reload();
                  router.refresh();
                },
              })
            }
          >
            Google Kalender trennen
          </Button>
        </div>
      </Dialog>

      {editing ? (
        <EditRule
          rule={editing}
          projects={projects}
          onClose={() => setEditing(null)}
          onSave={(projectId, taskId, done) =>
            run(() => updateCalendarRule(slug, editing.id, projectId, taskId), {
              success: "Zuordnung gespeichert.",
              onOk: () => {
                setEditing(null);
                void reload();
              },
              onError: done,
            })
          }
        />
      ) : null}
    </div>
  );
}

function EditRule({
  rule,
  projects,
  onClose,
  onSave,
}: {
  rule: RuleRow;
  projects: PickerProject[];
  onClose: () => void;
  onSave: (projectId: string, taskId: string, onError: (e: string) => void) => void;
}) {
  const [projectId, setProjectId] = useState<string | null>(rule.projectId && projects.some((p) => p.id === rule.projectId) ? rule.projectId : null);
  const [taskId, setTaskId] = useState<string | null>(rule.taskId);
  const [error, setError] = useState<string | null>(null);
  const project = projects.find((p) => p.id === projectId) ?? null;
  return (
    <Dialog open onClose={onClose} title="Zuordnung ändern" description={`Termine mit dem Namen „${rule.label}“`}>
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          if (!projectId || !taskId || !project?.tasks.some((t) => t.id === taskId)) {
            setError("Wähl ein Projekt und eine Tätigkeit.");
            return;
          }
          onSave(projectId, taskId, setError);
        }}
      >
        <Field label="Projekt">
          <Combobox
            options={projectOptions(projects)}
            value={projectId}
            placeholder="Projekt suchen"
            onChange={(id) => {
              setProjectId(id);
              setTaskId(taskForProject(projects.find((p) => p.id === id), taskId));
            }}
          />
        </Field>
        <Field label="Tätigkeit">
          <TaskPicker project={project} value={taskId} placeholder="Tätigkeit wählen" onChange={setTaskId} />
        </Field>
        <FormError error={error} />
        <div className={styles.footerEnd}>
          <Button variant="secondary" onClick={onClose}>
            Abbrechen
          </Button>
          <Button type="submit" variant="primary">
            Speichern
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
