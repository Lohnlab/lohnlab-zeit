/** HubSpot record URLs from the stored portal id and UI domain. */
export function hubspotRecordUrl(
  uiDomain: string,
  portalId: string,
  kind: "company" | "contact" | "deal",
  id: string,
): string {
  const host = uiDomain.replace(/^https?:\/\//, "").replace(/\/$/, "") || "app.hubspot.com";
  return `https://${host}/contacts/${portalId}/${kind}/${id}`;
}
