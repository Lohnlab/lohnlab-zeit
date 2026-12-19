"use client";

// New project, start to finish, in one scrollable dialog: the client (an existing one, or a new
// one created on save), the name and type, the retainer terms or the budget and dates, the
// project rate, the people, the task list and an optional contract. Saving calls
// createProjectWithClient, which writes everything in one database transaction.

import { useMemo, useRef, useState, type ReactNode } from "react";
import { formatHours, parseOptionalMoney } from "@/domain/money";
import { BudgetFields, EMPTY_BUDGET, type BudgetValues } from "../_budget/BudgetFields";
import { useEstimateRate } from "../_budget/BudgetDialog";
import { linkAsanaProjects } from "@/server/asana/actions";
import { linkClientToHubSpot, linkProjectToHubSpot, loadClientHubSpot } from "@/server/hubspot/actions";
import { HubSpotCompanySearch, HubSpotDealPick } from "./HubSpotFill";
import { AsanaMark } from "@/ui/AsanaMark";
import { NewProjectAsana } from "./NewProjectAsana";
import { createProjectWithClient, type OneStepProjectInput, type ProjectDialogData, type ProjectType } from "@/server/projects";
import { Avatar } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { Combobox, type ComboboxOption } from "@/ui/Combobox";
import { Dialog } from "@/ui/Dialog";
import { Field, Input, MoneyInput } from "@/ui/Field";
import { IconButton } from "@/ui/IconButton";
import { IconGroups, IconAddContract, IconChevronDown, IconClose } from "@/ui/icons";
import { InlineChecks } from "../_groups/Checklist";
import { Logo } from "@/ui/Logo";
import { Select } from "@/ui/Select";
import { Switch } from "@/ui/Switch";
import { TYPE_LABELS } from "../_manage/shared";
import type { CreatedProject, ProjectDialogOptions } from "./CreateProvider";
import styles from "./create.module.css";

const TYPES: ProjectType[] = ["retainer", "fixed_fee", "hourly", "internal", "time_off"];
const KIND_NOTE: Record<ProjectType, string> = {
  retainer: "Jeden Monat Stunden und eine Gebühr",
  fixed_fee: "Ein Betrag für den Auftrag",
  hourly: "Abrechnung nach erfasster Zeit",
  internal: "Keine Rechnung an einen Kunden",
  time_off: "Urlaub, Krankheit, Feiertag",
};
const ROLLOVER = [
  { value: "0", label: "Keine" },
  { value: "1", label: "1 Monat" },
  { value: "2", label: "2 Monate" },
  { value: "3", label: "3 Monate" },
];
const RENEWALS = [
  { value: "manual", label: "Nach Absprache" },
  { value: "auto", label: "Automatisch" },
  { value: "none", label: "Keine" },
];

function thisMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

const kindOf = (type: ProjectType) => (type === "internal" ? "internal" : type === "time_off" ? "time_off" : "client");

type ClientChoice = { kind: "existing"; id: string } | { kind: "new"; name: string; website: string; companyId?: string } | null;

