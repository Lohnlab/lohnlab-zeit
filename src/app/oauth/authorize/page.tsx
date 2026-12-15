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

export const metadata: Metadata = { title: `Connect an AI assistant | ${brand.name}`, robots: { index: false } };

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
  if (!parsed.ok && parsed.where === "page") return <Frame title="This connection cannot start"><p>{parsed.message}</p></Frame>;
  const clientId = parsed.ok ? parsed.value.clientId : parsed.clientId;
  const redirectUri = parsed.ok ? parsed.value.redirectUri : parsed.redirectUri;
  const client = await oauthService.client(clientId);
  if (!client || !redirectAllowed(client.redirectUris, redirectUri)) {
    return <Frame title="This connection cannot start"><p>The assistant that sent you here is not registered with {brand.name}, or its return address changed. Start again from your assistant.</p></Frame>;
  }
  if (!parsed.ok) redirect(withParams(redirectUri, { error: parsed.error, error_description: parsed.description, state: parsed.state }));

  const session = await getSession();
  if (!session || session.demo) redirect(`/sign-in?next=${encodeURIComponent(`${AUTHORIZE_PATH}?${query}`)}`);
  if (session.memberships.length === 0) {
    return <Frame title={`Connect ${client.name}`}><p>{session.email} is not in a workspace yet, so there is nothing to connect. Ask an owner for an invitation.</p></Frame>;
  }

  const workspaces = session.memberships.map((m) => ({ slug: m.slug, name: m.name, role: m.role, canRates: scopeAllowed(m.role as Role, "rates:read") }));
  return (
    <Frame title={`Connect ${client.name}`}>
      <ul className={styles.facts}>
        <li>It reads and changes time tracking data as {session.email}, within the access you choose.</li>
        <li>After you allow it, you go to {redirectLabel(redirectUri)}.</li>
      </ul>
      <AuthorizeScreen query={query} workspaces={workspaces} denyUrl={withParams(redirectUri, { error: "access_denied", error_description: "The person canceled.", state: parsed.value.state })} />
    </Frame>
  );
}
