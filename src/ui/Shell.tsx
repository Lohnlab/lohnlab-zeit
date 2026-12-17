"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { LOHNLAB_IMPRINT_URL, LOHNLAB_PRIVACY_URL } from "@/brand/links";
import { SourceCodeLink } from "@/brand/source";
import { Wordmark } from "@/brand/wordmark";
import { useT } from "@/i18n/client/i18n-provider";
import type { MessageKey } from "@/i18n/catalog";
import {
  IconAdd,
  IconCheck,
  IconChevronDown,
  IconChevronsUpDown,
  IconClients,
  IconDocs,
  IconEstimates,
  IconExpenses,
  IconFeatures,
  IconInvoices,
  IconMore,
  IconOpenExternal,
  IconProjects,
  IconReports,
  IconSettings,
  IconSignOut,
  IconTasks,
  IconTeam,
  IconTime,
} from "./icons";
import { brand } from "@/brand/config";
import { Avatar } from "./Avatar";
import { ColorModeSwitch } from "./ColorModeSwitch";
import { Logo } from "./Logo";
import { Tooltip } from "./Tooltip";
import styles from "./Shell.module.css";

/** The person's own list of workspaces, where they set the order and the default. */
export const WORKSPACES_PATH = "/workspaces";
/** The Create a workspace screen. */
export const NEW_WORKSPACE_PATH = "/start";

export type ShellRole = "owner" | "admin" | "manager" | "member";
export type ShellWorkspace = { name: string; slug: string; logoUrl?: string | null };
export type ShellSection = "time" | "expenses" | "invoices" | "estimates" | "reports" | "projects" | "clients" | "tasks" | "team" | "settings";

/** The sections of optional modules; shown only when listed in ShellProps.modules. */
export type ModuleSection = "expenses" | "invoices" | "estimates";

export type ShellProps = {
  workspace: ShellWorkspace;
  workspaces: ShellWorkspace[];
  /**
   * Links at the foot of the Switch workspace menu: New workspace for a person who may create one
   * on this installation, and Manage workspaces (the person's order and default) for a signed-in person.
   */
  workspaceLinks?: { create: boolean; manage: boolean };
  user: { name: string; email: string; avatarUrl?: string | null };
  role: ShellRole;
  /** Shown in the middle of the top bar. The running timer goes here. */
  timer?: ReactNode;
  /** The timer's item at the end of the phone bottom bar, drawn with the bar's item class. */
  timerBottom?: (itemClassName: string) => ReactNode;
  /** Controls placed before the account menu, such as the assistant button. */
  topEndExtra?: ReactNode;
  /** Personal settings in the account menu, above Sign out, drawn with the menu's item class. */
  accountItems?: (itemClassName: string) => ReactNode;
  /** A panel docked on the right of the content (the assistant), shown when asideOpen. */
  aside?: ReactNode;
  asideOpen?: boolean;
  /** Overrides the section matched from the URL. */
  current?: ShellSection;
  /** Runs in the browser just before the sign-out request, such as clearing stored conversations. */
  beforeSignOut?: () => void;
  /** Shown at the top of the content column on every screen, such as a scheduled deletion. */
  banner?: ReactNode;
  /**
   * The optional modules' sections this person sees (the module is on and their role may open
   * it). Without any, the navigation is exactly the app's base list.
   */
  modules?: ModuleSection[];
  /** Server action or URL for Sign out. Defaults to a POST to /auth/sign-out. */
  signOutAction?: string | ((formData: FormData) => void | Promise<void>);
  /** Leaves Sign out out of the account menu (the public demo, where leaving is signing out). */
  hideSignOut?: boolean;
  children: ReactNode;
};

/** The documentation the Docs menu opens, in a new tab. */
export const DOCS_LINKS: { labelKey: MessageKey; href: string }[] = [
  { labelKey: "nav.guides", href: "/docs" },
  { labelKey: "nav.apiReference", href: "/docs/api" },
];

type NavItem = { section: ShellSection; labelKey: MessageKey; icon: ReactNode; minRole: ShellRole; module?: true };

const RANK: Record<ShellRole, number> = { member: 0, manager: 1, admin: 2, owner: 3 };

