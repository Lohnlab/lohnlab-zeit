"use client";

import { useEffect, useState } from "react";
import styles from "./ExtensionNudge.module.css";

const STORAGE_DISMISS = "lohnlab-zeit-extension-nudge-dismissed";
const STORAGE_FIRST = "lohnlab-zeit-extension-nudge-first-seen";
/** Show the nudge after this many ms of signed-in app use without the extension. */
const DELAY_MS = 3 * 60 * 1000;

function extensionInstalled(): boolean {
  if (typeof document === "undefined") return false;
  return Boolean(document.documentElement.getAttribute("data-lohnlab-zeit-extension"));
}

function storeUrl(): string | null {
  const url = process.env.NEXT_PUBLIC_CHROME_EXTENSION_STORE_URL?.trim();
  return url || null;
}

/**
 * After a few minutes in the workspace UI, suggests the Chrome extension when it is not
 * installed. Hidden once the content script marks the page, or when the person dismisses it.
 */
export function ExtensionNudge() {
  const [visible, setVisible] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    if (extensionInstalled()) {
      setInstalled(true);
      return;
    }

    const onEvent = () => {
      setInstalled(true);
      setVisible(false);
    };
    window.addEventListener("lohnlab-zeit-extension", onEvent);

    // Content script may load slightly after the page.
    const poll = window.setInterval(() => {
      if (extensionInstalled()) {
        setInstalled(true);
        setVisible(false);
        window.clearInterval(poll);
      }
    }, 1500);

    let dismissed = false;
    try {
      dismissed = window.localStorage.getItem(STORAGE_DISMISS) === "1";
    } catch {
      /* private mode */
    }
    if (dismissed) {
      window.clearInterval(poll);
      window.removeEventListener("lohnlab-zeit-extension", onEvent);
      return;
    }

    let first = 0;
    try {
      first = Number(window.localStorage.getItem(STORAGE_FIRST) || "0");
      if (!first) {
        first = Date.now();
        window.localStorage.setItem(STORAGE_FIRST, String(first));
      }
    } catch {
      first = Date.now();
    }

    const remaining = Math.max(0, DELAY_MS - (Date.now() - first));
    const showTimer = window.setTimeout(() => {
      if (!extensionInstalled()) setVisible(true);
    }, remaining);

    return () => {
      window.clearInterval(poll);
      window.clearTimeout(showTimer);
      window.removeEventListener("lohnlab-zeit-extension", onEvent);
    };
  }, []);

  if (installed || !visible) return null;

  const chromeStore = storeUrl();

  return (
    <div className={styles.banner} role="status">
      <p className={styles.text}>
        <span className={styles.strong}>Chrome-Extension für Timer auf Websites.</span>{" "}
        Starte Zeiten direkt auf der Seite, die du bearbeitest. Die Einträge landen in LohnLab Zeit.
      </p>
      <div className={styles.actions}>
        {chromeStore ? (
          <a className={styles.primary} href={chromeStore} target="_blank" rel="noopener noreferrer">
            Im Chrome Web Store öffnen
          </a>
        ) : (
          <a
            className={styles.primary}
            href="https://github.com/Lohnlab/lohnlab-zeit/tree/main/extension"
            target="_blank"
            rel="noopener noreferrer"
          >
            Extension einrichten
          </a>
        )}
        <button
          type="button"
          className={styles.secondary}
          onClick={() => {
            try {
              window.localStorage.setItem(STORAGE_DISMISS, "1");
            } catch {
              /* ignore */
            }
            setVisible(false);
          }}
        >
          Später
        </button>
      </div>
    </div>
  );
}
