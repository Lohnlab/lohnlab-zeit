import type { Metadata } from "next";
import { loadHubSpotLinks } from "@/server/hubspot/actions";
import { pageAccess } from "../../_manage/access";
import { HubSpotLinksScreen } from "./HubSpotLinksScreen";

export const metadata: Metadata = { title: "Kunden und Projekte zuordnen" };
export const instant = false;

export default async function HubSpotLinksPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  await pageAccess(slug, "admin");
  const data = await loadHubSpotLinks(slug);
  return <HubSpotLinksScreen slug={slug} initial={data.ok ? data : null} error={data.ok ? null : data.error} />;
}