const NAV: NavItem[] = [
  { section: "time", labelKey: "nav.time", icon: <IconTime className={styles.icon} />, minRole: "member" },
  { section: "reports", labelKey: "nav.reports", icon: <IconReports className={styles.icon} />, minRole: "member" },
  { section: "projects", labelKey: "nav.projects", icon: <IconProjects className={styles.icon} />, minRole: "member" },
  { section: "clients", labelKey: "nav.clients", icon: <IconClients className={styles.icon} />, minRole: "manager" },
  { section: "tasks", labelKey: "nav.tasks", icon: <IconTasks className={styles.icon} />, minRole: "manager" },
  { section: "team", labelKey: "nav.team", icon: <IconTeam className={styles.icon} />, minRole: "manager" },
  // Optional modules, grouped under "Other Features" after Team.
  { section: "expenses", labelKey: "nav.expenses", icon: <IconExpenses className={styles.icon} />, minRole: "member", module: true },
  { section: "invoices", labelKey: "nav.invoices", icon: <IconInvoices className={styles.icon} />, minRole: "member", module: true },
  { section: "estimates", labelKey: "nav.estimates", icon: <IconEstimates className={styles.icon} />, minRole: "member", module: true },
  { section: "settings", labelKey: "nav.settings", icon: <IconSettings className={styles.icon} />, minRole: "manager" },
];

export function navItemsFor(role: ShellRole, modules: ModuleSection[] = []): ShellSection[] {
  return NAV.filter((i) => RANK[role] >= RANK[i.minRole] && (!i.module || modules.includes(i.section as ModuleSection))).map((i) => i.section);
}

/** The label of the group that holds the optional modules' sections (German source). */
export const FEATURES_LABEL = "Weitere Funktionen";

/**
 * The entries of the "Other Features" group: the modules this person sees and, for owners and
 * admins, the modules that are off, which link to Settings where they are turned on. Empty means
 * the group is not drawn.
 */
export function featureItemsFor(role: ShellRole, modules: ModuleSection[] = []): { section: ModuleSection; on: boolean }[] {
  const all = NAV.filter((i) => i.module).map((i) => i.section as ModuleSection);
  const canTurnOn = RANK[role] >= RANK.admin;
  return all.filter((s) => modules.includes(s) || canTurnOn).map((s) => ({ section: s, on: modules.includes(s) }));
}

/**
 * The phone bottom bar: the whole list while no module adds to it (as before modules existed);
 * with a module's section, the first four and a More menu for the rest.
 */
export function bottomItemsFor(sections: ShellSection[], modules: ModuleSection[] = []): { bar: ShellSection[]; more: ShellSection[] } {
  if (modules.length === 0 || sections.length <= 5) return { bar: sections, more: [] };
  return { bar: sections.slice(0, 4), more: sections.slice(4) };
}

