"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  ViewTransition,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { LOHNLAB_IMPRINT_URL, LOHNLAB_PRIVACY_URL } from "@/brand/links";
import { SourceCodeLink } from "@/brand/source";
import { Wordmark } from "@/brand/wordmark";
import { HeaderSlotAnchor } from "@/ui/HeaderSlot";
import { useT } from "@/i18n/client/i18n-provider";
import type { MessageKey } from "@/i18n/catalog";
import {
  IconAdd,
  IconCheck,
  IconChevronsUpDown,
  IconClients,
  IconDocs,
  IconEstimates,
  IconExpenses,
  IconInvoices,
  IconMore,
  IconOpenExternal,
  IconPin,
  IconPinOff,
  IconProjects,
  IconReports,
  IconConnect,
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
export type ShellSection = "time" | "expenses" | "invoices" | "estimates" | "reports" | "projects" | "clients" | "tasks" | "team" | "connectors" | "settings";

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
  { section: "connectors", labelKey: "nav.connectors", icon: <IconConnect className={styles.icon} />, minRole: "member" },
  // Optional modules, grouped under "Other Features" after Team.
  { section: "expenses", labelKey: "nav.expenses", icon: <IconExpenses className={styles.icon} />, minRole: "member", module: true },
  { section: "invoices", labelKey: "nav.invoices", icon: <IconInvoices className={styles.icon} />, minRole: "member", module: true },
  { section: "estimates", labelKey: "nav.estimates", icon: <IconEstimates className={styles.icon} />, minRole: "member", module: true },
  { section: "settings", labelKey: "nav.settings", icon: <IconSettings className={styles.icon} />, minRole: "manager" },
];

export function navItemsFor(role: ShellRole, modules: ModuleSection[] = []): ShellSection[] {
  return NAV.filter((i) => RANK[role] >= RANK[i.minRole] && (!i.module || modules.includes(i.section as ModuleSection))).map((i) => i.section);
}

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
 * The phone bottom bar: the whole list while it still fits; otherwise the first four and a
 * More menu for the rest. Konnektoren sits in that list for every role, so a full owner bar overflows.
 */
