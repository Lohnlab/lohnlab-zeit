"use client";

import { useState } from "react";
import type { MeetingKind } from "@/domain/gcal/meeting";
import { IconMapPin, IconRoute } from "@/ui/icons";
import styles from "./calendar.module.css";

const LOGO_DOMAIN: Partial<Record<MeetingKind, string>> = {
  zoom: "zoom.us",
  webex: "webex.com",
};

/**
 * The mark in front of a calendar event. Zoom and Webex come from logo.dev, because those
 * domains are the product. Teams and Meet do not: logo.dev returns the Microsoft and Google
 * company marks there, so those two are drawn here.
 */
export function MeetingMark({ kind, size = 14 }: { kind: MeetingKind; size?: number }) {
  const domain = LOGO_DOMAIN[kind];
  const token = process.env.NEXT_PUBLIC_LOGODEV_TOKEN;
  const [failed, setFailed] = useState(false);
  if (domain && token && !failed) {
    const src = `https://img.logo.dev/${domain}?token=${encodeURIComponent(token)}&size=64&format=png&fallback=404`;
    return <img src={src} alt="" width={size} height={size} className={styles.meetingLogo} onError={() => setFailed(true)} />;
  }
  if (kind === "teams") return <TeamsMark size={size} />;
  if (kind === "meet") return <MeetMark size={size} />;
  if (kind === "zoom") return <ZoomMark size={size} />;
  if (kind === "webex") return <WebexMark size={size} />;
  if (kind === "travel") return <IconRoute size={size} className={styles.meetingGlyph} />;
  return <IconMapPin size={size} className={styles.meetingGlyph} />;
}

function TeamsMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" focusable="false" className={styles.meetingMark}>
      <rect width="16" height="16" rx="3.5" fill="#5B5FC7" />
      <circle cx="11.15" cy="4.55" r="1.15" fill="#fff" />
      <path d="M9.55 6.15h3.05c.45 0 .8.35.8.85v1.7c0 .5-.35.9-.8.9h-.35" fill="#fff" />
      <circle cx="6.15" cy="5.45" r="1.7" fill="#fff" />
      <path d="M2.85 12.55c.25-2.05 1.55-3.15 3.3-3.15s3.05 1.1 3.3 3.15c.05.25-.15.45-.4.45H3.25c-.25 0-.45-.2-.4-.45z" fill="#fff" />
    </svg>
  );
}

function MeetMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" focusable="false" className={styles.meetingMark}>
      <rect width="16" height="16" rx="3.5" fill="#00832D" />
      <rect x="2.1" y="4.7" width="7.1" height="6.6" rx="1.2" fill="#fff" />
      <path d="M9.8 6.35 13.7 4.35v7.3L9.8 9.65z" fill="#fff" />
    </svg>
  );
}

function ZoomMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" focusable="false" className={styles.meetingMark}>
      <rect width="16" height="16" rx="3.5" fill="#0B5CFF" />
      <rect x="2.2" y="4.8" width="7" height="6.4" rx="1.3" fill="#fff" />
      <path d="M9.8 6.5 13.6 4.6v6.8L9.8 9.5z" fill="#fff" />
    </svg>
  );
}

function WebexMark({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" focusable="false" className={styles.meetingMark}>
      <rect width="16" height="16" rx="3.5" fill="#07C1E4" />
      <path d="M4 10.2c1.2-2.4 2.6-3.6 4-3.6 1.5 0 2.2 1.2 3.2 3.2" fill="none" stroke="#04324A" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M4.8 6.2c1.1 2.2 2.3 3.3 3.6 3.3 1.2 0 1.9-1 2.8-2.8" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}