export function NewProjectDialog({
  slug,
  data,
  loadError,
  options,
  onClose,
  onCreated,
}: {
  slug: string;
  data: ProjectDialogData | null;
  loadError: string | null;
  options: ProjectDialogOptions;
  onClose: () => void;
  onCreated: (project: CreatedProject) => void;
}) {
  const [client, setClient] = useState<ClientChoice>(
    options.clientId ? { kind: "existing", id: options.clientId } : options.newClientName ? { kind: "new", name: options.newClientName, website: "" } : null,
  );
  const [name, setName] = useState(options.name ?? "");
  const [type, setType] = useState<ProjectType>("retainer");
  const [monthlyHours, setMonthlyHours] = useState("");
  const [monthlyFee, setMonthlyFee] = useState("");
  const [startMonth, setStartMonth] = useState(thisMonth());
  const [rollover, setRollover] = useState("0");
  const [budget, setBudget] = useState<BudgetValues>(EMPTY_BUDGET);
  const startsOn = budget.startsOn;
  const [rate, setRate] = useState("");
  const [people, setPeople] = useState<{ memberId: string; isManager: boolean }[] | null>(null);
  const [customTasks, setCustomTasks] = useState<Set<string> | null>(null);
  const [contractOpen, setContractOpen] = useState(false);
  const [contract, setContract] = useState({ endsOn: "", renewal: "manual" as "manual" | "auto" | "none", term: "12", notice: "30" });
  const [openToAll, setOpenToAll] = useState(false);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [teamIds, setTeamIds] = useState<string[]>([]);
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [asanaOpen, setAsanaOpen] = useState(false);
  const [asanaGids, setAsanaGids] = useState<string[]>([]);
  const [hubCompanyId, setHubCompanyId] = useState<string | null>(null);
  const [hubDeal, setHubDeal] = useState<{ id: string; name: string; url: string | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const newNameRef = useRef<HTMLInputElement>(null);

  // The creator is on the project's people until they remove themselves.
  const shownPeople = people ?? (data ? [{ memberId: data.me, isManager: false }] : []);
  // The estimate's rate: the typed project rate, else the chosen people's rates, else the standard rate.
  const dated = type === "fixed_fee" || type === "hourly";
  const peopleRate = useEstimateRate(slug, null, dated, { memberIds: shownPeople.map((p) => p.memberId) });
  const typedRate = parseOptionalMoney(rate);
  const estimateRate = typedRate.ok && typedRate.value !== null && typedRate.value > 0 ? { rateCents: typedRate.value, source: "project" as const } : peopleRate;
  const kind = kindOf(type);
  const billable = kind === "client";
  const standard = data?.standard[kind] ?? [];
  const kindTasks = useMemo(() => (data?.tasks ?? []).filter((t) => t.kind === kind), [data, kind]);
  const chosenTasks = customTasks ?? new Set(standard);

  const existing = client?.kind === "existing" ? data?.clients.find((c) => c.id === client.id) ?? null : null;

  const clientOptions: ComboboxOption[] = (data?.clients ?? []).map((c) => ({
    value: c.id,
    label: c.name,
    leading: <Logo name={c.name} src={c.logoUrl} size={16} />,
  }));
  const personOptions: ComboboxOption[] = (data?.people ?? [])
    .filter((p) => !shownPeople.some((x) => x.memberId === p.id))
    .map((p) => ({ value: p.id, label: p.name, leading: <Avatar name={p.name} src={p.avatarUrl} size={20} /> }));

  function chooseType(next: ProjectType) {
    setType(next);
    setCustomTasks(null);
    if (kindOf(next) !== "client") setContractOpen(false);
  }

  async function save() {
    setError(null);
    if (!client) return setError("Wähle einen Kunden oder lege einen an.");
    const input: OneStepProjectInput = {
      client: client.kind === "existing" ? { id: client.id } : { name: client.name, website: client.website },
      name: name.trim() || TYPE_LABELS[type],
      type,
      openToAll,
      people: shownPeople,
      ...(type === "retainer" ? { terms: { startMonth, monthlyHours, monthlyFee, rolloverMonths: Number(rollover) } } : {}),
      ...(dated ? { fee: budget.fee, budgetHours: budget.hours, budgetSource: budget.source, startsOn: budget.startsOn, endsOn: budget.endsOn } : {}),
      ...((type === "fixed_fee" || type === "hourly") && rate.trim() ? { projectRate: rate } : {}),
      ...(customTasks ? { tasks: kindTasks.filter((t) => customTasks.has(t.id)).map((t) => ({ taskId: t.id, billable: billable ? t.billable : false })) } : {}),
      ...(teamIds.length ? { teamIds } : {}),
      ...(groupIds.length ? { groupIds } : {}),
      ...(billable && contractOpen
        ? { contract: { endsOn: contract.endsOn, renewal: contract.renewal, renewalTermMonths: contract.term, noticeDays: contract.notice } }
        : {}),
    };
    setPending(true);
    let r: Awaited<ReturnType<typeof createProjectWithClient>>;
    try {
      r = await createProjectWithClient(slug, input);
    } catch {
      r = { ok: false, error: "Der Server ist nicht erreichbar. Versuch es noch einmal." };
    }
    // Asana links are written after the project exists; a failed link leaves the project as created.
    if (r.ok && asanaGids.length) await linkAsanaProjects(slug, r.id, asanaGids).catch(() => null);
    if (r.ok && hubCompanyId) await linkClientToHubSpot(slug, r.clientId, hubCompanyId).catch(() => null);
    if (r.ok && hubDeal) await linkProjectToHubSpot(slug, r.id, hubDeal.id).catch(() => null);
    setPending(false);
    if (!r.ok) return setError(r.error);
    onCreated({
      id: r.id,
      name: input.name,
      clientId: r.clientId,
      clientName: r.clientName,
      clientLogoUrl: existing?.logoUrl ?? null,
    });
  }

  const tasksLine = `${chosenTasks.size} ${customTasks ? "" : "Standard-"}${chosenTasks.size === 1 ? "Aufgabe" : "Aufgaben"}`;

  return (
    <Dialog
      open
      onClose={onClose}
      title="Neues Projekt"
      width="lg"
      scroll
      footer={
        <div className={styles.footer}>
          {error ? (
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : (
            <span />
          )}
          <div className={styles.footerButtons}>
            <Button variant="secondary" onClick={onClose}>
              Abbrechen
            </Button>
            <Button variant="primary" type="submit" form="new-project-form" loading={pending} disabled={!data}>
              Anlegen
            </Button>
          </div>
        </div>
      }
    >
      <form
        id="new-project-form"
        className={styles.form}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {loadError ? <p className={styles.error}>{loadError}</p> : null}

        <div className={styles.kindBlock}>
          <span className={styles.label} id="new-project-type">
            Art
          </span>
          <div role="radiogroup" aria-labelledby="new-project-type" className={styles.kinds}>
            {TYPES.map((t) => (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={type === t}
                className={styles.kind}
                onClick={() => chooseType(t)}
                onKeyDown={(e) => {
                  if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                  e.preventDefault();
                  const next = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : -1;
                  const i = (TYPES.indexOf(t) + next + TYPES.length) % TYPES.length;
                  chooseType(TYPES[i]);
                  (e.currentTarget.parentElement?.children[i] as HTMLElement | undefined)?.focus();
                }}
                tabIndex={type === t ? 0 : -1}
              >
                <span className={styles.kindMark} aria-hidden="true" />
                <span className={styles.kindName}>{TYPE_LABELS[t]}</span>
                <span className={styles.kindNote}>{KIND_NOTE[t]}</span>
              </button>
            ))}
          </div>
        </div>

        <Section title="Für wen">
        <HubSpotCompanySearch
          slug={slug}
          onPick={(pick) => {
            const existingClient = data?.clients.find((c) => c.name === pick.name);
            if (existingClient) setClient({ kind: "existing", id: existingClient.id });
            else setClient({ kind: "new", name: pick.name, website: pick.website, companyId: pick.companyId });
            setHubCompanyId(pick.companyId);
            setHubDeal(null);
          }}
        />
        {client?.kind === "new" ? (
          <div className={styles.newClient}>
            <div className={styles.row2}>
              <Field label="Neuer Kunde">
                <Input
                  ref={newNameRef}
                  value={client.name}
                  autoComplete="off"
                  data-autofocus={client.name ? undefined : ""}
                  onChange={(e) => setClient({ ...client, name: e.target.value })}
                />
              </Field>
              <Field label="Website">
                <Input
                  value={client.website}
                  placeholder="beispiel.de"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(e) => setClient({ ...client, website: e.target.value })}
                />
              </Field>
            </div>
            <button type="button" className={styles.textButton} onClick={() => setClient(null)}>
              Bestehenden Kunden wählen
            </button>
          </div>
        ) : (
          <Field label="Kunde">
            <Combobox
              options={clientOptions}
              value={client?.kind === "existing" ? client.id : null}
              placeholder={data ? "Kunden suchen" : "Kunden werden geladen"}
              emptyText="Kein Kunde mit diesem Namen"
              onChange={(id) => {
                  setClient({ kind: "existing", id });
                  setHubDeal(null);
                  void loadClientHubSpot(slug, id).then((link) => setHubCompanyId(link?.companyId ?? null));
                }}
              action={{
                label: (q) => (q ? `Kunde „${q}“ anlegen` : "Kunde anlegen"),
                onSelect: (q) => {
                  setClient({ kind: "new", name: q, website: "" });
                  if (!q) setTimeout(() => newNameRef.current?.focus(), 0);
                },
              }}
            />
          </Field>
        )}

        <HubSpotDealPick
          slug={slug}
          companyId={hubCompanyId ?? (client?.kind === "new" ? client.companyId ?? null : null)}
          value={hubDeal?.id ?? null}
          onChange={(deal) => {
            setHubDeal(deal);
            if (deal && !name.trim()) setName(deal.name);
          }}
        />
        <Field label="Projektname">
          <Input
            value={name}
            placeholder={TYPE_LABELS[type]}
            autoComplete="off"
            data-autofocus={client && client.kind === "existing" ? "" : undefined}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        </Section>

        {type === "retainer" ? (
          <Section title="Konditionen">
            <div className={styles.row4}>
              <Field label="Stunden im Monat">
                <Input value={monthlyHours} onChange={(e) => setMonthlyHours(e.target.value)} inputMode="decimal" placeholder="20" />
              </Field>
              <Field label="Gebühr im Monat">
                <MoneyInput value={monthlyFee} onChange={setMonthlyFee} placeholder="4000,00" />
              </Field>
              <Field label="Beginn">
                <Input type="month" value={startMonth} onChange={(e) => setStartMonth(e.target.value)} />
              </Field>
              <Field label="Übertrag">
                <Select value={rollover} onChange={(e) => setRollover(e.target.value)} options={ROLLOVER} />
              </Field>
            </div>
            {monthlyHours && monthlyFee ? <FeePerHour hours={monthlyHours} fee={monthlyFee} /> : null}
          </Section>
        ) : null}

        {type === "fixed_fee" || type === "hourly" ? (
          <Section title="Budget und Zeitraum">
            <BudgetFields type={type as "fixed_fee" | "hourly"} values={budget} onChange={setBudget} rate={estimateRate} idPrefix="new-project-budget" />
            <div className={styles.row2}>
              <Field label="Projektsatz">
                <MoneyInput value={rate} onChange={setRate} placeholder="150,00" />
              </Field>
            </div>
          </Section>
        ) : null}


        <Section title="Personen" aside={<span className={styles.faint}>{shownPeople.length}</span>}>
          <ul className={styles.people}>
            {shownPeople.map((p) => {
              const person = data?.people.find((x) => x.id === p.memberId);
              const label = person?.name ?? "Person";
              return (
                <li key={p.memberId} className={styles.person}>
                  <Avatar name={label} src={person?.avatarUrl} size={20} />
                  <span className={styles.personName}>
                    {label}
                    {p.memberId === data?.me ? <span className={styles.faint}> (du)</span> : null}
                  </span>
                  {data?.canSetManager ? (
                    <Switch
                      checked={p.isManager}
                      text="Verwaltet"
                      label={`${label} verwaltet dieses Projekt`}
                      onChange={(v) => setPeople(shownPeople.map((x) => (x.memberId === p.memberId ? { ...x, isManager: v } : x)))}
                    />
                  ) : null}
                  <IconButton
                    size="sm"
                    label={`${label} entfernen`}
                    icon={<IconClose size={14} />}
                    onClick={() => setPeople(shownPeople.filter((x) => x.memberId !== p.memberId))}
                  />
                </li>
              );
            })}
          </ul>
          <div className={styles.addPerson}>
            <Combobox
              aria-label="Person hinzufügen"
              options={personOptions}
              value={null}
              placeholder="Person hinzufügen"
              emptyText="Alle sind schon im Projekt"
              onChange={(id) => setPeople([...shownPeople, { memberId: id, isManager: false }])}
            />
          </div>
          <label className={styles.check}>
            <input type="checkbox" checked={openToAll} onChange={(e) => setOpenToAll(e.target.checked)} />
            <span>Alle im Arbeitsbereich dürfen hier Zeit erfassen</span>
          </label>
        </Section>

        <Section
          title="Aufgaben"
          aside={
            <button
              type="button"
              className={styles.textButton}
              aria-expanded={customTasks !== null}
              onClick={() => setCustomTasks(customTasks ? null : new Set(standard))}
            >
              {customTasks ? "Standardliste verwenden" : "Anpassen"}
            </button>
          }
        >
          <p className={styles.line}>{tasksLine}</p>
          {customTasks ? (
            <TaskChecklist
              tasks={kindTasks}
              chosen={customTasks}
              onToggle={(id, on) => {
                const next = new Set(customTasks);
                if (on) next.add(id);
                else next.delete(id);
                setCustomTasks(next);
              }}
            />
          ) : null}
        </Section>

        {(data?.teams.length ?? 0) + (data?.groups.length ?? 0) > 0 ? (
          groupsOpen ? (
            <Section
              title="Teams und Gruppen"
              aside={
                <button
                  type="button"
                  className={styles.textButton}
                  onClick={() => {
                    setGroupsOpen(false);
                    setTeamIds([]);
                    setGroupIds([]);
                  }}
                >
                  Entfernen
                </button>
              }
            >
              {data?.teams.length ? (
                <Field label="Teams">
                  <InlineChecks
                    label="Teams"
                    items={data.teams.map((t) => ({ id: t.id, label: t.name, color: t.color, meta: (t.memberIds?.length ?? 0) === 1 ? "1 Person" : `${t.memberIds?.length ?? 0} Personen` }))}
                    chosen={teamIds}
                    onChange={setTeamIds}
                  />
                </Field>
              ) : null}
              {data?.groups.length ? (
                <Field label="Projektgruppen">
                  <InlineChecks label="Projektgruppen" items={data.groups.map((g) => ({ id: g.id, label: g.name, color: g.color }))} chosen={groupIds} onChange={setGroupIds} />
                </Field>
              ) : null}
            </Section>
          ) : (
            <button type="button" className={styles.disclosure} aria-expanded={false} onClick={() => setGroupsOpen(true)}>
              <IconGroups size={16} />
              Teams und Gruppen hinzufügen
              <IconChevronDown size={14} className={styles.disclosureChevron} />
            </button>
          )
        ) : null}

        {billable ? (
          contractOpen ? (
            <Section
              title="Vertrag"
              aside={
                <button type="button" className={styles.textButton} onClick={() => setContractOpen(false)}>
                  Vertrag entfernen
                </button>
              }
            >
              <div className={styles.row4}>
                <Field label="Enddatum">
                  <Input type="date" value={contract.endsOn} onChange={(e) => setContract({ ...contract, endsOn: e.target.value })} />
                </Field>
                <Field label="Verlängerung">
                  <Select value={contract.renewal} onChange={(e) => setContract({ ...contract, renewal: e.target.value as typeof contract.renewal })} options={RENEWALS} />
                </Field>
                {contract.renewal === "auto" ? (
                  <Field label="Laufzeit in Monaten">
                    <Input value={contract.term} inputMode="numeric" onChange={(e) => setContract({ ...contract, term: e.target.value })} />
                  </Field>
                ) : (
                  <span />
                )}
                <Field label="Kündigungsfrist in Tagen">
                  <Input value={contract.notice} inputMode="numeric" onChange={(e) => setContract({ ...contract, notice: e.target.value })} />
                </Field>
              </div>
              <p className={styles.hint}>
                {type === "retainer"
                  ? "Der Vertrag beginnt mit dem Beginn der Konditionen."
                  : startsOn
                    ? "Der Vertrag beginnt am Startdatum des Projekts."
                    : "Der Vertrag beginnt heute."}
              </p>
            </Section>
          ) : (
            <button type="button" className={styles.disclosure} onClick={() => setContractOpen(true)}>
              <IconAddContract size={16} />
              Vertrag hinzufügen
              <IconChevronDown size={14} className={styles.disclosureChevron} />
            </button>
          )
        ) : null}

        {data?.canSetManager ? (
          asanaOpen ? (
            <Section
              title="Asana"
              aside={
                <button type="button" className={styles.textButton} onClick={() => (setAsanaOpen(false), setAsanaGids([]))}>
                  Entfernen
                </button>
              }
            >
              <NewProjectAsana slug={slug} chosen={asanaGids} onChange={setAsanaGids} />
            </Section>
          ) : (
            <button type="button" className={styles.disclosure} aria-expanded={false} onClick={() => setAsanaOpen(true)}>
              <AsanaMark size={16} />
              Mit Asana verknüpfen
              <IconChevronDown size={14} className={styles.disclosureChevron} />
            </button>
          )
        ) : null}
      </form>
    </Dialog>
  );
}

function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className={styles.section} aria-label={title}>
      <header className={styles.sectionHead}>
        <h3 className={styles.sectionTitle}>{title}</h3>
        {aside}
      </header>
      {children}
    </section>
  );
}

