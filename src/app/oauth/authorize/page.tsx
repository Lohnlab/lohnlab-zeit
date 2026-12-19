import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { brand } from "@/brand/config";
import { AUTHORIZE_PATH, parseAuthorize, redirectAllowed, redirectLabel, withParams } from "@/domain/oauth/oauth";
import { getSession } from "@/lib/session";
import { WerkzeugLogo } from "@/mcp/WerkzeugLogo";
import { MCP_WERKZEUGE, werkzeugFuerVerbindung } from "@/mcp/werkzeuge";
import { oauthService } from "@/server/oauth/service";
import { scopeAllowed } from "@/server/usage/tokens";
import { IconLock, IconProjects, IconReports, IconTime } from "@/ui/icons";
import { Brand } from "../../sign-in/brand";
import entry from "../../sign-in/entry.module.css";
import type { Role } from "../../w/[slug]/settings/connect/connect";
import { AuthorizeScreen } from "./AuthorizeScreen";
import styles from "./authorize.module.css";

export const metadata: Metadata = { title: "KI-Assistent verbinden", robots: { index: false } };

// Reads the session and the query string, so the page renders per request.
export const instant = false;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

function Frame({ title, wide, children }: { title: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={`${entry.page} ${entry.signIn}`}>
      <Brand />
      <main className={entry.main} style={wide ? { maxWidth: 440 } : undefined}>
        <div className={entry.intro}>
          <h1 className={entry.title}>{title}</h1>
        </div>
        <div className={entry.card}>{children}</div>
      </main>
    </div>
  );
}

const RECHTE = [
  { icon: IconReports, text: "Stunden, Projekte, Kunden und Berichte lesen" },
  { icon: IconTime, text: "Zeit erfassen, wenn du das unten erlaubst" },
  { icon: IconProjects, text: "Nur das ändern, was deine Rolle in der App darf" },
  { icon: IconLock, text: "Kosten, Marge und Kostensätze bleiben unsichtbar" },
] as const;

/**
 * Where an AI assistant sends a person to connect (docs/setup/MCP.md): the signed-in person
 * picks a workspace and an access level and allows it, and goes back to the assistant with a
 * one-time code. A request whose assistant or return address is not known is shown as an error
 * here and never redirected.
 */
export default async function AuthorizePage({ searchParams }: Props) {
  const params = await searchParams;
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (typeof v === "string") q.set(k, v);
  const query = q.toString();

  const parsed = parseAuthorize(q);
  if (!parsed.ok && parsed.where === "page") return <Frame title="Diese Verbindung geht so nicht"><p>{parsed.message}</p></Frame>;
  const clientId = parsed.ok ? parsed.value.clientId : parsed.clientId;
  const redirectUri = parsed.ok ? parsed.value.redirectUri : parsed.redirectUri;
  const client = await oauthService.client(clientId);
  if (!client || !redirectAllowed(client.redirectUris, redirectUri)) {
    return <Frame title="Diese Verbindung geht so nicht"><p>Der Assistent, der dich hierher geschickt hat, ist bei {brand.name} nicht registriert, oder die Rückadresse hat sich geändert. Starte erneut in deinem Assistenten.</p></Frame>;
  }
  // A request with an error is shown here and not sent on: anyone can register an assistant, so an
  // automatic redirect would let a link to this app forward a person to any website.
  if (!parsed.ok) return <Frame title="Diese Verbindung geht so nicht"><p>Der Assistent hat eine Anfrage geschickt, die sich nicht verwenden lässt: {parsed.description} Starte erneut in deinem Assistenten.</p></Frame>;

  const session = await getSession();
  if (!session || session.demo) redirect(`/sign-in?next=${encodeURIComponent(`${AUTHORIZE_PATH}?${query}`)}`);
  if (session.memberships.length === 0) {
    return <Frame title="KI-Assistent verbinden"><p>{session.email} ist noch in keinem Arbeitsbereich, deshalb gibt es nichts zu verbinden. Bitte eine Person mit Eigentümerrolle um eine Einladung.</p></Frame>;
  }

  const workspaces = session.memberships.map((m) => ({ slug: m.slug, name: m.name, role: m.role, canRates: scopeAllowed(m.role as Role, "rates:read") }));
  // The return address is the one thing about the assistant that is checked, so it leads. The
  // name is what the assistant called itself when it registered, and is shown as that.
  const from = redirectLabel(redirectUri);
  const werkzeug = werkzeugFuerVerbindung(client.name, redirectUri);
  const bekannt = werkzeug !== "other";
  return (
    <Frame title={`${bekannt ? MCP_WERKZEUGE[werkzeug].name : "Ein KI-Werkzeug"} möchte auf LohnLab Zeit zugreifen`} wide>
      <div className={styles.kopf}>
        <WerkzeugLogo werkzeug={werkzeug} groesse="lg" />
        <div>
          <p className={styles.bekannt}>{bekannt ? "Bekannte Rückadresse" : "Unbekannte App"}</p>
          <p className={styles.konto}>Angemeldet als {session.email}</p>
        </div>
      </div>
      <ul className={styles.rechte}>
        {RECHTE.map((recht) => (
          <li key={recht.text}>
            <recht.icon />
            <span>{recht.text}</span>
          </li>
        ))}
      </ul>
      <dl className={styles.facts}>
        <div>
          <dt>Rückkehr</dt>
          <dd>
            <strong>{from}</strong>
            <span>Nach dem Erlauben geht es dorthin zurück.</span>
          </dd>
        </div>
        <div>
          <dt>Name</dt>
          <dd>
            {client.name}
            <span>Nicht von {brand.name} geprüft.</span>
          </dd>
        </div>
        {bekannt ? null : (
          <div>
            <dt>Hinweis</dt>
            <dd>Erlaube den Zugriff nur, wenn du die Verbindung gerade selbst gestartet hast.</dd>
          </div>
        )}
        <div>
          <dt>Entziehen</dt>
          <dd>Jederzeit unter Konnektoren im Menü.</dd>
        </div>
      </dl>
      <AuthorizeScreen query={query} workspaces={workspaces} denyUrl={withParams(redirectUri, { error: "access_denied", error_description: "The person canceled.", state: parsed.value.state })} />
    </Frame>
  );
}
