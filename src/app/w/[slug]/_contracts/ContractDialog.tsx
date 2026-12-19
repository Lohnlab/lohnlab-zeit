"use client";

import { useState } from "react";
import { addDaysTo, contractEnd, daysUntil, longDate, renewalStart, type Renewal } from "@/domain/contracts";
import { endContract, renewContract, saveContract, type ContractInput } from "@/server/contracts";
import { Avatar } from "@/ui/Avatar";
import { Button } from "@/ui/Button";
import { Dialog } from "@/ui/Dialog";
import { Field, Input, Textarea } from "@/ui/Field";
import { Select } from "@/ui/Select";
import { FormError, useRun } from "../_manage/shared";
import manage from "../_manage/manage.module.css";

export type Contract = {
  id: string;
  startsOn: string;
  endsOn: string | null;
  renewal: Renewal;
  renewalTermMonths: number | null;
  noticeDays: number;
  ownerMemberId: string | null;
  notes: string;
  documentUrl: string | null;
  renewedFrom: string | null;
};

export type ContractPerson = { id: string; name: string; avatarUrl: string | null; archived: boolean };

export const RENEWAL_OPTIONS = [
  { value: "auto", label: "Verlängert sich automatisch" },
  { value: "manual", label: "Verlängerung nach Vereinbarung" },
  { value: "none", label: "Verlängert sich nicht" },
];

/** Whole months from start to the day after end, when the contract is a whole number of months. */
function termOf(c: Contract): number | null {
  if (c.renewalTermMonths) return c.renewalTermMonths;
  if (!c.endsOn) return null;
  const next = addDaysTo(c.endsOn, 1);
  if (next.slice(8) !== c.startsOn.slice(8)) return null;
  const months = (Number(next.slice(0, 4)) - Number(c.startsOn.slice(0, 4))) * 12 + Number(next.slice(5, 7)) - Number(c.startsOn.slice(5, 7));
  return months > 0 ? months : null;
}

function initial(mode: "new" | "edit" | "renew", base: Contract | null, today: string): ContractInput {
  if (mode === "edit" && base) {
    return {
      startsOn: base.startsOn,
      endsOn: base.endsOn ?? "",
      renewal: base.renewal,
      renewalTermMonths: base.renewalTermMonths ? String(base.renewalTermMonths) : "12",
      noticeDays: String(base.noticeDays),
      ownerMemberId: base.ownerMemberId,
      notes: base.notes,
      documentUrl: base.documentUrl ?? "",
    };
  }
  if (mode === "renew" && base) {
    const start = base.endsOn ? renewalStart(base.endsOn) : today;
    const term = termOf(base) ?? 12;
    return {
      startsOn: start,
      endsOn: contractEnd(start, term),
      renewal: base.renewal === "none" ? "manual" : base.renewal,
      renewalTermMonths: String(term),
      noticeDays: String(base.noticeDays),
      ownerMemberId: base.ownerMemberId,
      notes: "",
      documentUrl: "",
    };
  }
  const start = `${today.slice(0, 7)}-01`;
  return {
    startsOn: start,
    endsOn: contractEnd(start, 12),
    renewal: "manual",
    renewalTermMonths: "12",
    noticeDays: "30",
    ownerMemberId: null,
    notes: "",
    documentUrl: "",
  };
}

