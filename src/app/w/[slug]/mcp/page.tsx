import type { Metadata } from "next";
import { listApiTokens, loadApiSettings } from "@/server/usage/actions";
import { pageAccess, readFailed } from "../_manage/access";
import { McpScreen } from "./McpScreen";

export const metadata: Metadata = { title: "MCP-Zugang" };

// Reads the session, so the page renders per request.
export const instant = false;

// Every role connects an assistant for themselves. The existing MCP server stays at /api/mcp.
export default async function McpPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { m } = await pageAccess(slug, "member");
  const [loaded, settings] = await Promise.all([listApiTokens(slug), loadApiSettings(slug)]);
  if (!loaded.ok) readFailed("Connections", loaded.error);
  if (!settings.ok) readFailed("API settings", settings.error);
  return <McpScreen slug={slug} tokens={loaded.tokens} role={settings.settings.role} memberId={m.memberId} />;
}
