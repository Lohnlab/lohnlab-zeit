import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { brand } from "@/brand/config";
import { getSession } from "@/lib/session";
import { Brand } from "../../sign-in/brand";
import entry from "../../sign-in/entry.module.css";
import { LegalLinks } from "../../_public/PublicFrame";
import { publicPageMetadata } from "../../_public/share";
import { ConnectClient } from "./ConnectClient";

const PATH = "/chrome-erweiterung/verbinden";

export function generateMetadata(): Metadata {
  return publicPageMetadata({
    title: `Erweiterung verbinden | ${brand.name}`,
    description: `Die Chrome-Erweiterung von ${brand.name} mit dem eigenen Konto verbinden.`,
    path: PATH,
    index: false,
  });
}

export const instant = false;

export default async function ConnectExtensionPage() {
  const session = await getSession();
  if (!session || session.demo) redirect(`/sign-in?next=${encodeURIComponent(PATH)}`);
  if (session.accountDeletionDueAt) redirect("/account");

  const workspaces = session.memberships.map((m) => ({ slug: m.slug, name: m.name }));

  return (
    <div className={`${entry.page} ${entry.signIn}`}>
      <main className={entry.main}>
        <Brand />
        <div className={entry.intro}>
          <h1 className={entry.title}>Chrome-Erweiterung verbinden</h1>
          <p className={entry.lede}>
            Nach der Bestätigung speichert die Erweiterung den Zugang nur in diesem Browser. Token und Konto-ID musst du nicht abtippen.
          </p>
        </div>
        {workspaces.length === 0 ? (
          <div className={entry.card}>
            <p>Dieses Konto ist noch in keinem Arbeitsbereich. Bitte eine Einladung abwarten.</p>
          </div>
        ) : (
          <ConnectClient email={session.email} workspaces={workspaces} />
        )}
      </main>
      <div className={entry.footer}>
        <LegalLinks className={entry.credit} docs />
      </div>
    </div>
  );
}
