"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Role } from "@/lib/session";
import styles from "../reports.module.css";

const REPORTS: { key: string; label: string; manager: boolean; admin?: boolean }[] = [
  { key: "retainers", label: "Retainer", manager: true },
  // Fixed-fee and hourly projects against their hours budgets.
  { key: "projects", label: "Projekte", manager: true },
  { key: "renewals", label: "Verlängerungen", manager: true },
  { key: "time", label: "Zeit", manager: false },
  { key: "capacity", label: "Kapazität", manager: false },
  { key: "efficiency", label: "Effizienz", manager: true },
  // Expected hours from open Asana tasks: owner, admin, and managers for their projects.
  { key: "forecast", label: "Prognose", manager: true },
  // A member opens Trends on Team health, their own row.
  { key: "trends", label: "Trends", manager: false },
  // Amounts billed per project and month: owner and admin.
  { key: "billing", label: "Abrechnung", manager: true, admin: true },
];

// Expenses by person, project, category or client: owner, admin and managers, while the Expenses
// module is on. Kept out of REPORTS so reportsFor and the list with the module off stay as they were.
const EXPENSES_REPORT = { key: "expenses", label: "Ausgaben" };
// Invoiced, collected and outstanding: owner and admin, while the Invoices module is on.
const INVOICES_REPORT = { key: "invoices", label: "Rechnungen" };

/** Which reports a role opens: a member opens Time, Capacity and Trends (their own row). */
export function reportsFor(role: Role): string[] {
  return REPORTS.filter((r) => (!r.manager || role !== "member") && (!r.admin || role === "owner" || role === "admin")).map((r) => r.key);
}

/** The reports' sub-navigation: a segmented row of links, the current one raised (Trends included). */
export function ReportNav({ slug, role, expenses = false, invoices = false }: { slug: string; role: Role; expenses?: boolean; invoices?: boolean }) {
  const pathname = usePathname();
  const allowed = reportsFor(role);
  const shown: { key: string; label: string }[] = REPORTS.filter((r) => allowed.includes(r.key));
  if (expenses && role !== "member") shown.push(EXPENSES_REPORT);
  if (invoices && (role === "owner" || role === "admin")) shown.push(INVOICES_REPORT);
  const timeAt = shown.findIndex((r) => r.key === "time");
  shown.splice(timeAt + 1, 0, { key: "usage", label: "KI-Nutzung" });
  return (
    <nav className={styles.subnav} aria-label="Berichte">
      {shown.map((r) => {
        const href = r.key === "usage" ? `/w/${slug}/time/usage` : `/w/${slug}/reports/${r.key}`;
        const current = pathname === href || pathname?.startsWith(`${href}/`);
        return (
          <Link key={r.key} href={href} className={styles.subnavLink} aria-current={current ? "page" : undefined}>
            {r.label}
          </Link>
        );
      })}
    </nav>
  );
}