export function bottomItemsFor(sections: ShellSection[]): { bar: ShellSection[]; more: ShellSection[] } {
  if (sections.length <= 5) return { bar: sections, more: [] };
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
  const bottom = bottomItemsFor(visible);
  const active =
    current ?? items.find((i) => pathname === `${base}/${i.section}` || pathname?.startsWith(`${base}/${i.section}/`))?.section;
  const features = featureItemsFor(role, modules);
  const mainItems = items.filter((i) => !i.module);
  const featureAfter = mainItems.filter((i) => i.section !== "settings").at(-1)?.section;
  const moreActive = Boolean(active && bottom.more.includes(active));
  const phoneNav = usePhoneNav();
  const navLayout = useNavLayout(phoneNav);
  const navListRef = useRef<HTMLUListElement>(null);
  const bottomBarRef = useRef<HTMLElement>(null);
  const navPill = useSlidingPill(navListRef, active, !phoneNav, navLayout.expanded);
  const bottomPill = useSlidingPill(bottomBarRef, active, phoneNav);
  const labelOf = (item: NavItem) => t(item.labelKey);
  const featureLinks = features.map((f) => {
    const item = NAV.find((i) => i.section === f.section)!;
    const on = f.on && active === f.section;
    const label = labelOf(item);
    return (
      <li key={f.section}>
        <NavItemLink
          href={f.on ? `${base}/${f.section}` : `${base}/settings#modules`}
          label={label}
          current={on}
          collapsed={!navLayout.expanded}
          ariaLabel={f.on ? undefined : `${label}, aus. In den Einstellungen einschalten`}
        >
          {item.icon}
          <span className={styles.navLabel}>{label}</span>
          {f.on ? null : <span className={styles.offTag}>Aus</span>}
        </NavItemLink>
      </li>
    );
  });

  const pinLabel = navLayout.pinned ? "Menü lösen" : "Menü fixieren";

  // Touch has no mouseleave: a tap outside the overlay closes the hover-expanded rail.
  useEffect(() => {
    if (navLayout.pinned || !navLayout.expanded || phoneNav) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (target?.closest(`.${styles.nav}`)) return;
      navLayout.hoverClose();
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [navLayout.pinned, navLayout.expanded, navLayout.hoverClose, phoneNav]);

  return (
    <div
      className={styles.app}
      data-aside={aside && asideOpen ? "" : undefined}
      data-nav-expanded={navLayout.expanded ? "" : undefined}
      data-nav-pinned={navLayout.pinned ? "" : undefined}
      data-nav-overlay={navLayout.expanded && !navLayout.pinned ? "" : undefined}
      data-nav-animate={navLayout.animate ? "" : undefined}
      style={
        {
          "--nav-reserved": `${navLayout.reservedWidth}px`,
          "--nav-current": `${navLayout.width}px`,
        } as CSSProperties
      }
    >
      <div className={styles.ground} aria-hidden="true">
        <span className={styles.shapeA} />
        <span className={styles.shapeB} />
      </div>

      <header className={styles.topBar} style={{ viewTransitionName: "shell-top" }}>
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
          <HeaderSlotAnchor className={styles.personSlot} />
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

      <div className={styles.navSlot}>
        <nav
          className={styles.nav}
          aria-label={t("nav.mainNavigation")}
          onMouseEnter={navLayout.hoverOpen}
          onMouseLeave={navLayout.hoverClose}
        >
          <ul className={styles.navList} ref={navListRef}>
            <SlidingPill state={navPill} />
            {mainItems.flatMap((item) => {
              const label = labelOf(item);
              const current = active === item.section;
              return [
                <li key={item.section}>
                  <NavItemLink
                    href={`${base}/${item.section}`}
                    label={label}
                    current={current}
                    collapsed={!navLayout.expanded}
                  >
                    {item.icon}
                    <span className={styles.navLabel}>{label}</span>
                  </NavItemLink>
                </li>,
                item.section === featureAfter ? featureLinks : null,
              ];
            })}
          </ul>
          <div className={styles.navFoot}>
            <DocsMenu align="start" up iconOnly={!navLayout.expanded} />
            {navLayout.expanded ? (
              <button
                type="button"
                className={styles.pinButton}
                aria-label={pinLabel}
                aria-pressed={navLayout.pinned}
                title={pinLabel}
                onClick={navLayout.togglePinned}
              >
                {navLayout.pinned ? <IconPinOff /> : <IconPin />}
              </button>
            ) : null}
          </div>
        </nav>
      </div>

      <main className={styles.main}>
        <div className={styles.content}>
          <ViewTransition
            key={active ?? pathname ?? "content"}
            name="workspace-content"
            share="page-fade"
            enter="page-fade"
            exit="page-fade"
            default="none"
          >
            <div className={styles.page}>
              {banner}
              {children}
            </div>
          </ViewTransition>
        </div>
      </main>

      {aside && asideOpen ? (
        <div className={styles.aside} style={{ viewTransitionName: "shell-aside" }}>
          {aside}
        </div>
      ) : null}

      <nav ref={bottomBarRef} className={styles.bottomBar} aria-label={t("nav.mainNavigation")}>
        <SlidingPill state={bottomPill} />
        {items.filter((i) => bottom.bar.includes(i.section)).map((item) => (
          <Link
            key={item.section}
            href={`${base}/${item.section}`}
            className={styles.bottomLink}
            aria-current={active === item.section ? "page" : undefined}
            data-nav-active={active === item.section ? "" : undefined}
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
            triggerCurrent={moreActive}
            trigger={
              <>
                <IconMore className={styles.icon} />
                <span>Mehr</span>
              </>
            }
          >
            {items
              .filter((i) => bottom.more.includes(i.section))
              .flatMap((item) => [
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

type PillRect = { x: number; y: number; width: number; height: number };
type PillState = { rect: PillRect | null; animate: boolean };

/**
 * Tracks the active nav control and returns a rect for one sliding pill.
 * Enabled only for the visible nav (side list or phone bottom bar).
 */
function useSlidingPill(
  containerRef: RefObject<HTMLElement | null>,
  active: ShellSection | undefined,
  enabled: boolean,
  /** Remeasure when the side nav expands or collapses. */
  layoutKey?: boolean,
): PillState {
  const [rect, setRect] = useState<PillRect | null>(null);
  const [animate, setAnimate] = useState(false);

  const measure = useCallback(() => {
    const root = containerRef.current;
    if (!root || !enabled || !active) {
      setRect(null);
      return;
    }
    const el = root.querySelector<HTMLElement>("[data-nav-active]");
    if (!el) {
      setRect(null);
      return;
    }
    const rootBox = root.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    setRect({
      x: box.left - rootBox.left + root.scrollLeft,
      y: box.top - rootBox.top + root.scrollTop,
      width: box.width,
      height: box.height,
    });
  }, [active, containerRef, enabled]);

  useLayoutEffect(() => {
    measure();
    const id = requestAnimationFrame(() => setAnimate(true));
    const root = containerRef.current;
    if (!root || !enabled) return () => cancelAnimationFrame(id);
    const ro = new ResizeObserver(measure);
    ro.observe(root);
    for (const node of root.querySelectorAll("a, button")) ro.observe(node);
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(id);
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [active, containerRef, enabled, layoutKey, measure]);

  return { rect, animate };
}

function NavItemLink({
  href,
  label,
  current,
  collapsed,
  ariaLabel,
  children,
}: {
  href: string;
  label: string;
  current: boolean;
  collapsed: boolean;
  ariaLabel?: string;
  children: ReactNode;
}) {
  const link = (
    <Link
      href={href}
      className={styles.navLink}
      aria-current={current ? "page" : undefined}
      data-nav-active={current ? "" : undefined}
      aria-label={ariaLabel ?? (collapsed ? label : undefined)}
    >
      {children}
    </Link>
  );
  if (!collapsed) return link;
  return (
    <Tooltip label={label} side="bottom">
      {link}
    </Tooltip>
  );
}

const NAV_PIN_KEY = "lohnlab-zeit-nav-pinned-v1";
/** Icon rail only in a narrow window. A normal laptop, including a MacBook Pro, keeps the labels. */
const NAV_COMPACT_QUERY = "(min-width: 768px) and (max-width: 1279px)";
const NAV_WIDTH_EXPANDED = 216;
const NAV_WIDTH_COLLAPSED = 56;

function readNavPinned(): boolean | null {
  try {
    const stored = localStorage.getItem(NAV_PIN_KEY);
    return stored === null ? null : stored === "1";
  } catch {
    return null;
  }
}

function writeNavPinned(pinned: boolean) {
  try {
    localStorage.setItem(NAV_PIN_KEY, pinned ? "1" : "0");
  } catch {
    /* Session-only if storage is blocked. */
  }
}

/**
 * Side nav collapse, like LohnLab Cockpit: icon rail by default on compact
 * widths, expand on hover, pin to keep it open and reserve space.
 */
function useNavLayout(phoneNav: boolean) {
  const compact = useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(NAV_COMPACT_QUERY);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () => window.matchMedia(NAV_COMPACT_QUERY).matches,
    () => true,
  );
  const storedPinned = useSyncExternalStore(
    (onChange) => {
      const handler = () => onChange();
      window.addEventListener("storage", handler);
      window.addEventListener("lohnlab-nav-pin", handler);
      return () => {
        window.removeEventListener("storage", handler);
        window.removeEventListener("lohnlab-nav-pin", handler);
      };
    },
    readNavPinned,
    () => null,
  );
  const [hovered, setHovered] = useState(false);
  const [animate, setAnimate] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setAnimate(true)));
    return () => cancelAnimationFrame(id);
  }, []);

  if ((compact || phoneNav) && hovered) setHovered(false);

  const pinned = phoneNav ? false : (storedPinned ?? !compact);
  const expanded = !phoneNav && (pinned || hovered);
  const width = expanded ? NAV_WIDTH_EXPANDED : NAV_WIDTH_COLLAPSED;
  const reservedWidth = phoneNav ? 0 : pinned ? NAV_WIDTH_EXPANDED : NAV_WIDTH_COLLAPSED;

  const togglePinned = useCallback(() => {
    const next = !pinned;
    writeNavPinned(next);
    window.dispatchEvent(new Event("lohnlab-nav-pin"));
  }, [pinned]);

  const hoverOpen = useCallback(() => {
    if (!phoneNav) setHovered(true);
  }, [phoneNav]);
  const hoverClose = useCallback(() => setHovered(false), []);

  return {
    expanded,
    pinned,
    width,
    reservedWidth,
    animate: animate && !phoneNav,
    togglePinned,
    hoverOpen,
    hoverClose,
  };
}

function SlidingPill({ state }: { state: PillState }) {
  if (!state.rect) return null;
  const { x, y, width, height } = state.rect;
  const style = {
    width,
    height,
    transform: `translate3d(${x}px, ${y}px, 0)`,
    transition: state.animate
      ? "transform var(--duration-nav) var(--ease), width var(--duration-nav) var(--ease), height var(--duration-nav) var(--ease)"
      : "none",
    viewTransitionName: "shell-nav-pill",
  } satisfies CSSProperties;
  return <span className={styles.navPill} style={style} aria-hidden="true" />;
}

const phoneNavQuery = "(max-width: 767px)";
const subscribePhoneNav = (onStoreChange: () => void) => {
  const mq = window.matchMedia(phoneNavQuery);
  mq.addEventListener("change", onStoreChange);
  return () => mq.removeEventListener("change", onStoreChange);
};

/** Matches the Shell CSS phone breakpoint where the bottom bar replaces the side nav. */
function usePhoneNav() {
  return useSyncExternalStore(
    subscribePhoneNav,
    () => window.matchMedia(phoneNavQuery).matches,
    () => false,
  );
}

/** Docs: the guides and the API docs, at the foot of the navigation and, on phones, in the top bar. */
function DocsMenu({
  align,
  up = false,
  iconOnly = false,
}: {
  align: "start" | "end";
  up?: boolean;
  iconOnly?: boolean;
}) {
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
          {iconOnly ? null : <span className={styles.navLabel}>{t("nav.docs")}</span>}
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
  triggerCurrent = false,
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
  /** Marks the trigger as the current page (phone More when the section is in that menu). */
  triggerCurrent?: boolean;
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
      aria-current={triggerCurrent ? "page" : undefined}
      data-nav-active={triggerCurrent ? "" : undefined}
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