/** Add, edit or renew a project's contract. */
export function ContractDialog({
  slug,
  projectId,
  mode,
  base,
  people,
  today,
  onClose,
}: {
  slug: string;
  projectId: string;
  mode: "new" | "edit" | "renew";
  base: Contract | null;
  people: ContractPerson[];
  today: string;
  onClose: () => void;
}) {
  const { run, pending } = useRun();
  const [form, setForm] = useState<ContractInput>(() => initial(mode, base, today));
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof ContractInput>(key: K, value: ContractInput[K]) => setForm((f) => ({ ...f, [key]: value }));
  const owner = people.find((p) => p.id === form.ownerMemberId) ?? null;
  const title = mode === "edit" ? "Vertrag bearbeiten" : mode === "renew" ? "Vertrag verlängern" : "Vertrag hinzufügen";
  const action = mode === "edit" ? "Vertrag speichern" : mode === "renew" ? "Verlängern" : "Vertrag hinzufügen";

  function save() {
    setError(null);
    run(
      () =>
        mode === "renew" && base
          ? renewContract(slug, base.id, form)
          : saveContract(slug, projectId, form, mode === "edit" && base ? base.id : undefined),
      {
        success: mode === "edit" ? "Vertrag gespeichert." : mode === "renew" ? "Vertrag verlängert." : "Vertrag hinzugefügt.",
        onOk: onClose,
        onError: setError,
      },
    );
  }

  // The end date follows the start and the term while it matches the computed one.
  function setTermOrStart(next: Partial<ContractInput>) {
    setForm((f) => {
      const merged = { ...f, ...next };
      const term = Number(f.renewalTermMonths);
      const computed = /^\d{4}-\d{2}-\d{2}$/.test(f.startsOn) && term > 0 ? contractEnd(f.startsOn, term) : null;
      const newTerm = Number(merged.renewalTermMonths);
      if ((f.endsOn === "" || f.endsOn === computed) && /^\d{4}-\d{2}-\d{2}$/.test(merged.startsOn) && newTerm > 0 && newTerm <= 120) {
        merged.endsOn = contractEnd(merged.startsOn, newTerm);
      }
      return merged;
    });
  }

  const deadline =
    form.endsOn && /^\d+$/.test(form.noticeDays) && /^\d{4}-\d{2}-\d{2}$/.test(form.endsOn)
      ? addDaysTo(form.endsOn, -Number(form.noticeDays))
      : null;

  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      description={
        mode === "renew" && base?.endsOn
          ? `Der nächste Vertrag beginnt am Tag nach dem Ende des aktuellen Vertrags, am ${longDate(renewalStart(base.endsOn))}.`
          : undefined
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Abbrechen
          </Button>
          <Button variant="primary" type="submit" form="contract-form" loading={pending}>
            {action}
          </Button>
        </>
      }
    >
      <form
        id="contract-form"
        className={manage.form}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className={manage.formRow}>
          <Field label="Startdatum">
            <Input type="date" value={form.startsOn} onChange={(e) => setTermOrStart({ startsOn: e.target.value })} data-autofocus />
          </Field>
          <Field label="Enddatum" hint={form.renewal === "auto" ? undefined : "Leer lassen, wenn es kein Enddatum gibt."}>
            <Input type="date" value={form.endsOn} onChange={(e) => set("endsOn", e.target.value)} />
          </Field>
        </div>
        <div className={manage.formRow}>
          <Field label="Verlängerung">
            <Select value={form.renewal} onChange={(e) => set("renewal", e.target.value as Renewal)} options={RENEWAL_OPTIONS} />
          </Field>
          {form.renewal === "auto" ? (
            <Field label="Verlängerungsdauer" hint="In Monaten.">
              <Input value={form.renewalTermMonths} onChange={(e) => setTermOrStart({ renewalTermMonths: e.target.value })} inputMode="numeric" />
            </Field>
          ) : null}
        </div>
        <Field
          label="Kündigungsfrist"
          hint={
            deadline
              ? `Tage vor dem Enddatum. Kündigung fällig bis ${longDate(deadline)}${daysUntil(today, deadline) >= 0 ? `, in ${daysUntil(today, deadline)} Tagen` : ""}.`
              : "Tage vor dem Enddatum."
          }
        >
          <Input value={form.noticeDays} onChange={(e) => set("noticeDays", e.target.value)} inputMode="numeric" style={{ maxWidth: 120 }} />
        </Field>
        <Field label="Verantwortliche Person" hint="Erhält die Hinweise zu diesem Vertrag zusammen mit Inhabern und Administratoren.">
          <Select
            value={form.ownerMemberId ?? ""}
            onChange={(e) => set("ownerMemberId", e.target.value || null)}
            leading={owner ? <Avatar name={owner.name} src={owner.avatarUrl} size={20} /> : undefined}
            options={[
              { value: "", label: "Niemand" },
              ...people.filter((p) => !p.archived || p.id === form.ownerMemberId).map((p) => ({ value: p.id, label: p.name })),
            ]}
          />
        </Field>
        <Field label="Unterzeichnete Vereinbarung" hint="Optional. Ein https:// Link.">
          <Input type="url" value={form.documentUrl} onChange={(e) => set("documentUrl", e.target.value)} placeholder="https://" />
        </Field>
        <Field label="Notizen">
          <Textarea value={form.notes} onChange={(e) => set("notes", e.target.value)} rows={3} />
        </Field>
        <FormError error={error} />
      </form>
    </Dialog>
  );
}

/** End the current contract on a date. */
export function EndContractDialog({
  slug,
  contract,
  today,
  onClose,
}: {
  slug: string;
  contract: Contract;
  today: string;
  onClose: () => void;
}) {
  const { run, pending } = useRun();
  const [endsOn, setEndsOn] = useState(contract.endsOn && contract.endsOn < today ? contract.endsOn : today < contract.startsOn ? contract.startsOn : today);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog
      open
      width="sm"
      onClose={onClose}
      title="Vertrag beenden"
      description="Der Vertrag endet an diesem Datum und verlängert sich nicht."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Abbrechen
          </Button>
          <Button variant="danger" type="submit" form="end-contract-form" loading={pending}>
            Vertrag beenden
          </Button>
        </>
      }
    >
      <form
        id="end-contract-form"
        className={manage.form}
        onSubmit={(e) => {
          e.preventDefault();
          setError(null);
          run(() => endContract(slug, contract.id, endsOn), { success: "Vertrag beendet.", onOk: onClose, onError: setError });
        }}
      >
        <Field label="Letzter Tag">
          <Input type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} data-autofocus />
        </Field>
        <FormError error={error} />
      </form>
    </Dialog>
  );
}
