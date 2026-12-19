"use client";

import { useEffect, useState } from "react";
import { IconCompass, IconPuzzle } from "@/ui/icons";
import { Tooltip } from "@/ui/Tooltip";
import styles from "./ExtensionNudge.module.css";

const STORE_FALLBACK = "https://github.com/Lohnlab/lohnlab-zeit/tree/main/extension";

/**
 * Browsers whose logo.dev domain is the product itself. Chrome, Edge and Safari are
 * omitted: those domains return Google, Microsoft and Apple.
 */
const LOGO_DOMAIN = {
  brave: "brave.com",
  opera: "opera.com",
  firefox: "firefox.com",
  vivaldi: "vivaldi.com",
  arc: "arc.net",
} as const;

type BrowserKind = keyof typeof LOGO_DOMAIN | "chrome" | "edge" | "safari" | "generic";

const LABEL: Record<BrowserKind, string> = {
  chrome: "Chrome-Erweiterung",
  edge: "Edge-Erweiterung",
  opera: "Opera-Erweiterung",
  brave: "Brave-Erweiterung",
  firefox: "Firefox-Erweiterung",
  vivaldi: "Vivaldi-Erweiterung",
  arc: "Arc-Erweiterung",
  safari: "Safari-Erweiterung",
  generic: "Browser-Erweiterung",
};

function extensionInstalled(): boolean {
  return Boolean(document.documentElement.getAttribute("data-lohnlab-zeit-extension"));
}

function storeHref(): string {
  const url = process.env.NEXT_PUBLIC_CHROME_EXTENSION_STORE_URL?.trim();
  return url || STORE_FALLBACK;
}

function detectFromUa(ua: string): BrowserKind {
  if (/Edg\//.test(ua)) return "edge";
  if (/OPR\/|Opera/.test(ua)) return "opera";
  if (/Vivaldi/.test(ua)) return "vivaldi";
  if (/Firefox\//.test(ua)) return "firefox";
  if (/Chrome\//.test(ua)) return "chrome";
  if (/Safari\//.test(ua)) return "safari";
  return "generic";
}

/**
 * One quiet header link to the timer extension, named for the browser in use.
 * Hidden once the extension's content script marks the page.
 */
export function ExtensionButton() {
  const [kind, setKind] = useState<BrowserKind | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const sync = () => setInstalled(extensionInstalled());
    sync();
    window.addEventListener("lohnlab-zeit-extension", sync);
    return () => window.removeEventListener("lohnlab-zeit-extension", sync);
  }, []);

  useEffect(() => {
    let alive = true;
    const apply = (next: BrowserKind) => {
      if (alive) setKind(next);
    };
    const next = detectFromUa(navigator.userAgent);
    const brave = (navigator as Navigator & { brave?: { isBrave?: () => Promise<boolean> } }).brave;
    if (next === "chrome" && brave?.isBrave) {
      void brave
        .isBrave()
        .then((yes) => apply(yes ? "brave" : "chrome"))
        .catch(() => apply("chrome"));
    } else if (next === "chrome" && getComputedStyle(document.documentElement).getPropertyValue("--arc-palette-background")) {
      apply("arc");
    } else {
      apply(next);
    }
    return () => {
      alive = false;
    };
  }, []);

  if (!kind || installed) return null;
  const label = LABEL[kind];
  return (
    <Tooltip label="Timer auf der Seite starten, an der du arbeitest." side="bottom">
      <a className={styles.link} href={storeHref()} target="_blank" rel="noopener noreferrer" aria-label={label}>
        <BrowserMark kind={kind} />
        <span className={styles.word}>{label}</span>
      </a>
    </Tooltip>
  );
}

function BrowserMark({ kind }: { kind: BrowserKind }) {
  const domain = kind in LOGO_DOMAIN ? LOGO_DOMAIN[kind as keyof typeof LOGO_DOMAIN] : undefined;
  const token = process.env.NEXT_PUBLIC_LOGODEV_TOKEN;
  const [failed, setFailed] = useState(false);
  if (domain && token && !failed) {
    const src = `https://img.logo.dev/${domain}?token=${encodeURIComponent(token)}&size=64&format=png&fallback=404`;
    return <img src={src} alt="" width={16} height={16} className={styles.logo} onError={() => setFailed(true)} />;
  }
  if (kind === "chrome") return <ChromeMark />;
  if (kind === "edge") return <EdgeMark />;
  if (kind === "safari") return <IconCompass size={16} />;
  return <IconPuzzle size={16} />;
}

/** logo.dev's chrome.com mark is the Google G, so the circle is drawn here. */
function ChromeMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path fill="#EA4335" d="M24 4a20 20 0 0 1 17.3 10H24z" />
      <path fill="#FBBC05" d="M41.3 14A20 20 0 0 1 24 44l-8.7-15z" />
      <path fill="#34A853" d="M24 44A20 20 0 0 1 6.7 14l8.6 15z" />
      <path fill="#4285F4" d="M6.7 14A20 20 0 0 1 24 4v15z" />
      <circle cx="24" cy="24" r="8" fill="#fff" />
      <circle cx="24" cy="24" r="5.5" fill="#4285F4" />
    </svg>
  );
}

/** logo.dev's Edge domains return the Microsoft squares, so the wave is drawn here. */
function EdgeMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <circle cx="8" cy="8" r="7" fill="#0078D7" />
      <path d="M4.2 9.5c.3-2.7 2.1-4.3 4.2-4.3 2.3 0 3.5 1.5 4.3 3" fill="none" stroke="#7FBA00" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M3.5 7.1c1.6 2.3 3 3.3 4.8 3.3 2 0 3-1.2 3.7-2.6" fill="none" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}
