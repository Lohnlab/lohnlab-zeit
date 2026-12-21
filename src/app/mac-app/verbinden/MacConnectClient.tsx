"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/ui/Button";
import styles from "../../sign-in/entry.module.css";

type Workspace = { slug: string; name: string };

type Props = {
  email: string;
  workspaces: Workspace[];
};

function callbackUrl(ticket: string): string {
  return `lohnlabzeit://auth/callback?ticket=${encodeURIComponent(ticket)}`;
}

export function MacConnectClient({ email, workspaces }: Props) {
  const [slug, setSlug] = useState(workspaces.length === 1 ? workspaces[0].slug : "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ticket, setTicket] = useState<string | null>(null);
  const started = useRef(false);

  const connect = useCallback(async (wanted = slug) => {
    setPending(true);
    setError(null);
    try {
      const res = await fetch("/api/desktop/session-connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(wanted ? { workspaceSlug: wanted } : {}),
      });
      const body = (await res.json().catch(() => ({}))) as {
        ticket?: string;
        message?: string;
        workspaces?: Workspace[];
      };
      if (res.status === 409 && body.workspaces?.length) {
        setError(body.message || "Bitte den Arbeitsbereich wählen.");
        return;
      }
      if (!res.ok || !body.ticket) {
        setError(body.message || "Die Verbindung konnte nicht hergestellt werden.");
        return;
      }
      setTicket(body.ticket);
      window.location.href = callbackUrl(body.ticket);
    } catch {
      setError("Die Verbindung konnte nicht hergestellt werden. Bitte erneut versuchen.");
    } finally {
      setPending(false);
    }
  }, [slug]);

  useEffect(() => {
    if (started.current || workspaces.length !== 1) return;
    started.current = true;
    void connect(workspaces[0].slug);
  }, [connect, workspaces]);

  if (ticket) {
    return (
      <div className={styles.card}>
        <p>Die Mac-App ist verbunden. Falls sie nicht von selbst weitergeht, öffne sie hier.</p>
        <Button variant="primary" onClick={() => { window.location.href = callbackUrl(ticket); }}>
          Mac-App öffnen
        </Button>
      </div>
    );
  }

  return (
    <div className={styles.card}>
      <p className={styles.lede}>Angemeldet als {email}</p>
      {workspaces.length > 1 ? (
        <label>
          Arbeitsbereich
          <select value={slug} onChange={(e) => setSlug(e.target.value)} disabled={pending}>
            <option value="">Bitte wählen</option>
            {workspaces.map((w) => (
              <option key={w.slug} value={w.slug}>
                {w.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {error ? <p role="alert">{error}</p> : null}
      <Button
        variant="primary"
        onClick={() => void connect()}
        disabled={pending || (workspaces.length > 1 && !slug)}
      >
        {pending ? "Verbinde…" : "Mac-App verbinden"}
      </Button>
    </div>
  );
}
