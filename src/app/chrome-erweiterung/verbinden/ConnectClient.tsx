"use client";

import { useEffect, useState } from "react";
import { Button } from "@/ui/Button";
import styles from "../../sign-in/entry.module.css";

const CONNECT_TYPE = "lohnlab-zeit-extension-connect";
const CONNECTED_TYPE = "lohnlab-zeit-extension-connected";

type Workspace = { slug: string; name: string };

type Props = {
  email: string;
  workspaces: Workspace[];
};

function extensionInstalled(): boolean {
  return Boolean(document.documentElement.getAttribute("data-lohnlab-zeit-extension"));
}

export function ConnectClient({ email, workspaces }: Props) {
  const [slug, setSlug] = useState(workspaces.length === 1 ? workspaces[0].slug : "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const sync = () => setInstalled(extensionInstalled());
    sync();
    window.addEventListener("lohnlab-zeit-extension", sync);
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) return;
      if (event.data?.type === CONNECTED_TYPE && event.data?.ok) setDone(true);
    };
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("lohnlab-zeit-extension", sync);
      window.removeEventListener("message", onMessage);
    };
  }, []);

  async function connect() {
    setPending(true);
    setError(null);
    if (!extensionInstalled()) {
      setError("Die Chrome-Erweiterung ist in diesem Browser nicht aktiv. Installiere sie und öffne diese Seite erneut.");
      setPending(false);
      return;
    }
    try {
      const res = await fetch("/api/extension/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(slug ? { workspaceSlug: slug } : {}),
      });
      const body = (await res.json().catch(() => ({}))) as {
        token?: string;
        accountId?: string;
        slug?: string;
        appUrl?: string;
        message?: string;
        workspaces?: Workspace[];
      };
      if (res.status === 409 && body.workspaces?.length) {
        setError(body.message || "Bitte den Arbeitsbereich wählen.");
        return;
      }
      if (!res.ok || !body.token || !body.accountId || !body.slug || !body.appUrl) {
        setError(body.message || "Die Verbindung konnte nicht hergestellt werden.");
        return;
      }
      window.postMessage(
        {
          type: CONNECT_TYPE,
          token: body.token,
          accountId: body.accountId,
          slug: body.slug,
          appUrl: body.appUrl,
        },
        window.location.origin,
      );
      window.setTimeout(() => {
        setDone((already) => {
          if (!already) setError("Die Erweiterung hat die Verbindung nicht übernommen. Popup schließen, Erweiterung neu laden und erneut versuchen.");
          return already;
        });
      }, 2500);
    } catch {
      setError("Die Verbindung konnte nicht hergestellt werden. Bitte erneut versuchen.");
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <div className={styles.card}>
        <p>Die Erweiterung ist verbunden. Du kannst dieses Fenster schließen und in der Werkzeugleiste weitermachen.</p>
      </div>
    );
  }

  return (
    <div className={styles.card}>
      <p className={styles.lede}>Angemeldet als {email}</p>
      {!installed ? (
        <p>Sobald die Erweiterung geladen ist, erscheint hier der Button zum Verbinden.</p>
      ) : null}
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
      <Button variant="primary" onClick={() => void connect()} disabled={pending || !installed || (workspaces.length > 1 && !slug)}>
        {pending ? "Verbinde…" : "Erweiterung verbinden"}
      </Button>
    </div>
  );
}
