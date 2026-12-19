import { redirect } from "next/navigation";
import { pageAccess } from "../../_manage/access";

export const instant = false;

/** Die alte Adresse unter Einstellungen führt auf die MCP-Seite. */
export default async function ConnectPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await pageAccess(slug, "member");
  redirect(`/w/${slug}/mcp`);
}
