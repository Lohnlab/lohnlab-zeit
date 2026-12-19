"use client";

import Link from "next/link";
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

/** Header link to the Mac menu bar app page. Hidden off macOS. */
export function MacAppButton() {
  const mac = useSyncExternalStore(noSubscribe, isMac, () => false);
  if (!mac) return null;
  return (
    <Tooltip label="Vorteile der Mac-App ansehen, danach herunterladen." side="bottom">
      <Link className={styles.link} href="/mac-app" aria-label="Mac-App">
        <IconMonitor size={16} />
        <span className={styles.word}>Mac-App</span>
      </Link>
    </Tooltip>
  );
}