function FeePerHour({ hours, fee }: { hours: string; fee: string }) {
  const h = Number(hours.replace(/[^0-9.]/g, ""));
  const f = Number(fee.replace(/[^0-9.]/g, ""));
  if (!(h > 0) || !(f > 0)) return null;
  return (
    <p className={styles.hint}>
      {`${(f / h).toLocaleString("de-DE", { maximumFractionDigits: 2 })} € pro Stunde bei ${formatHours(Math.round(h * 60))} Stunden.`}
    </p>
  );
}

function TaskChecklist({
  tasks,
  chosen,
  onToggle,
}: {
  tasks: ProjectDialogData["tasks"];
  chosen: Set<string>;
  onToggle: (id: string, on: boolean) => void;
}) {
  const groups = new Map<string, ProjectDialogData["tasks"]>();
  for (const t of tasks) {
    const g = t.group ?? "Sonstige";
    groups.set(g, [...(groups.get(g) ?? []), t]);
  }
  return (
    <div className={styles.taskGroups}>
      {[...groups.entries()].map(([group, list]) => (
        <fieldset key={group} className={styles.taskGroup}>
          <legend className={styles.taskGroupName}>{group}</legend>
          {list.map((t) => (
            <label key={t.id} className={styles.check}>
              <input type="checkbox" checked={chosen.has(t.id)} onChange={(e) => onToggle(t.id, e.target.checked)} />
              <span>{t.name}</span>
            </label>
          ))}
        </fieldset>
      ))}
    </div>
  );
}
