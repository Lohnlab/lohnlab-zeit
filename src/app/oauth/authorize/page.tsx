import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { brand } from "@/brand/config";
import { AUTHORIZE_PATH, parseAuthorize, redirectAllowed, redirectLabel, withParams } from "@/domain/oauth/oauth";
import { getSession } from "@/lib/session";
import { oauthService } from "@/server/oauth/service";
import { scopeAllowed } from "@/server/usage/tokens";
import { Brand } from "../../sign-in/brand";
import entry from "../../sign-in/entry.module.css";
import type { Role } from "../../w/[slug]/settings/connect/connect";
import { AuthorizeScreen } from "./AuthorizeScreen";
import styles from "./authorize.module.css";

export const metadata: Metadata = { title: "KI-Assistent verbinden", robots: { index: false } };

// Reads the session and the query string, so the page renders per request.
export const instant = false;

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

function Frame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className={entry.page}>
      <Brand />
      <main className={entry.main}>
        <div className={entry.intro}>
          <h1 className={entry.title}>{title}</h1>
        </div>
        <div className={entry.card}>{children}</div>
      </main>
    </div>
  );
}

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
  return (
    <Frame title="KI-Assistent verbinden">
      <ul className={styles.facts}>
        <li>
          Diese Anfrage kommt von <strong>{from}</strong>. Nach dem Erlauben geht es dorthin zurück.
        </li>
        <li>Der Assistent nennt sich &ldquo;{client.name}&rdquo;. {brand.name} hat diesen Namen nicht geprüft.</li>
        <li>Er liest und ändert Zeiten als {session.email}, in dem Zugriff, den du auswählst.</li>
      </ul>
      <AuthorizeScreen query={query} workspaces={workspaces} denyUrl={withParams(redirectUri, { error: "access_denied", error_description: "The person canceled.", state: parsed.value.state })} />
    </Frame>
  );
}
