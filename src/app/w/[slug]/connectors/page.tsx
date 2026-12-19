import type { Metadata } from "next";
import { loadAsanaConnectorStatus } from "@/server/asana/actions";
import { getCalendarSettings } from "@/server/calendar/actions";
import { anyCalendarEnabled } from "@/server/calendar/config";
import { loadHubSpotPage } from "@/server/hubspot/actions";
import { listApiTokens } from "@/server/usage/actions";
import { isConnection } from "../settings/connect/connect";
import { pageAccess } from "../_manage/access";
import { ConnectorsScreen } from "./ConnectorsScreen";

export const metadata: Metadata = { title: "Konnektoren" };

export const instant = false;

/** Connectors: use LohnLab Zeit elsewhere, and attach calendars, HubSpot and Asana here. */
export default async function ConnectorsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const { m } = await pageAccess(slug, "member");
  const [calendar, hubspot, asana, tokens] = await Promise.all([
    anyCalendarEnabled() ? getCalendarSettings(slug) : Promise.resolve(null),
    loadHubSpotPage(slug),
    loadAsanaConnectorStatus(slug),
    listApiTokens(slug),
  ]);
  const hubspotFlag = typeof query.hubspot === "string" ? query.hubspot : null;
  const mcpConnections = tokens.ok
    ? tokens.tokens.filter((t) => isConnection(t.name) && !t.revokedAt && (!t.createdById || t.createdById === m.memberId)).length
    : 0;
  return (
    <ConnectorsScreen
      slug={slug}
      role={m.role}
      calendarEnabled={anyCalendarEnabled()}
      calendar={calendar && calendar.ok ? calendar.settings : null}
      hubspot={hubspot.ok ? hubspot.status : null}
      hubspotError={hubspot.ok ? null : hubspot.error}
      asana={asana.ok ? asana.status : null}
      asanaError={asana.ok ? null : asana.error}
      mcpConnections={mcpConnections}
      mcpError={tokens.ok ? null : tokens.error}
      notice={hubspotFlag}
    />
  );
}
