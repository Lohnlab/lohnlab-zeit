import type { Metadata } from "next";
import { listApiTokens, loadApiSettings } from "@/server/usage/actions";
import { pageAccess, readFailed } from "../../_manage/access";
import { ConnectScreen } from "./ConnectScreen";

export const metadata: Metadata = { title: "Connect an AI assistant" };

// Reads the session, so the page renders per request.
export const instant = false;

// Every role connects an assistant for themselves; a connection is an API token and acts as its
// creator (docs/setup/MCP.md).
export default async function ConnectPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await pageAccess(slug, "member");
  const [loaded, settings] = await Promise.all([listApiTokens(slug), loadApiSettings(slug)]);
  if (!loaded.ok) readFailed("Connections", loaded.error);
  if (!settings.ok) readFailed("API settings", settings.error);
  return <ConnectScreen slug={slug} tokens={loaded.tokens} role={settings.settings.role} />;
}
