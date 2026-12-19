import { redirect } from "next/navigation";
import { pageAccess } from "../_manage/access";

export const instant = false;

/** Die alte MCP-Adresse führt auf die Einrichtung unter Konnektoren. */
export default async function McpPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await pageAccess(slug, "member");
  redirect(`/w/${slug}/connectors/mcp`);
}