export function Shell({
  workspace,
  workspaces,
  workspaceLinks,
  user,
  role,
  timer,
  timerBottom,
  topEndExtra,
  accountItems,
  aside,
  asideOpen = false,
  current,
  signOutAction = "/auth/sign-out",
  beforeSignOut,
  banner,
  modules = [],
  hideSignOut = false,
  children,
}: ShellProps) {
  const t = useT();
  const pathname = usePathname();
  const base = `/w/${workspace.slug}`;
  const visible = navItemsFor(role, modules);
  const items = NAV.filter((i) => visible.includes(i.section));
  const bottom = bottomItemsFor(visible, modules);
  const active =
    current ?? items.find((i) => pathname === `${base}/${i.section}` || pathname?.startsWith(`${base}/${i.section}/`))?.section;
  const features = featureItemsFor(role, modules);
  const mainItems = items.filter((i) => !i.module);
  const featureAfter = mainItems.filter((i) => i.section !== "settings").at(-1)?.section;
  const activeIsFeature = features.some((f) => f.section === active);
  const [featuresOpen, setFeaturesOpen] = useState(false);
  const featuresId = useId();
  const featuresShown = featuresOpen || activeIsFeature;
  const labelOf = (item: NavItem) => t(item.labelKey);
  const group = features.length ? (
    <li key="features">
      <button
        type="button"
        className={styles.navLink}
        data-group=""
        aria-expanded={featuresShown}
        aria-controls={featuresId}
        onClick={() => setFeaturesOpen(!featuresShown)}
      >
        <IconFeatures className={styles.icon} />
        <span>{t("nav.otherFeatures")}</span>
        <IconChevronDown className={styles.groupChevron} />
      </button>
      <ul id={featuresId} className={styles.navSub} hidden={!featuresShown}>
        {features.map((f) => {
          const item = NAV.find((i) => i.section === f.section)!;
          return (
            <li key={f.section}>
              <Link
                href={f.on ? `${base}/${f.section}` : `${base}/settings#modules`}
                className={styles.navLink}
                aria-current={f.on && active === f.section ? "page" : undefined}
                aria-label={f.on ? undefined : `${labelOf(item)}, aus. In den Einstellungen einschalten`}
              >
                {item.icon}
                <span>{labelOf(item)}</span>
                {f.on ? null : <span className={styles.offTag}>Aus</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </li>
  ) : null;

  return (
    <div className={styles.app} data-aside={aside && asideOpen ? "" : undefined}>
      <div className={styles.ground} aria-hidden="true">
        <span className={styles.shapeA} />
        <span className={styles.shapeB} />
      </div>

      <header className={styles.topBar}>
        <div className={styles.topStart}>
          <Link href={`${base}/time`} className={styles.brand} aria-label={`${brand.name}, ${t("nav.time")}`}>
            <Wordmark height={32} label={false} />
          </Link>
          <span className={styles.divider} aria-hidden="true" />
          <Menu
            align="start"
            label={t("nav.switchWorkspace")}
            triggerClass={styles.switcher}
            trigger={
              <>
                <Logo name={workspace.name} colorKey={workspace.slug} src={workspace.logoUrl} size={20} />
                <span className={styles.workspaceName}>{workspace.name}</span>
                <IconChevronsUpDown className={styles.chevron} />
              </>
            }
          >
            <div className={styles.menuHeading}>Arbeitsbereiche</div>
            {workspaces.map((w) => (
              <Link
                key={w.slug}
                href={`/w/${w.slug}/time`}
                role="menuitemradio"
                aria-checked={w.slug === workspace.slug}
                className={styles.menuItem}
              >
                <Logo name={w.name} colorKey={w.slug} src={w.logoUrl} size={20} />
                <span className={styles.menuLabel}>{w.name}</span>
                {w.slug === workspace.slug ? <IconCheck className={styles.check} /> : null}
              </Link>
            ))}
            {workspaceLinks?.create || workspaceLinks?.manage ? <div className={styles.menuDivider} role="separator" /> : null}
            {workspaceLinks?.create ? (
              <Link href={NEW_WORKSPACE_PATH} role="menuitem" className={styles.menuItem}>
                <IconAdd size={16} className={styles.menuIcon} />
                <span className={styles.menuLabel}>{t("nav.newWorkspace")}</span>
              </Link>
            ) : null}
            {workspaceLinks?.manage ? (
              <Link href={WORKSPACES_PATH} role="menuitem" className={styles.menuItem}>
                <IconSettings size={16} className={styles.menuIcon} />
                <span className={styles.menuLabel}>{t("nav.manageWorkspaces")}</span>
              </Link>
            ) : null}
          </Menu>
        </div>

        {timer ? <div className={styles.timer}>{timer}</div> : null}

        <div className={styles.topEnd}>
          {topEndExtra}
          <div className={styles.docsTop}>
            <DocsMenu align="end" iconOnly />
          </div>
          <Menu
            align="end"
            label="Konto"
            triggerClass={styles.accountButton}
            trigger={<Avatar name={user.name} src={user.avatarUrl} size={24} className={styles.avatar} />}
          >
            <div className={styles.menuIdentity}>
              <Avatar name={user.name} src={user.avatarUrl} size={32} />
              <span className={styles.menuWho}>
                <span className={styles.menuName}>{user.name}</span>
                <span className={styles.menuEmail}>{user.email}</span>
              </span>
            </div>
            <ColorModeSwitch />
            {accountItems ? accountItems(styles.menuItem) : null}
            {hideSignOut ? null : (
              <form action={signOutAction} method={typeof signOutAction === "string" ? "post" : undefined} onSubmit={() => beforeSignOut?.()}>
                <button type="submit" role="menuitem" className={styles.menuItem}>
                  <IconSignOut size={16} className={styles.menuIcon} />
                  <span className={styles.menuLabel}>{t("nav.signOut")}</span>
                </button>
              </form>
            )}
            <div className={styles.menuDivider} role="separator" />
            <nav className={styles.menuLegal} aria-label="Rechtliches">
              <a href={LOHNLAB_PRIVACY_URL} target="_blank" rel="noopener noreferrer">
                Datenschutz
              </a>
              <a href={LOHNLAB_IMPRINT_URL} target="_blank" rel="noopener noreferrer">
                Impressum
              </a>
              <SourceCodeLink />
            </nav>
          </Menu>
        </div>
      </header>

      <nav className={styles.nav} aria-label={t("nav.mainNavigation")}>
        <ul className={styles.navList}>
          {mainItems.flatMap((item) => [
            <li key={item.section}>
              <Link
                href={`${base}/${item.section}`}
                className={styles.navLink}
                aria-current={active === item.section ? "page" : undefined}
              >
                {item.icon}
                <span>{labelOf(item)}</span>
              </Link>
            </li>,
            item.section === featureAfter ? group : null,
          ])}
        </ul>
        <div className={styles.navFoot}>
          <DocsMenu align="start" up />
        </div>
      </nav>

      <main className={styles.main}>
        <div className={styles.content}>
          {banner}
          {children}
        </div>
      </main>

      {aside && asideOpen ? <div className={styles.aside}>{aside}</div> : null}

      <nav className={styles.bottomBar} aria-label={t("nav.mainNavigation")}>
        {items.filter((i) => bottom.bar.includes(i.section)).map((item) => (
          <Link
            key={item.section}
            href={`${base}/${item.section}`}
            className={styles.bottomLink}
            aria-current={active === item.section ? "page" : undefined}
          >
            {item.icon}
            <span>{labelOf(item)}</span>
          </Link>
        ))}
        {bottom.more.length ? (
          <Menu
            align="end"
            up
            label="Mehr"
            triggerClass={styles.bottomLink}
            trigger={
              <>
                <IconMore className={styles.icon} />
                <span>Mehr</span>
              </>
            }
          >
            {items
              .filter((i) => bottom.more.includes(i.section))
              .flatMap((item, index, list) => [
                item.module && !list[index - 1]?.module ? (
                  <div key="features-heading" className={styles.menuHeading}>
                    {t("nav.otherFeatures")}
                  </div>
                ) : null,
                <Link
                  key={item.section}
                  href={`${base}/${item.section}`}
                  role="menuitem"
                  className={styles.menuItem}
                  aria-current={active === item.section ? "page" : undefined}
                >
                  {item.icon}
                  <span className={styles.menuLabel}>{labelOf(item)}</span>
                </Link>,
              ])}
          </Menu>
        ) : null}
        {timerBottom ? timerBottom(styles.bottomLink) : null}
      </nav>
    </div>
  );
}

/** Docs: the guides and the API docs, at the foot of the navigation and, on phones, in the top bar. */
function DocsMenu({ align, up = false, iconOnly = false }: { align: "start" | "end"; up?: boolean; iconOnly?: boolean }) {
  const t = useT();
  return (
    <Menu
      align={align}
      up={up}
      label={t("nav.docs")}
      tooltip={iconOnly}
      triggerClass={iconOnly ? styles.docsIconButton : styles.navLink}
      trigger={
        <>
          <IconDocs className={styles.icon} />
          {iconOnly ? null : <span>{t("nav.docs")}</span>}
        </>
      }
    >
      {DOCS_LINKS.map((d) => (
        <a key={d.href} href={d.href} target="_blank" rel="noopener" role="menuitem" className={styles.menuItem} aria-label={`${t(d.labelKey)}, öffnet in neuem Tab`}>
          <span className={styles.menuLabel}>{t(d.labelKey)}</span>
          <IconOpenExternal className={styles.menuIcon} />
        </a>
      ))}
    </Menu>
  );
}

function Menu({
  label,
  trigger,
  triggerClass,
  align,
  up = false,
  tooltip = false,
  children,
}: {
  label: string;
  trigger: ReactNode;
  triggerClass: string;
  align: "start" | "end";
  /** Opens above the trigger, for the phone bottom bar. */
  up?: boolean;
  /** Shows the label as a tooltip, for an icon-only trigger. */
  tooltip?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const items = () => Array.from(rootRef.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? []);
    items()[0]?.focus();
    function onPointer(e: PointerEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
        return;
      }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      const list = items();
      const index = list.indexOf(document.activeElement as HTMLElement);
      const next = (index + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length;
      list[next]?.focus();
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const button = (
    <button
      ref={buttonRef}
      type="button"
      className={triggerClass}
      aria-haspopup="menu"
      aria-expanded={open}
      aria-controls={open ? menuId : undefined}
      aria-label={label}
      onClick={() => setOpen((o) => !o)}
    >
      {trigger}
    </button>
  );
  return (
    <div className={styles.menuRoot} ref={rootRef}>
      {tooltip ? (
        <Tooltip label={label} side="bottom" hidden={open}>
          {button}
        </Tooltip>
      ) : (
        button
      )}
      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          className={`${styles.menu} ${align === "end" ? styles.menuEnd : ""} ${up ? styles.menuUp : ""} glass-menu`}
          onClick={(e) => {
            const target = e.target as HTMLElement;
            // Submit-Buttons müssen im Formular bleiben, sonst bricht Abmelden ab.
            if (target.closest("form")) return;
            if (target.closest('[role^="menuitem"]')) setOpen(false);
          }}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}
