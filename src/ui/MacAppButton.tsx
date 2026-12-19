"use client";

import { useSyncExternalStore } from "react";
import { IconMonitor } from "@/ui/icons";
import { Tooltip } from "@/ui/Tooltip";
import styles from "./ExtensionNudge.module.css";

function isMac(): boolean {
  const platform = navigator.platform ?? "";
  const ua = navigator.userAgent ?? "";
  if (/iPhone|iPad|iPod/.test(platform) || /iPhone|iPad/.test(ua)) return false;
  return /Mac/.test(platform) || /Mac OS X/.test(ua);
}

const noSubscribe = () => () => {};

/** Header download of the Mac menu bar app. Hidden off macOS. */
export function MacAppButton() {
  const mac = useSyncExternalStore(noSubscribe, isMac, () => false);
  if (!mac) return null;
  return (
    <Tooltip label="Menüleisten-App für Aktivitätsvorschläge laden." side="bottom">
      <a className={styles.link} href="/download/macos" aria-label="Mac-App">
        <IconMonitor size={16} />
        <span className={styles.word}>Mac-App</span>
      </a>
    </Tooltip>
  );
}
